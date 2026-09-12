/**
 * What an app's `ui.js` receives (`docs/PLATFORM.md` §7.4): the object the
 * realm's boot script hands to its default export. A realm draws one slot
 * at a time — the main view, or one panel with the instance key of a
 * many-instance panel — and the page registers a renderer per slot. The
 * rest is the bridge: a call into the app's own backend, its events, its
 * own sessions, storage, and the two things a page may open.
 */
import type { JsonValue } from './index.js';

/** Which surface the page is asked to draw into. */
export interface PanelSlot {
  kind: 'main' | 'panel';
  /** The panel's id, on a panel slot. */
  id?: string;
  /** The instance a many-instance panel was opened with; absent on a fresh
   *  instance and on a one-instance panel. */
  key?: string;
  /** On the main slot: true while a panel stands open beside the view,
   *  which then has the narrower column. */
  beside?: boolean;
}

/** Draws into `element` and answers how to undo it. */
export type SlotRenderer = (element: HTMLElement, slot: PanelSlot) => (() => void) | void;

export interface AppClient {
  app: { id: string; name: string; version: string };
  /** The main view's renderer; answers the way to unregister it. */
  view(render: SlotRenderer): () => void;
  /** One panel's renderer, by the id the manifest declares. */
  panel(id: string, render: SlotRenderer): () => void;
  /** Hears the slot as it stands and each time the shell restates it
   *  without changing which surface is drawn — the main view learning
   *  that a panel opened or closed beside it. Answers the way to stop. */
  slot(fn: (slot: PanelSlot) => void): () => void;
  /** Tabs of this app's own panels, in the window the app is drawn in. A
   *  many-instance panel opens once per key; a key already open is
   *  focused, and retitled where a title is given. Closing names the
   *  instance by its key, or the fresh one opened without a key. */
  panels: {
    open(o: { id: string; key?: string; title?: string }): Promise<void>;
    close(o: { id: string; key?: string }): Promise<void>;
  };
  /** A call into this app's backend, answered by its `ctx.call` handler. */
  call(name: string, body?: JsonValue): Promise<JsonValue>;
  /** This app's events, by name or `'*'`; answers the way to stop. */
  events(type: string, fn: (data: JsonValue) => void): () => void;
  /** This app's own sessions only. */
  session(id: string): { entries(): Promise<JsonValue[]> };
  storage: {
    get(key: string): JsonValue | null;
    set(key: string, value: JsonValue): void;
    /** The one core-owned store, shared with the backend's `ctx.store`. */
    remote: {
      get(key: string): Promise<JsonValue | null>;
      set(key: string, value: JsonValue): Promise<void>;
    };
  };
  /** A link in the user's browser, or a session in the shell. */
  open(target: { url: string } | { session: string }): Promise<void>;
}
