/**
 * The shell: one continuous frosted-glass sheet (grab bar + sidebar) over
 * the colour-blob layer, with the solid inner window floating on it. The
 * window's state comes from the hooks beside this file, called here in
 * order, and reaches the parts through `ShellContext`; the one event
 * stream every part feeds from goes out through `PlatformEvents`.
 *
 * `.hs-shell-frame` has exactly two in-flow children, the title bar and the
 * frame body. Every other layer is absolute or fixed, or lives inside the
 * inner window, so nothing can push the layout down.
 */
import { PlatformEvents } from '../events.ts';
import { useAsks } from './asks.tsx';
import { useChat } from './chat.ts';
import { useCommands, useKeyChips } from './commands.tsx';
import { useComposer } from './composer.ts';
import { ShellContext } from './context.ts';
import { helpTarget, marketHelp } from './docs/targets.ts';
import { useFrame } from './frame.ts';
import { InnerWindow } from './InnerWindow.tsx';
import { useMemory } from './memory.ts';
import {
  AppMenu,
  DeleteProjectSheet,
  DeleteSessionsSheet,
  FileMenu,
  InstructionsSheet,
  MoveMenu,
  NewMenu,
  ProjectMenu,
  RevokeSheet,
  SessionMenu,
  useMenus,
} from './menus.tsx';
import { useModes } from './modes.ts';
import { useWalk, Walk } from './onboarding/walk.tsx';
import { usePanels } from './panels.tsx';
import { usePlatform, usePlatformStream } from './platform.ts';
import { QuitSheet } from './QuitSheet.tsx';
import { useRealms } from './realms.ts';
import { useSessions } from './sessions.tsx';
import { Side } from './Side.tsx';
import { TitleBar } from './TitleBar.tsx';
import { useWorkspace } from './workspace/useWorkspace.ts';

export function Shell() {
  const platform = usePlatform();
  const walk = useWalk(platform.apps);
  const frame = useFrame();
  const menus = useMenus();
  const modes = useModes({ platform, frame });
  const workspace = useWorkspace({ platform, modes });
  const sessions = useSessions({ platform, modes, menus, workspace });
  const memory = useMemory({ platform, sessions, workspace });
  const keys = useKeyChips(frame);
  const composer = useComposer({ platform, sessions, memory });
  const realms = useRealms({ platform, composer });
  const panels = usePanels({ platform, sessions, modes, memory, keys, workspace });
  const chat = useChat({ platform, sessions, panels });
  const asks = useAsks({ platform, sessions, modes });
  const commands = useCommands({ frame, modes, sessions, memory, panels, workspace });
  usePlatformStream({ platform, sessions, memory, panels, workspace });

  const { collapsed, sdrag, rdrag } = frame;
  const { market, settings, openDocs, openAccount, leaveModes, openSettings } = modes;
  return (
    <PlatformEvents.Provider value={platform.subscribeTurn}>
      <ShellContext.Provider
        value={{
          platform,
          walk,
          frame,
          menus,
          modes,
          workspace,
          sessions,
          memory,
          keys,
          composer,
          realms,
          panels,
          chat,
          asks,
          commands,
        }}
      >
        <div
          className="hs-shell-frame"
          data-collapsed={collapsed ? 'true' : 'false'}
          data-sdrag={sdrag ? 'true' : 'false'}
          data-rdrag={rdrag ? 'true' : 'false'}
          data-vswitch={sessions.vswitch ? 'true' : 'false'}
          onClick={menus.closeMenus}
        >
          <div className="hs-frame-tint" />
          <div className="hs-frame-glass" />
          <div className="hs-frame-gloss" />
          <div className="hs-frame-grain" />

          <TitleBar
            onHelp={() => openDocs(market ? marketHelp() : helpTarget(settings?.page ?? null))}
            onProfile={() => void openAccount()}
            settingsOpen={settings !== null}
            onSettings={() => (settings ? leaveModes() : openSettings())}
          />

          <div className="hs-frame-body">
            <Side />
            <InnerWindow />
          </div>

          <DeleteSessionsSheet />
          <DeleteProjectSheet />
          <FileMenu />
          <SessionMenu />
          <AppMenu />
          <MoveMenu />
          <QuitSheet />
          <RevokeSheet />
          <NewMenu />
          <ProjectMenu />
          <InstructionsSheet />
          <Walk />
        </div>
      </ShellContext.Provider>
    </PlatformEvents.Provider>
  );
}
