/**
 * The window's commands: the key chips that name what a binding runs, and
 * what runs on a bound key, pressed in the window or in a guest page, on a
 * `hearthscale://` link from elsewhere on the machine, a reply or a view,
 * or on a press of a notification about an app.
 */
import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { textDraft } from '@hearthscale/ui';
import { surfaceOf } from '../../../shared/commands.ts';
import type { FrameState } from './frame.ts';
import {
  bindingOf,
  comboFromEvent,
  comboFromPointer,
  commandFor,
  displayCombo,
  useKeybindingOverrides,
} from './keybindings.ts';
import type { MemoryState } from './memory.ts';
import type { PagesState } from './pages.ts';
import type { PanelsState } from './panels.tsx';
import { client } from '../platform.ts';
import { readShellRecord } from './records.ts';
import { appPage } from './settings/corePages.tsx';
import type { TicketsState } from './rooms.tsx';
import type { SessionsState } from './sessions.tsx';
import { problemWords } from './words.ts';
import type { WorkspaceHook } from './workspace/useWorkspace.ts';

export function useKeyChips() {
  // Tooltips and menus name the combination as bound, so a rebinding
  // shows at once.
  const keyOverrides = useKeybindingOverrides();
  const keyChip = (command: string) => {
    const combo = bindingOf(command, keyOverrides);
    return combo ? displayCombo(combo) : undefined;
  };
  return { keyChip };
}

export type KeyChips = ReturnType<typeof useKeyChips>;

export function useCommands({
  frame,
  pages,
  sessions,
  memory,
  panels,
  workspace,
  tickets,
}: {
  frame: FrameState;
  pages: PagesState;
  sessions: SessionsState;
  memory: MemoryState;
  panels: PanelsState;
  workspace: WorkspaceHook;
  tickets: TicketsState;
}) {
  const { setCollapsed } = frame;
  const { openSettings, openMarket } = pages;
  const { selAppId, shellApps, newSession, openApp } = sessions;
  const { setMemory, keepComposer } = memory;
  const commandRef = useRef<(command: string) => boolean>(() => false);
  const focusTab = useRef(workspace.focusTab);
  focusTab.current = workspace.focusTab;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const combo = comboFromEvent(e);
      const command = combo ? commandFor(combo) : null;
      if (command && commandRef.current(command)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    const offGuests = window.hearthscale.onCommand((command) => commandRef.current(command));
    // A side button acts on the tile under the pointer, as a click would. The
    // window's document hears its own presses, behind a binding's recorder;
    // the main process names those over a frame or a guest page.
    const onSideButton = (combo: string, target: Element) => {
      const command = commandFor(combo);
      if (!command) return;
      const tab = target.closest<HTMLElement>('.hs-surface')?.dataset.surface;
      if (tab) flushSync(() => focusTab.current(tab));
      commandRef.current(command);
    };
    const onPointer = (e: MouseEvent) => {
      const combo = comboFromPointer(e);
      if (!combo) return;
      e.preventDefault();
      onSideButton(combo, e.target as Element);
    };
    window.addEventListener('mousedown', onPointer);
    const offFrames = window.hearthscale.onSideButton((combo, x, y) => {
      const target = document.elementFromPoint(x, y);
      if (target?.matches('iframe, webview')) onSideButton(combo, target);
    });
    return () => {
      window.removeEventListener('keydown', onKey);
      offGuests();
      window.removeEventListener('mousedown', onPointer);
      offFrames();
    };
  }, []);

  /** Runs a bound command; answers whether it applied. A new tab is a page
   *  of the person's browser in the focused tile; the tiles' commands are
   *  the workspace's. */
  const runCommand = (command: string): boolean => {
    switch (command) {
      case 'settings.open':
        openSettings();
        return true;
      case 'settings.navigation':
        setCollapsed((c) => !c);
        return true;
      case 'tab.new': {
        const page = panels.browserTab();
        if (page) workspace.openHere(page);
        return page !== null;
      }
    }
    const named = surfaceOf(command);
    if (named)
      return workspace.openSurface(named.app, named.surface, null, { here: true }) === null;
    return workspace.runCommand(command);
  };
  commandRef.current = runCommand;

  // A prompt handed in from outside the conversation, a
  // `hearthscale://prompt?text=…` link or the documentation's Ask, starts
  // a session in the named app, else the open one, else the first, with
  // the text as its draft. A `hearthscale://install?id=…` link opens the
  // entry in the Marketplace. A `hearthscale://model?repo=…&file=…` link
  // opens the Server's Explore page at a Hugging Face repository, with the
  // file chosen. A `hearthscale://open?app=…&surface=…&path=…`
  // link opens an app's surface in the focused tile, on the address it
  // names. A `hearthscale://join?app=…&ticket=…` link, a room's ticket,
  // opens the app and the join sheet with the ticket filled in. Each comes
  // from elsewhere on the machine, from a reply, or from a view.
  const openPrompt = useRef<(text: string, app?: string) => void>(() => {});
  openPrompt.current = (text, named) => {
    const app = named ?? selAppId ?? shellApps[0]?.id;
    if (!app) return;
    newSession(app);
    const key = `new:${app}`;
    setMemory((m) => ({
      ...m,
      [key]: { ...readShellRecord(key), ...m[key], draft: textDraft(text) },
    }));
    keepComposer(key);
  };
  const refusedLink = (words: string) =>
    window.hearthscale.notify({ title: 'The link did not open', body: words });
  const joinRoom = async (app: string, link: string) => {
    try {
      // The platform refuses an app that cannot be in a room before the
      // sheet asks the person anything.
      await client.peers.rooms(app);
      if (shellApps.some((a) => a.id === app)) openApp(app);
      const ticket = await tickets.ask(app, link);
      if (ticket !== null) await client.peers.join(app, ticket);
    } catch (e) {
      refusedLink(problemWords(e));
    }
  };
  const openAppLink = (link: string) => {
    let url: URL;
    try {
      url = new URL(link);
    } catch {
      return;
    }
    if (url.protocol !== 'hearthscale:') return;
    const text = url.searchParams.get('text');
    if (url.host === 'prompt' && text) openPrompt.current(text);
    const id = url.searchParams.get('id');
    if (url.host === 'install' && id) openMarket(id);
    const repo = url.searchParams.get('repo');
    const file = url.searchParams.get('file');
    if (url.host === 'model' && repo) {
      window.hearthscale.showServer({ repo, ...(file && { file }) });
    }
    const app = url.searchParams.get('app');
    if (url.host === 'join' && app) void joinRoom(app, link);
    if (url.host === 'open') {
      void client.opens.link(link).then(
        (open) => {
          const refused = workspace.openSurface(open.app, open.surface, null, {
            ...(open.path !== undefined && { path: open.path }),
            here: true,
          });
          if (refused) refusedLink(refused);
        },
        (e: unknown) => refusedLink(problemWords(e)),
      );
    }
  };
  panels.appLink.current = openAppLink;
  useEffect(() => window.hearthscale.onOpenUrl((link) => panels.appLink.current(link)), []);
  // A notification about an app opens its settings page, and a line of
  // the tray menu the settings page it names.
  const openSettingsPage = useRef(openSettings);
  openSettingsPage.current = openSettings;
  useEffect(
    () => window.hearthscale.onOpenAppPage((app) => openSettingsPage.current(appPage(app))),
    [],
  );
  useEffect(() => window.hearthscale.onOpenSettings((page) => openSettingsPage.current(page)), []);
  // A notification about a place in an app opens it in the focused tile.
  const openNotified = useRef(workspace.openSurface);
  openNotified.current = workspace.openSurface;
  useEffect(
    () =>
      window.hearthscale.onOpenSurface((open) => {
        const refused = openNotified.current(open.app, open.surface, null, {
          ...(open.path !== undefined && { path: open.path }),
          here: true,
        });
        if (refused) window.hearthscale.notify({ title: 'The place did not open', body: refused });
      }),
    [],
  );
  return { openPrompt };
}

export type CommandsState = ReturnType<typeof useCommands>;
