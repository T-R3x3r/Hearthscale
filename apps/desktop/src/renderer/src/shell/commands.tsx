/**
 * The window's commands: the key chips that name what a binding runs, the
 * sidebar's toggle, and what runs on a bound key, pressed in the window or
 * in a guest page, or on a `hearthscale://` link from elsewhere on the
 * machine.
 */
import { useEffect, useRef } from 'react';
import { newTabId, SidebarToggle, textDraft } from '@hearthscale/ui';
import type { FrameState } from './frame.ts';
import {
  bindingOf,
  comboFromEvent,
  commandFor,
  displayCombo,
  useKeybindingOverrides,
} from './keybindings.ts';
import type { MemoryState } from './memory.ts';
import type { ModesState } from './modes.ts';
import type { PanelsState } from './panels.tsx';
import { readShellRecord } from './records.ts';
import type { SessionsState } from './sessions.tsx';

export function useKeyChips({ collapsed, setCollapsed }: FrameState) {
  // Tooltips and menus name the combination as bound, so a rebinding
  // shows at once.
  const keyOverrides = useKeybindingOverrides();
  const keyChip = (command: string) => {
    const combo = bindingOf(command, keyOverrides);
    return combo ? displayCombo(combo) : undefined;
  };
  const sidebarToggle = (
    <SidebarToggle
      collapsed={collapsed}
      onToggle={() => setCollapsed((c) => !c)}
      chip={keyChip('sidebar.toggle')}
    />
  );
  return { keyOverrides, keyChip, sidebarToggle };
}

export type KeyChips = ReturnType<typeof useKeyChips>;

export function useCommands({
  frame,
  modes,
  sessions,
  memory,
  panels,
}: {
  frame: FrameState;
  modes: ModesState;
  sessions: SessionsState;
  memory: MemoryState;
  panels: PanelsState;
}) {
  const { setCollapsed } = frame;
  const { inMode, openSettings, openMarket } = modes;
  const { selAppId, shellApps, newSession } = sessions;
  const { setMemory, keepComposer } = memory;
  const { hasPanel, corePanels, openTab, togglePanel } = panels;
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

  /** Runs a bound command; answers whether it applied. A panel's command
   *  applies while no mode covers the window, and a core panel's to an
   *  app that declares that panel. */
  const runCommand = (command: string): boolean => {
    const panelShown = inMode && hasPanel;
    const core = (kind: 'browser' | 'files' | 'terminal', title: string) => {
      if (!panelShown || !corePanels.includes(kind)) return false;
      openTab({ id: newTabId(), kind, title });
      return true;
    };
    switch (command) {
      case 'settings.open':
        openSettings();
        return true;
      case 'sidebar.toggle':
        setCollapsed((c) => !c);
        return true;
      case 'panel.toggle':
        if (!panelShown) return false;
        togglePanel();
        return true;
      case 'tab.new':
        return core('browser', 'New tab');
      case 'files.open':
        return core('files', 'Files');
      case 'terminal.open':
        return core('terminal', 'Terminal');
    }
    return false;
  };
  commandRef.current = runCommand;

  // A prompt handed in from outside the conversation, a
  // `hearthscale://prompt?text=…` link from elsewhere on the machine or
  // the documentation's Ask, starts a session in the named app, else the
  // open one, else the first, with the text as its draft, over any mode
  // that was on screen.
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
      }),
    [],
  );
  return { openPrompt };
}

export type CommandsState = ReturnType<typeof useCommands>;
