/**
 * The app realm's one bridge (`docs/PLATFORM.md` §7.4): exactly `call`,
 * `events`, `session`, `storage`, `roots`, `open` and `panels`, each
 * already scoped to this app in the main process. The token never enters
 * this world; the main process stamps every app-originated request with
 * the app.
 */
import { contextBridge, ipcRenderer, webFrame } from 'electron';
import { fontFaces, type RealmAppearance } from '../shared/realm-appearance.ts';

const info = ipcRenderer.sendSync('hs:realm:info') as {
  id: string;
  name: string;
  version: string;
  appearance: RealmAppearance;
};

let appearance = info.appearance;
let sheet: HTMLStyleElement | null = null;
let preferences: CSSStyleDeclaration | null = null;
const applyAppearance = () => {
  const root = document.getElementById('root');
  if (!root) return;
  document.documentElement.dataset.theme = appearance.scheme;
  root.dataset.theme = appearance.scheme;
  root.classList.add('hs-app', 'hs-shell', 'hs-realm');
  if (!sheet) {
    sheet = document.createElement('style');
    sheet.dataset.hearthscaleAppearance = '';
    document.head.append(sheet);
  }
  sheet.textContent = `@layer hs.theme { ${appearance.css} } @layer hs.colourway { ${appearance.colourway} } ${appearance.font ? fontFaces(appearance.font) : ''}`;
  if (!preferences) {
    const preferenceSheet = document.createElement('style');
    preferenceSheet.dataset.hearthscalePreferences = '';
    preferenceSheet.textContent = '.hs-realm {}';
    document.head.append(preferenceSheet);
    preferences = (preferenceSheet.sheet!.cssRules[0] as CSSStyleRule).style;
  }
  preferences.setProperty('--gs', String(appearance.glass));
  preferences.setProperty('--chat-size', `${appearance.chatSize}px`);
  if (appearance.font) preferences.setProperty('--font-app', appearance.font.app);
  else preferences.removeProperty('--font-app');
  if (appearance.font?.mono) preferences.setProperty('--font-mono', appearance.font.mono);
  else preferences.removeProperty('--font-mono');
  webFrame.setZoomFactor(appearance.zoom);
};
document.addEventListener('DOMContentLoaded', applyAppearance, { once: true });
ipcRenderer.on('hs:realm:appearance', (_event, next: RealmAppearance) => {
  appearance = next;
  applyAppearance();
});

contextBridge.exposeInMainWorld('hearthscale', {
  app: { id: info.id, name: info.name, version: info.version },

  call: async (name: string, body?: unknown): Promise<unknown> => {
    const answer = (await ipcRenderer.invoke('hs:realm:call', name, body ?? null)) as
      { value: unknown } | { error: string };
    if ('error' in answer) throw new Error(answer.error);
    return answer.value;
  },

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

  /** Opens a link in the user's browser, or a session in the shell. */
  open: (target: { url?: string; session?: string }): Promise<void> =>
    ipcRenderer.invoke('hs:realm:open', target),

  /** Tabs of this app's own panels, in the window the app is drawn in. */
  panels: {
    open: (o: { id: string; key?: string; title?: string }): Promise<void> =>
      ipcRenderer.invoke('hs:realm:panel-open', o),
    close: (o: { id: string; key?: string }): Promise<void> =>
      ipcRenderer.invoke('hs:realm:panel-close', o),
  },

  onSlot: (
    fn: (slot: { kind: 'main' | 'panel'; id?: string; key?: string; beside?: boolean }) => void,
  ): void => {
    ipcRenderer.on(
      'hs:realm:slot',
      (_event, slot: { kind: 'main' | 'panel'; id?: string; key?: string; beside?: boolean }) => {
        document.getElementById('root')?.setAttribute('data-slot', slot.kind);
        fn(slot);
      },
    );
  },

  ready: (): void => ipcRenderer.sendToHost('hs:realm:ready'),
});
