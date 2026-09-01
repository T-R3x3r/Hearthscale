/**
 * The app realm's one bridge (`docs/PLATFORM.md` §7.4): exactly `call`,
 * `events`, `session`, `storage`, `roots` and `open`, each already scoped
 * to this app in the main process. The token never enters this world; the
 * main process stamps every app-originated request with the app.
 */
import { contextBridge, ipcRenderer } from 'electron';

const info = ipcRenderer.sendSync('hs:realm:info') as {
  id: string;
  name: string;
  version: string;
  theme: 'dark' | 'light';
};

// The design system's tokens key off `data-theme`; the preload carries the
// shell's colourway into this document and follows its changes. It runs
// before the document element exists, so the first write waits for it.
let theme = info.theme;
const applyTheme = () => {
  if (document.documentElement) document.documentElement.dataset.theme = theme;
};
document.addEventListener('DOMContentLoaded', applyTheme, { once: true });
ipcRenderer.on('hs:realm:theme', (_event, next: string) => {
  theme = next as 'dark' | 'light';
  applyTheme();
});

contextBridge.exposeInMainWorld('hearthscale', {
  app: { id: info.id, name: info.name, version: info.version },

  call: (name: string, body?: unknown): Promise<unknown> =>
    ipcRenderer.invoke('hs:realm:call', name, body ?? null),

  events: (type: string, fn: (data: unknown) => void): (() => void) => {
    const listener = (_event: unknown, frame: { name: string; data: unknown }) => {
      if (frame.name === type || type === '*') fn(frame.data);
    };
    ipcRenderer.on('hs:realm:event', listener);
    return () => {
      ipcRenderer.off('hs:realm:event', listener);
    };
  },

  session: (id: string) => ({
    entries: (): Promise<unknown[]> => ipcRenderer.invoke('hs:realm:session-entries', id),
  }),

  storage: {
    /** Per-surface UI state, never authoritative. */
    get: (key: string): unknown => {
      const raw = localStorage.getItem(key);
      return raw === null ? null : (JSON.parse(raw) as unknown);
    },
    set: (key: string, value: unknown): void => {
      localStorage.setItem(key, JSON.stringify(value));
    },
    /** The one core-owned store, app-data/<id>/store.json. */
    remote: {
      get: (key: string): Promise<unknown> => ipcRenderer.invoke('hs:realm:store-get', key),
      set: (key: string, value: unknown): Promise<void> =>
        ipcRenderer.invoke('hs:realm:store-set', key, value),
    },
  },

  roots: (): Promise<unknown[]> => ipcRenderer.invoke('hs:realm:roots'),

  /** Opens a link or a file on the user's machine, by the client. */
  open: (target: { url?: string }): Promise<void> => ipcRenderer.invoke('hs:realm:open', target),

  onSlot: (fn: (slot: { kind: 'main' | 'panel'; id?: string }) => void): void => {
    ipcRenderer.on('hs:realm:slot', (_event, slot: { kind: 'main' | 'panel'; id?: string }) =>
      fn(slot),
    );
  },

  ready: (): void => ipcRenderer.send('hs:realm:ready'),
});
