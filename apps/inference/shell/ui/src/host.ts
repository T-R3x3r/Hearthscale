import type { HubTask } from '@hearthscale/contract';
import type { Progress } from './types.ts';

export interface ServerState {
  phase: 'starting' | 'running' | 'stopping' | 'stopped' | 'failed';
  error: string | null;
  /** The Server starts again on its own after it stops: the desktop owns
   *  it with "Start Server automatically" on. */
  automatic: boolean;
}

/** A model the app that opened Explore recommends, with the word beside it. */
export interface RecommendedModel {
  repo: string;
  word: string;
}

export type Shown =
  | { model: string }
  | 'runtime'
  | 'requests'
  | { explore: { task: HubTask; languages: string[]; recommended: RecommendedModel[] } }
  | { repository: { repo: string; file: string | null } };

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

interface HostWindow {
  isMaximized(): Promise<boolean>;
  onResized(fn: () => void): Promise<() => void>;
  minimize(): void;
  toggleMaximize(): void;
  close(): void;
}

export interface Host {
  base: string;
  bearer: string | null;
  remote: string | null;
  serverStatus(): Promise<ServerState>;
  onServerState(onState: (state: ServerState) => void): Promise<() => void>;
  setServerRunning(running: boolean): Promise<void>;
  /** What the window was last asked to show, once; null when nothing. */
  takeShown(): Promise<Shown | null>;
  onShow(fn: () => void): Promise<() => void>;
  keepOnTop(on: boolean): Promise<void>;
  pickModelFile(projector: boolean): Promise<string | null>;
  pickModelsFolder(): Promise<string | null>;
  openExternal(url: string): Promise<void>;
  installUpdate(onProgress: (progress: Progress) => void): Promise<void>;
  appearance(): Promise<Appearance>;
  window: HostWindow;
}

let current: Host | null = null;

export function setHost(host: Host): void {
  current = host;
}

export function host(): Host {
  if (!current) throw new Error('The dashboard drew before its window was named.');
  return current;
}
