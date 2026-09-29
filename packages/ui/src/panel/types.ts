/**
 * What the right panel is made of: its tabs and their state, and the
 * source a host fills so the panel reads files, repositories and
 * terminals through the platform without holding a token itself.
 */
import type { ReactNode } from 'react';
import type {
  FsListing,
  FsRead,
  PlatformEvent,
  TerminalFrame,
  TerminalSnapshot,
  VcsDiff,
  VcsDiffQuery,
  VcsFile,
  VcsFileQuery,
  VcsRefs,
  VcsRepo,
} from '@hearthscale/contract';
import type { ViewTarget } from '../view/ViewFrame.js';

/** The four core panels, an app's own panel drawn in its realm, and a
 *  view a tool result renders through, placed in the sidebar. */
export type PanelKind = 'browser' | 'files' | 'diff' | 'terminal' | 'app' | 'view';

/** The panels the platform draws itself, which an app declares to have. */
export type CorePanel = 'browser' | 'files' | 'diff' | 'terminal';

/** A browser tab's page: the webview element that holds it, with the
 *  methods the tab's controls and an agent's commands drive it by. */
export interface BrowserPage extends HTMLElement {
  loadURL(url: string): Promise<void>;
  getURL(): string;
  getTitle(): string;
  executeJavaScript(code: string, userGesture?: boolean): Promise<unknown>;
  getWebContentsId(): number;
  isLoading(): boolean;
  goBack(): void;
  goForward(): void;
  canGoBack(): boolean;
  canGoForward(): boolean;
  reload(): void;
  getZoomFactor(): number;
  setZoomFactor(factor: number): void;
  findInPage(text: string, options?: { forward?: boolean; findNext?: boolean }): number;
  stopFindInPage(action: 'clearSelection' | 'keepSelection' | 'activateSelection'): void;
  print(): void;
  setAudioMuted(muted: boolean): void;
}

/** The window's browser pages, one per tab, as the panel's tabs and the
 *  host reach them. A page comes up once its first document is ready and
 *  goes with its tab. */
export interface PageHost {
  /** Lays a tab's page over the slot, or keeps it out of sight with null. */
  place(tab: string, slot: HTMLElement | null): void;
  /** Hears a tab's page now and each time it comes up or goes; answers the
   *  way to stop listening. */
  watch(tab: string, listener: (page: BrowserPage | null) => void): () => void;
  /** A tab's page once it is up, waiting at most `ms`; null when it did
   *  not come up in time. */
  ready(tab: string, ms: number): Promise<BrowserPage | null>;
}

/** One panel an app declares, as the launcher offers it. */
export interface AppPanel {
  app: string;
  id: string;
  title: string;
  /** A many-instance panel opens once per key. */
  instances: 'one' | 'many';
  /** Offered by a plugin attached to the window's app, not by the app. */
  plugin: boolean;
}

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
  /** The page a browser tab shows. */
  url?: string;
  /** The page's own favicon, once it reports one. */
  icon?: string;
  /** The tab is agent-driven: the strip marks it, so a navigation the
   *  person did not make is never anonymous. */
  driven?: boolean;
  /** The file a files tab has open, which is what names it. */
  path?: string;
  /** The folder a files tab lists, where it opens again; its face marks
   *  the tab while no file is open. */
  folder?: string;
  /** The repository and the scope a diff tab reads its patch from. */
  source?: DiffSource;
  /** The folder a terminal tab's shell started in, written on the first
   *  attach so the tab keeps naming the folder it opened. */
  term?: { cwd: string };
  /** The app and panel an app tab draws, with the instance key of a
   *  many-instance panel. */
  app?: { app: string; panel: string; key?: string };
  /** The tool result a view tab renders. */
  view?: ViewTarget;
}

export interface PanelState {
  open: boolean;
  /** Width as a percentage of the content area. */
  w: number;
  full: boolean;
  tabs: PanelTab[];
  active: string | null;
}

/** A change to the panel: the fields to set, or a function of the panel
 *  as it stands when the change applies, which answers them. */
export type PanelChange = Partial<PanelState> | ((state: PanelState) => Partial<PanelState>);

export const PANEL_DEFAULT: PanelState = {
  open: false,
  w: 60,
  full: false,
  tabs: [],
  active: null,
};

export const newTabId = () => crypto.randomUUID().slice(0, 8);

/** The open tab an app panel's opening focuses: the one tab of a
 *  one-instance panel, or the tab of a many-instance panel with the same
 *  key. Undefined when the opening makes a new tab, as a many-instance
 *  panel opened with no key always does. */
export function instanceTab(
  tabs: PanelTab[],
  panel: Pick<AppPanel, 'app' | 'id' | 'instances'>,
  key: string | undefined,
): PanelTab | undefined {
  if (panel.instances === 'many' && key === undefined) return undefined;
  return tabs.find(
    (t) =>
      t.kind === 'app' &&
      t.app?.app === panel.app &&
      t.app.panel === panel.id &&
      (panel.instances === 'one' || t.app.key === key),
  );
}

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
  /** The core panels the window's app declares, in the launcher's order. */
  corePanels: CorePanel[];
  /** A key that changes when the theme's tokens do; the terminal reads
   *  its palette again on it. */
  paint: string;
  fsList(path: string): Promise<FsListing>;
  /** Throws a `PanelRefusal` that says in words why the platform refused. */
  fsRead(path: string): Promise<FsRead>;
  /** The granted folders `git` answers for, each at its own top level:
   *  one list the host keeps, read again after a grant changes or when
   *  `again` is set. */
  repos(again: boolean): Promise<VcsRepo[]>;
  refs(root: string): Promise<VcsRefs>;
  diff(query: VcsDiffQuery): Promise<VcsDiff>;
  /** One file whole, as a scope's new side holds it. */
  diffFile(query: VcsFileQuery): Promise<VcsFile>;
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
  /** The keys that copy from a terminal and paste into it on this
   *  platform, as the person reads them. */
  terminalKeys: { copy: string; paste: string };
  /** The system's icon of a file or a folder as a picture address; null
   *  when the system draws none. */
  fileIcon(path: string, isDir: boolean): Promise<string | null>;
  /** The partition a file preview's guest runs on. */
  previewPartition: string;
  /** The address a preview guest loads for one file; every other file
   *  stays out of the preview's reach. Null when the host cannot show it. */
  previewAddress(path: string): Promise<string | null>;
  /** The name of the app the system opens a file with; null for none. */
  defaultApp(path: string): Promise<string | null>;
  /** Opens a path with the OS. */
  openPath(path: string): void;
  openExternal(url: string): void;
  /** The window's browser pages, which the host lays out in its page
   *  layer and drives an agent's commands against. */
  pages: PageHost;
  /** The key combination a command is bound to, as the person reads it;
   *  undefined when nothing is bound. */
  shortcut(command: string): string | undefined;
  /** A back or forward press the host saw over a guest page, which the
   *  page itself swallowed. Returns the way to stop listening. */
  onStep(listener: (step: 'back' | 'forward') => void): () => void;
  /** Every event the host receives, for the retries a card's answer allows. */
  events(listener: (event: PlatformEvent) => void): () => void;
  /** The panels the apps of this window offer to the launcher. */
  appPanels: AppPanel[];
  /** An app's own icon, for its views' tabs. */
  appMark(app: string, size: number): ReactNode;
  /** A panel's own icon, else its app's, for the launcher and the tab. */
  panelMark(panel: { app: string; id: string }, size: number): ReactNode;
  /** Draws an app's realm, which serves every tab of the app's panels:
   *  the panel keeps one per app in one place and hands it the panel and
   *  key of the tab to draw, and whether that tab is on screen. */
  renderApp(target: NonNullable<PanelTab['app']>, shown: boolean): ReactNode;
  /** Draws a view tab: the host frames the view in the panel. */
  renderView(tab: PanelTab): ReactNode;
}
