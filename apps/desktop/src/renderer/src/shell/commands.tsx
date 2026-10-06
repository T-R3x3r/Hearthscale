/**
 * The window's commands: the key chips that name what a binding runs, and
 * what runs on a bound key, pressed in the window or in a guest page, or
 * on a `hearthscale://` link from elsewhere on the machine.
 */
import { useEffect, useRef } from 'react';
import { textDraft } from '@hearthscale/ui';
import type { FrameState } from './frame.ts';
import {
  bindingOf,
  comboFromEvent,
  commandFor,
  displayCombo,
  useKeybindingOverrides,
} from './keybindings.ts';
import type { MemoryState } from './memory.ts';
import type { PagesState } from './pages.ts';
import type { PanelsState } from './panels.tsx';
import { client } from '../platform.ts';
import { readShellRecord } from './records.ts';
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
  return { keyOverrides, keyChip };
}

export type KeyChips = ReturnType<typeof useKeyChips>;

export function useCommands({
  frame,
  pages,
  sessions,
  memory,
  panels,
  workspace,
}: {
  frame: FrameState;
  pages: PagesState;
  sessions: SessionsState;
  memory: MemoryState;
  panels: PanelsState;
  workspace: WorkspaceHook;
}) {
  const { setCollapsed } = frame;
  const { openSettings, openMarket } = pages;
  const { selAppId, shellApps, newSession } = sessions;
  const { setMemory, keepComposer } = memory;
  const { openTab } = panels;
  const commandRef = useRef<(command: string) => boolean>(() => false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const combo = comboFromEvent(e);
      const command = combo ? commandFor(combo) : null;
      if (command && commandRef.current(command)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    const offGuests = window.hearthscale.onCommand((command) => commandRef.current(command));
    return () => {
      window.removeEventListener('keydown', onKey);
      offGuests();
    };
  }, []);

  /** Runs a bound command; answers whether it applied. A new tab is a page
   *  of the person's browser in the focused tile; a core panel's command
   *  opens it beside the app on screen; the tiles' commands are the
   *  workspace's. */
  const runCommand = (command: string): boolean => {
    const core = (kind: 'files' | 'terminal', title: string) => {
      if (!selAppId) return false;
      openTab({ kind, title });
      return true;
    };
    switch (command) {
      case 'settings.open':
        openSettings();
        return true;
      case 'sidebar.toggle':
        setCollapsed((c) => !c);
        return true;
      case 'tab.new': {
        const page = panels.browserTab();
        if (page) workspace.openHere(page);
        return page !== null;
      }
      case 'files.open':
        return core('files', 'Files');
      case 'terminal.open':
        return core('terminal', 'Terminal');
    }
    return workspace.runCommand(command);
  };
  commandRef.current = runCommand;

  // A prompt handed in from outside the conversation, a
  // `hearthscale://prompt?text=…` link from elsewhere on the machine or
  // the documentation's Ask, starts a session in the named app, else the
  // open one, else the first, with the text as its draft. A
  // `hearthscale://open?app=…&surface=…&path=…` link opens an app's surface
  // in the focused tile, on the address it names.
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
  useEffect(
    () =>
      window.hearthscale.onOpenUrl((link) => {
        let url: URL;
        try {
          url = new URL(link);
        } catch {
          return;
        }
        const text = url.searchParams.get('text');
        if (url.protocol === 'hearthscale:' && url.host === 'prompt' && text)
          openPrompt.current(text);
        const id = url.searchParams.get('id');
        if (url.protocol === 'hearthscale:' && url.host === 'install' && id) openMarket(id);
        if (url.protocol === 'hearthscale:' && url.host === 'open') {
          void client.opens.link(link).then(
            (open) =>
              workspace.openSurface(open.app, open.surface, null, {
                ...(open.path !== undefined && { path: open.path }),
                here: true,
              }),
            (e: unknown) =>
              window.hearthscale.notify({ title: 'The link did not open', body: problemWords(e) }),
          );
        }
      }),
    [],
  );
  return { openPrompt };
}

export type CommandsState = ReturnType<typeof useCommands>;
