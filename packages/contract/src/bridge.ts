/**
 * The realm bridge: what an app's `ui.js` receives, served by the shell's
 * preload for the realm. A platform call is a JSON message to the
 * desktop's main process, attributed by the guest's `webContents` id and
 * forwarded to the daemon with the realm token, which never enters the
 * document; the slot, the appearance and the session on screen pass
 * between the page and the shell that draws it.
 */
import type {
  CompletionDelta,
  CompletionRequest,
  Job,
  JobInput,
  JobKind,
  Mount,
  Session,
  TerminalFrame,
  TerminalSnapshot,
} from './session.ts';

/** Which surface the page is asked to draw into. */
export interface RealmSlot {
  kind: 'main' | 'panel';
  /** The panel's id, on a panel slot. */
  id?: string;
  /** The instance a many-instance panel was opened with. */
  key?: string;
  /** On the main slot: the app's session the shell has selected, or null
   *  for none. */
  session?: string | null;
}

/** Draws into the slot's element and answers how to undo it. The
 *  element's type is the page's own DOM type; this file names none. */
export type SlotRenderer<E = object> = (element: E, slot: RealmSlot) => (() => void) | void;

export interface RealmAppearance {
  scheme: 'light' | 'dark';
  /** The theme's own sheet and the colourway, as `@layer` bodies. */
  theme: string;
  colourway: string;
  /** The `@font-face` rules of the worn font set. */
  fontFaces: string;
  fontApp: string | null;
  fontMono: string | null;
  glass: number;
  chatSize: number;
  zoom: number;
}

/** What an app's page asks of the standard chat it mounts. */
export interface RealmChatOptions {
  /** The session the chat opens with; none shows the opening screen. */
  session?: string | null;
  /** The opening screen's headline. */
  greeting?: string;
  /** The session the chat is in, each time that changes: one the first
   *  message created, or one the page opened. */
  onSession?: (session: string | null) => void;
}

/** The mounted chat. */
export interface RealmChat {
  /** Shows another session, or the opening screen for null. */
  open(session: string | null): void;
  /** Unmounts the chat. */
  dispose(): void;
}

/** A realm's client: what `ui.js`'s default export is called with. */
export interface RealmClient<E = object> {
  app: { id: string; name: string; version: string };
  /** The main view's renderer; answers the way to unregister it. */
  view(render: SlotRenderer<E>): () => void;
  /** One panel's renderer, by the id the manifest declares. */
  panel(id: string, render: SlotRenderer<E>): () => void;
  /** Hears the slot as it stands and each time the shell restates it. */
  slot(fn: (slot: RealmSlot) => void): () => void;
  /** The standard chat, transcript and composer, mounted into an element
   *  the page owns and fed this app's sessions; it fills the element's
   *  box. The cards stay the shell's, drawn above the realm. */
  chat(element: E, options?: RealmChatOptions): RealmChat;
  asks: {
    /** Where the page's own composer is: the shell docks this app's
     *  requests on it, drawn in the shell's look and answered only in the
     *  shell. Answers the way to stop following the element; the standard
     *  chat anchors its composer by itself. */
    anchor(element: E | null): () => void;
    /** Hears what waits docked on the anchored composer: `question` for
     *  the agent's question, which also takes the person's own words,
     *  `request` for a card answered only by its buttons, or `null`.
     *  Hears the state at once; answers the way to stop listening. */
    docked(fn: (waiting: 'request' | 'question' | null) => void): () => void;
    /** Answers the docked question with the words the person typed in
     *  the page's own composer. */
    answer(text: string): void;
  };
  panels: {
    open(o: { id: string; key?: string; title?: string }): Promise<void>;
    close(o: { id: string; key?: string }): Promise<void>;
  };
  /** A private call into the app's own backend. */
  invoke(method: string, params?: unknown): Promise<unknown>;
  sessions: {
    list(): Promise<Session[]>;
    open(id: string): Promise<Session>;
    create(body: { title?: string; message?: string }): Promise<Session>;
    send(id: string, text: string): Promise<void>;
    entries(id: string): Promise<unknown[]>;
  };
  /** This app's events, by name or `'*'`; answers the way to stop. */
  events(name: string, fn: (data: unknown) => void): () => void;
  assets: {
    get(id: string): Promise<{ bytes: Uint8Array; mediaType: string }>;
    put(bytes: Uint8Array, mediaType: string, name?: string): Promise<string>;
    release(id: string): Promise<void>;
  };
  roots: {
    list(): Promise<Mount[]>;
    /** Opens the system's picker right after the person's own click or
     *  key press, with the access named on its button; the pick is the
     *  person's act, and becomes a grant and a mount. Needs `roots` in
     *  `uses`. */
    request(
      purpose: string,
      shape: 'folder' | 'file',
      mode: 'read' | 'read-write',
    ): Promise<Mount | null>;
  };
  storage: {
    /** The one core-owned store, shared with the backend's `store`. */
    remote: {
      get(key: string): Promise<unknown>;
      set(key: string, value: unknown): Promise<void>;
    };
  };
  /** A session in the shell, or an `https:` page in the browser. */
  open(target: { session: string } | { url: string }): Promise<void>;
  models: {
    /** One streaming completion on the app's chosen chat card or the
     *  chat role; answers the way to cancel it. */
    complete(request: CompletionRequest, onDelta: (delta: CompletionDelta) => void): () => void;
  };
  jobs: {
    submit(kind: JobKind, input: JobInput): Promise<Job>;
    get(id: string): Promise<Job>;
    cancel(id: string): Promise<Job>;
    /** Every move of this app's jobs. */
    watch(fn: (job: Job) => void): () => void;
  };
  terminals: {
    open(body: { id: string; cwd: string; cols: number; rows: number }): Promise<TerminalSnapshot>;
    stream(id: string, onFrame: (frame: TerminalFrame) => void, onGone: () => void): () => void;
    write(id: string, data: string): Promise<void>;
    resize(id: string, cols: number, rows: number): Promise<void>;
    close(id: string): Promise<void>;
  };
}
