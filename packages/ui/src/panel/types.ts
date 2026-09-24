/**
 * What the right panel is made of: its tabs and their state, and the
 * source a host fills so the panel reads files, repositories and
 * terminals through the platform without holding a token itself.
 */
import type {
  FsListing,
  FsRead,
  PlatformEvent,
  TerminalFrame,
  TerminalSnapshot,
  VcsDiff,
  VcsDiffQuery,
  VcsRefs,
  VcsRepo,
} from '@hearthscale/contract';

export type PanelKind = 'files' | 'diff' | 'terminal';

/** What a diff tab reads: a repository the person granted, one of the
 *  three scopes `git` answers, the base a `branch` scope compares against,
 *  and the files the view is narrowed to. */
export interface DiffSource {
  root: string;
  scope: 'working' | 'staged' | 'branch';
  base?: string;
  paths?: string[];
}

export interface PanelTab {
  id: string;
  kind: PanelKind;
  title: string;
  /** The file a files tab has open, which is what names it. */
  path?: string;
  /** The repository and the scope a diff tab reads its patch from. */
  source?: DiffSource;
  /** The folder a terminal tab's shell started in, written on the first
   *  attach so the tab keeps naming the folder it opened. */
  term?: { cwd: string };
}

export interface PanelState {
  open: boolean;
  /** Width as a percentage of the content area. */
  w: number;
  full: boolean;
  tabs: PanelTab[];
  active: string | null;
}

export const PANEL_DEFAULT: PanelState = {
  open: false,
  w: 60,
  full: false,
  tabs: [],
  active: null,
};

export const newTabId = () => crypto.randomUUID().slice(0, 8);

/** A refusal the platform answered, as the source raises it. */
export interface PanelRefusal {
  code: string;
  message: string;
}

/** How the panel reaches the platform. Every method answers for the app
 *  whose window the panel sits in. */
export interface PanelSource {
  /** The person's home folder, where a tab with no folder starts. */
  home: string;
  /** A key that changes when the theme's tokens do; the terminal reads
   *  its palette again on it. */
  paint: string;
  fsList(path?: string): Promise<FsListing>;
  /** Throws a `PanelRefusal` when the platform refused; a card is then
   *  open and a retry after `grant.changed` or `ask.changed` succeeds. */
  fsRead(path: string): Promise<FsRead>;
  /** The granted folders `git` answers for, each at its own top level. */
  repos(): Promise<VcsRepo[]>;
  refs(root: string): Promise<VcsRefs>;
  diff(query: VcsDiffQuery): Promise<VcsDiff>;
  terminalOpen(body: {
    id: string;
    cwd: string;
    cols: number;
    rows: number;
  }): Promise<TerminalSnapshot>;
  /** Reads one terminal's frames until the returned function is called;
   *  `onGone` says the platform holds no shell under the id. */
  terminalStream(
    id: string,
    onFrame: (frame: TerminalFrame) => void,
    onGone: () => void,
  ): () => void;
  terminalWrite(id: string, data: string): Promise<void>;
  terminalResize(id: string, cols: number, rows: number): Promise<void>;
  terminalClose(id: string): Promise<void>;
  /** Opens a path with the OS. */
  openPath(path: string): void;
  openExternal(url: string): void;
  /** Every event the host receives, for the retries a card's answer allows. */
  events(listener: (event: PlatformEvent) => void): () => void;
}
