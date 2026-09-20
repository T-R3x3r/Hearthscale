/**
 * The renderer's one bridge: where the session server listens, the token to
 * speak to it, the machine's appearance preference with the theme folders it
 * names already read from disk, the keybinding overrides, and the appearance
 * and keybinding controls the settings surface needs. Everything else the
 * renderer does goes over that HTTP API, exactly like every other surface.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { contextBridge, ipcRenderer, webFrame } from 'electron';
import type { ServerAppStatus } from '../main/server-app.ts';
import type { ThemeInstall } from '../main/theme-install.ts';
import type { UpdateState } from '../main/updates.ts';
import { colourwayFolder, generateColourway } from '../shared/colourway.ts';
import { listSets, readFontSet, readIconSet } from '../shared/interface.ts';
import { keybindingsFile, readKeybindings } from '../shared/keybindings.ts';
import type { Appearance } from '../shared/palette.ts';
import { readAppearance } from '../shared/preference.ts';
import { listThemes, readTheme } from '../shared/theme.ts';
import { readWornAppearance, type WornAppearance } from '../shared/worn-appearance.ts';

// Where the session server listens and the keychain token that speaks to
// it, from the main process — never from the command line, which any code
// in the renderer could read through process.argv.
const conn = ipcRenderer.sendSync('hs:conn') as { url: string; token: string };

const sharedDir = process.env.HEARTHSCALE_SHARED_DIR ?? '';
const appearance = readAppearance(sharedDir);
const themesDir = join(sharedDir, 'themes');
const themeDirs = [themesDir, process.env.HEARTHSCALE_BUNDLED_THEMES_DIR ?? ''];
// The drop-in folders exist from the first run, so the buttons that open
// them always have somewhere to go.
const iconsDir = join(sharedDir, 'icons');
const fontsDir = join(sharedDir, 'fonts');
if (sharedDir) for (const dir of [iconsDir, fontsDir]) mkdirSync(dir, { recursive: true });
const fontDirs = [fontsDir, process.env.HEARTHSCALE_BUNDLED_FONTS_DIR ?? ''];

const worn = (prefs: Appearance) => readWornAppearance(prefs, themeDirs, [iconsDir], fontDirs);

/** The one thing a walkthrough writes: which sequences have been finished
 *  on this machine. `client` is the client's own first run; every other
 *  key is an app id against the version of the sequence its manifest
 *  declares. Each card asks the product what is true, so no step and no
 *  refusal is held here. */
const seenFile = join(sharedDir, 'onboarding.json');

function onboardingSeen(): Record<string, number | boolean> {
  try {
    return JSON.parse(readFileSync(seenFile, 'utf8')) as Record<string, number | boolean>;
  } catch {
    return {};
  }
}

interface OverlayGeometry {
  getTitlebarAreaRect: () => DOMRect;
  addEventListener: (type: 'geometrychange', listener: () => void) => void;
}
const overlay =
  process.platform === 'win32'
    ? (navigator as Navigator & { windowControlsOverlay?: OverlayGeometry }).windowControlsOverlay
    : undefined;
if (overlay) {
  // Where the page's half of the grab bar ends. The rect is empty until
  // the page has a layout, so the load is the first moment worth telling.
  const report = () =>
    ipcRenderer.send(
      'hs:caption-area',
      overlay.getTitlebarAreaRect().width * webFrame.getZoomFactor(),
    );
  overlay.addEventListener('geometrychange', report);
  window.addEventListener('load', report);

  // The page never sees the pointer on the system's buttons, nor anywhere
  // on the grab bar, which is a drag region and so is hit-tested away from
  // it. A move anywhere else is the last warning it can give, and is what
  // sets the main process watching the cursor.
  let nudged = 0;
  window.addEventListener('mousemove', () => {
    if (Date.now() - nudged < 150) return;
    nudged = Date.now();
    ipcRenderer.send('hs:caption-near');
  });
}

contextBridge.exposeInMainWorld('hearthscale', {
  harnessUrl: conn.url,
  token: conn.token,
  /** The OS family, for the grab bar's per-OS layout. */
  platform: process.platform,
  /** The user's home folder, which paths on screen collapse to `~`. */
  home: homedir(),
  /** Opens a file with the OS default application. Resolves to an empty
   *  string on success, an error message otherwise. */
  openPath: (path: string): Promise<string> => ipcRenderer.invoke('hs:open-path', path),
  /** The system open dialog: several files, or one folder. Empty when
   *  cancelled. */
  pick: (kind: 'files' | 'folder'): Promise<string[]> => ipcRenderer.invoke('hs:pick', kind),
  /** The machine's own icon for a file, as a data URL; null when the
   *  system offers none. With `thumbnail`, a picture's own image where the
   *  shell has one. */
  fileIcon: (path: string, isDir: boolean, thumbnail: boolean): Promise<string | null> =>
    ipcRenderer.invoke('hs:file-icon', path, isDir, thumbnail),
  /** The face an unremarkable folder wears on this machine. */
  folderIcon: (): Promise<string | null> => ipcRenderer.invoke('hs:folder-icon'),
  /** Hands an http(s) page to the machine's default browser. */
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('hs:open-external', url),
  /** Whether the persistent profile holds an `httpOnly` cookie for an
   *  origin, so a read of it travels as the profile. */
  browserAuthenticated: (origin: string): Promise<boolean> =>
    ipcRenderer.invoke('hs:browser-authenticated', origin),
  /** A driven tab's screenshot as base64 PNG, captured in the main
   *  process so occlusion cannot blank it. */
  browserCapture: (webContentsId: number): Promise<string | null> =>
    ipcRenderer.invoke('hs:browser-capture', webContentsId),
  /** The headless browser: navigate and run script in a hidden window on
   *  the persistent profile, for a `headless` open or an unviewed
   *  session. Returns the landed url, title and webContents id. */
  hbNavigate: (
    sessionId: string,
    url: string,
  ): Promise<{ url: string; title: string; wcId: number }> =>
    ipcRenderer.invoke('hs:hb:navigate', sessionId, url),
  hbExec: (
    sessionId: string,
    code: string,
  ): Promise<{ result: unknown; url: string; title: string; wcId: number }> =>
    ipcRenderer.invoke('hs:hb:exec', sessionId, code),
  hbClose: (sessionId: string): Promise<void> => ipcRenderer.invoke('hs:hb:close', sessionId),
  /** The surface's half of a connector login: the main process hosts the
   *  loopback listener, opens the browser and posts the callback back. */
  connectorLogin: (id: string): Promise<{ connector?: string; error?: string }> =>
    ipcRenderer.invoke('hs:connector-login', id),
  /** What supervision of the Server app has to say about this device's
   *  engine, for the Providers page's This device row. */
  serverStatus: (): Promise<ServerAppStatus> => ipcRenderer.invoke('hs:server:status'),
  /** Clears the restart counter and probes the engine's port again. */
  serverRetry: (): Promise<void> => ipcRenderer.invoke('hs:server:retry'),
  /** Shows the Server window: the title bar's press. */
  showServer: (): void => ipcRenderer.send('hs:server:show'),
  serverAutomatic: (): Promise<boolean> => ipcRenderer.invoke('hs:server:automatic'),
  setServerAutomatic: (on: boolean): Promise<boolean> =>
    ipcRenderer.invoke('hs:server:set-automatic', on),
  /** The update flow, whose whole state the main process holds: the
   *  standing answer, the three actions, and the automatic check's
   *  toggle. Each action answers with the state it left behind; an
   *  install that starts never answers, because the app quits. */
  updateState: (): Promise<UpdateState> => ipcRenderer.invoke('hs:update:state'),
  updateCheck: (): Promise<UpdateState> => ipcRenderer.invoke('hs:update:check'),
  updateDownload: (): Promise<UpdateState> => ipcRenderer.invoke('hs:update:download'),
  updateInstall: (): Promise<UpdateState> => ipcRenderer.invoke('hs:update:install'),
  updateAuto: (on: boolean): Promise<UpdateState> => ipcRenderer.invoke('hs:update:auto', on),
  /** Every transition, including the drain's falling count. Returns the
   *  way to stop listening. */
  onUpdateChanged: (fn: (state: UpdateState) => void): (() => void) => {
    const listener = (_event: unknown, state: UpdateState) => fn(state);
    ipcRenderer.on('hs:update:changed', listener);
    return () => {
      ipcRenderer.off('hs:update:changed', listener);
    };
  },
  /** The sandbox's one elevated step, behind a single UAC prompt. */
  sandboxSetup: (): Promise<{ cancelled: boolean; status: string }> =>
    ipcRenderer.invoke('hs:sandbox-setup'),
  /** A page asking for a tab of one of its own panels to open or close.
   *  Returns the way to stop listening. */
  onRealmPanel: (
    fn: (request: {
      app: string;
      action: 'open' | 'close';
      id: string;
      key?: string;
      title?: string;
    }) => void,
  ): (() => void) => {
    const listener = (_event: unknown, request: Parameters<typeof fn>[0]) => fn(request);
    ipcRenderer.on('hs:realm-panel', listener);
    return () => {
      ipcRenderer.off('hs:realm-panel', listener);
    };
  },
  /** A page asking the shell to open a session. Returns the way to stop
   *  listening. */
  onRealmOpenSession: (fn: (sessionId: string) => void): (() => void) => {
    const listener = (_event: unknown, sessionId: string) => fn(sessionId);
    ipcRenderer.on('hs:realm-open-session', listener);
    return () => {
      ipcRenderer.off('hs:realm-open-session', listener);
    };
  },
  /** Which of the system's caption buttons the pointer is on, counting
   *  from the left of the strip; -1 for none. */
  /** Which way the pointer's side buttons ask the panel to step, for a
   *  press that landed on a page the panel is showing and so never reached
   *  the document. Returns the way to stop listening. */
  onPanelStep: (fn: (direction: 'back' | 'forward') => void): (() => void) => {
    const listener = (_event: unknown, direction: 'back' | 'forward') => fn(direction);
    ipcRenderer.on('hs:panel-step', listener);
    return () => {
      ipcRenderer.off('hs:panel-step', listener);
    };
  },
  onCaptionHover: (fn: (index: number) => void): void => {
    ipcRenderer.on('hs:caption-hover', (_event, index: number) => fn(index));
  },
  /** Whether the window fills the screen, for the restore glyph: the
   *  standing answer first, then every change. */
  onMaximized: (fn: (maximized: boolean) => void): void => {
    ipcRenderer.on('hs:maximized-changed', (_event, maximized: boolean) => fn(maximized));
    void ipcRenderer.invoke('hs:maximized').then(fn);
  },
  /** The appearance preference as the file holds it at boot. */
  appearance,
  /** What a preference wears, read from disk: the five axes at once. */
  theme: (prefs: Appearance): WornAppearance => worn(prefs),
  /** One theme folder, problems and all, for a tile that names them. */
  readTheme: (folder: string) => readTheme(themeDirs, folder),
  /** Every theme folder, the user's first, then the bundled. */
  listThemes: () => listThemes(themeDirs),
  /** Only the folders in the user's themes folder, which may be removed. */
  userThemes: () => listThemes([themesDir]).map((theme) => theme.folder),
  /** Removes a theme folder. Only the user's own folder is reachable. */
  deleteTheme: (folder: string): void => {
    rmSync(join(themesDir, folder), { recursive: true, force: true });
  },
  /** Installs a theme the Marketplace lists into the user's themes folder,
   *  checked against the catalogue's hash and the theme lint; a folder of
   *  that id already there is replaced. */
  installTheme: (entry: ThemeInstall): Promise<void> =>
    ipcRenderer.invoke('hs:theme-install', entry),
  /** Every change under the themes folder or inside the worn theme: the
   *  main process watches, the renderer re-reads. Returns the way to stop
   *  listening. */
  onThemesChanged: (fn: () => void): (() => void) => {
    const listener = () => fn();
    ipcRenderer.on('hs:themes', listener);
    return () => {
      ipcRenderer.off('hs:themes', listener);
    };
  },
  /** A `hearthscale://` address the machine handed the client, from a
   *  link elsewhere. Subscribing also asks for one that arrived before
   *  the shell was listening. Returns the way to stop listening. */
  onOpenUrl: (fn: (url: string) => void): (() => void) => {
    const listener = (_event: unknown, url: string) => fn(url);
    ipcRenderer.on('hs:open-url', listener);
    ipcRenderer.send('hs:open-url-ready');
    return () => {
      ipcRenderer.off('hs:open-url', listener);
    };
  },
  /** The user's themes folder, where a new one is dropped. */
  themesDir,
  /** The drop-in folders for icon sets and fonts. */
  iconsDir,
  fontsDir,
  listIconSets: () => listSets([iconsDir]),
  loadIconSet: (folder: string) => readIconSet([iconsDir], themeDirs, folder),
  /** The user's fonts first, then the ones that ship with the app. */
  listFontSets: () => listSets(fontDirs),
  loadFontSet: (folder: string) => readFontSet(fontDirs, themeDirs, folder),
  /** Writes a colourway folder from one accent per scheme — the same three
   *  files a hand-authored one holds. Returns the folder name. */
  saveColourway: (name: string, lightAccent: string, darkAccent: string): string => {
    const folder = colourwayFolder(name.trim());
    const dir = join(themesDir, folder);
    const made = generateColourway(name.trim(), lightAccent, darkAccent);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'manifest.json'), made.manifest);
    writeFileSync(join(dir, 'light.css'), made.light);
    writeFileSync(join(dir, 'dark.css'), made.dark);
    return folder;
  },
  /** The two sheets a colourway would hold, without writing anything. */
  previewColourwayCss: (name: string, lightAccent: string, darkAccent: string) => {
    const made = generateColourway(name, lightAccent, darkAccent);
    return { folder: name, name, light: made.light, dark: made.dark };
  },
  /** Writes the machine-shared appearance preference; the caller applies it
   *  in place. A null colourway, icon set or font names the built-in one. */
  setAppearance: (next: Appearance): void => {
    writeFileSync(join(sharedDir, 'appearance.json'), JSON.stringify(next, null, 2));
    ipcRenderer.send('hs:appearance');
  },
  /** The interface size: Chromium's page zoom. */
  setZoom: (factor: number): void => webFrame.setZoomFactor(factor),
  zoomFactor: (): number => webFrame.getZoomFactor(),
  /** Which walkthrough sequences this machine has finished. */
  onboardingSeen,
  /** Written when a sequence reaches its end, and never anywhere else. */
  markOnboardingSeen: (key: string, value: number | boolean): void => {
    writeFileSync(seenFile, JSON.stringify({ ...onboardingSeen(), [key]: value }, null, 2));
  },
  /** The keybinding overrides as the file holds them at boot. */
  keybindings: readKeybindings(sharedDir),
  /** Writes the whole override map; the renderer applies it in place. */
  setKeybindings: (next: Record<string, string | null>): void => {
    writeFileSync(keybindingsFile(sharedDir), JSON.stringify(next, null, 2));
  },
});
