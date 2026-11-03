/**
 * The window the dashboard draws in. The Server's own window reaches the
 * daemon on its computer; a window of Hearthscale on another computer
 * reaches a Server that computer manages, through Hearthscale, and leaves
 * out what only the Server's own computer can do.
 */
import type { HubTask } from '@hearthscale/contract';
import type { Progress } from './types.ts';

export interface ServerState {
  phase: 'starting' | 'running' | 'stopping' | 'stopped' | 'failed';
  error: string | null;
  /** The Server starts again on its own after it stops: the desktop owns
   *  it with "Start Server automatically" on. */
  automatic: boolean;
}

export type Shown = { model: string } | 'runtime' | 'requests' | { explore: HubTask };

/** The colourway a scheme wears: its folder, and that scheme's sheet where
 *  the person's themes folder holds the folder. */
export interface Worn {
  folder: string;
  sheet: string | null;
}

export interface Appearance {
  scheme: 'system' | 'light' | 'dark';
  /** The light scheme's colourway, or null for the built-in look. */
  light: Worn | null;
  /** The dark scheme's colourway, or null for the built-in look. */
  dark: Worn | null;
}

/** The window's own frame: its state and its caption buttons. */
export interface HostWindow {
  isMaximized(): Promise<boolean>;
  onResized(fn: () => void): Promise<() => void>;
  minimize(): void;
  toggleMaximize(): void;
  close(): void;
}

export interface Host {
  /** What every route's path follows. */
  base: string;
  /** The bearer each request carries; none where the window's own channel
   *  carries the caller. */
  bearer: string | null;
  /** The name of the computer whose Server this window manages from
   *  another computer; null in the Server's own window. */
  remote: string | null;
  serverStatus(): Promise<ServerState>;
  onServerState(onState: (state: ServerState) => void): Promise<() => void>;
  setServerRunning(running: boolean): Promise<void>;
  /** What the window was last asked to show, once; null when nothing. */
  takeShown(): Promise<Shown | null>;
  /** Calls back when the window is asked to show something. */
  onShow(fn: () => void): Promise<() => void>;
  keepOnTop(on: boolean): Promise<void>;
  /** A model file the person picks in the system's dialog; null when they
   *  close it. */
  pickModelFile(projector: boolean): Promise<string | null>;
  /** A folder the person picks in the system's dialog; null when they
   *  close it. */
  pickModelsFolder(): Promise<string | null>;
  /** Opens a web page in the person's browser. */
  openExternal(url: string): Promise<void>;
  /** Installs the newer window app and starts it again. */
  installUpdate(onProgress: (progress: Progress) => void): Promise<void>;
  appearance(): Promise<Appearance>;
  window: HostWindow;
}

let current: Host | null = null;

/** Names the window, once, before the dashboard's first render. */
export function setHost(host: Host): void {
  current = host;
}

export function host(): Host {
  if (!current) throw new Error('The dashboard drew before its window was named.');
  return current;
}
