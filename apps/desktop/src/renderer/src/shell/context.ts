/**
 * The shell's state, one part per hook, as `Shell` provides it to the
 * parts of the window that draw it.
 */
import { createContext, useContext } from 'react';
import type { AsksState } from './asks.tsx';
import type { ChatState } from './chat.ts';
import type { CommandsState, KeyChips } from './commands.tsx';
import type { ComposerState } from './composer.ts';
import type { FrameState } from './frame.ts';
import type { MemoryState } from './memory.ts';
import type { MenusState } from './menus.tsx';
import type { ModalsState } from './modals.tsx';
import type { WalkState } from './onboarding/walk.tsx';
import type { PagesState } from './pages.ts';
import type { PanelsState } from './panels.tsx';
import type { PlatformState } from './platform.ts';
import type { TicketsState } from './rooms.tsx';
import type { SessionsState } from './sessions.tsx';
import type { SensorsWindow } from './sensors.ts';
import type { TriggersWindow } from './triggers.ts';
import type { WorkspaceHook } from './workspace/useWorkspace.ts';

export interface ShellState {
  platform: PlatformState;
  walk: WalkState;
  frame: FrameState;
  menus: MenusState;
  workspace: WorkspaceHook;
  pages: PagesState;
  sessions: SessionsState;
  memory: MemoryState;
  keys: KeyChips;
  composer: ComposerState;
  tickets: TicketsState;
  panels: PanelsState;
  chat: ChatState;
  modals: ModalsState;
  asks: AsksState;
  commands: CommandsState;
  sensors: SensorsWindow;
  triggers: TriggersWindow;
}

export const ShellContext = createContext<ShellState | null>(null);

export function useShell(): ShellState {
  const shell = useContext(ShellContext);
  if (!shell) throw new Error('useShell is called outside the shell');
  return shell;
}
