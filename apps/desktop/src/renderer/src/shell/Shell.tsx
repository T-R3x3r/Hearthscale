/**
 * The shell: one continuous frosted-glass sheet (the rail and the lanes)
 * over the colour-blob layer, with the solid panels floating on it. The
 * window's state comes from the hooks beside this file, called here in
 * order, and reaches the parts through `ShellContext`; the one event
 * stream every part feeds from goes out through `PlatformEvents`. A
 * model's publisher picture comes from the platform, which asks the
 * model's Server for it.
 *
 * `.hs-shell-frame` has exactly one in-flow child, the frame body. Every
 * other layer is absolute or fixed, or lives inside the inner window, so
 * nothing can push the layout down.
 */
import { useCallback } from 'react';
import { PublisherPicturesContext } from '@hearthscale/ui';
import { PlatformEvents } from '../events.ts';
import { useAsks } from './asks.tsx';
import { useChat } from './chat.ts';
import { useCommands, useKeyChips } from './commands.tsx';
import { useComposer } from './composer.ts';
import { Caption } from './chrome/Caption.tsx';
import { ShellContext } from './context.ts';
import { useFrame } from './frame.ts';
import { InnerWindow } from './InnerWindow.tsx';
import { useCurrentCommands } from './keybindings.ts';
import { useMemory } from './memory.ts';
import { useModals } from './modals.tsx';
import { OpenWithMenu, RailMenu, TileMenu, useMenus } from './menus.tsx';
import { useWalk, Walk } from './onboarding/walk.tsx';
import { usePages } from './pages.ts';
import { usePanels } from './panels.tsx';
import { PUBLISHERS_PATH, usePlatform, usePlatformStream } from './platform.ts';
import { QuitSheet } from './QuitSheet.tsx';
import { TicketSheet, useTickets } from './rooms.tsx';
import { useDeviceGrants } from './devices.ts';
import { useSensors } from './sensors.ts';
import { useTriggers } from './triggers.ts';
import { useSessions } from './sessions.tsx';
import { Side } from './Side.tsx';
import { useUsageEvents } from './telemetry.ts';
import { ViewWindows } from './viewWindows.tsx';
import { useWorkspace } from './workspace/useWorkspace.ts';

export function Shell() {
  const platform = usePlatform();
  useCurrentCommands(platform.apps);
  const frame = useFrame();
  const menus = useMenus();
  const workspace = useWorkspace({ platform });
  const walk = useWalk(platform.apps, workspace.state);
  const pages = usePages({ platform, workspace });
  const sessions = useSessions({ platform, menus, workspace });
  const memory = useMemory({ platform, sessions, workspace });
  const keys = useKeyChips();
  const composer = useComposer({ platform, sessions, memory });
  const tickets = useTickets({ platform });
  const panels = usePanels({ platform, sessions, pages, memory, workspace, menus, tickets });
  const chat = useChat({ platform, sessions, panels, memory });
  const modals = useModals({ platform, workspace });
  const asks = useAsks({ platform, sessions, pages, workspace, modals, panels });
  const commands = useCommands({
    frame,
    pages,
    sessions,
    memory,
    panels,
    workspace,
    tickets,
  });
  usePlatformStream({ platform, sessions, memory, panels, workspace });
  useUsageEvents(platform);
  const sensors = useSensors({ platform });
  useDeviceGrants({ platform });
  const triggers = useTriggers({ platform });

  const { sdrag } = frame;
  const daemonUrl = platform.daemon?.kind === 'running' ? platform.daemon.url : null;
  const pictures = useCallback(
    (server: string | undefined, owner: string) =>
      daemonUrl && server
        ? `${daemonUrl}${PUBLISHERS_PATH}${encodeURIComponent(server)}/${encodeURIComponent(owner)}`
        : undefined,
    [daemonUrl],
  );
  return (
    <PublisherPicturesContext value={pictures}>
      <PlatformEvents.Provider value={platform.subscribeTurn}>
        <ShellContext.Provider
          value={{
            platform,
            walk,
            frame,
            menus,
            workspace,
            pages,
            sessions,
            memory,
            keys,
            composer,
            tickets,
            panels,
            chat,
            modals,
            asks,
            commands,
            sensors,
            triggers,
          }}
        >
          <div
            className="hs-shell-frame"
            data-sdrag={sdrag ? 'true' : 'false'}
            onClick={menus.closeMenus}
          >
            <div className="hs-frame-tint" />
            <div className="hs-frame-glass" />
            <div className="hs-frame-gloss" />
            <div className="hs-frame-grain" />
            {/* Before the frame body, so every dim over the window covers it. */}
            <Caption />

            <div className="hs-frame-body">
              <Side />
              <InnerWindow />
            </div>

            <TileMenu />
            <TicketSheet />
            <RailMenu />
            <OpenWithMenu />
            <QuitSheet />
            <Walk />
          </div>
          <ViewWindows />
        </ShellContext.Provider>
      </PlatformEvents.Provider>
    </PublisherPicturesContext>
  );
}
