/**
 * The client's update flow: one state object, the pure reducers over it,
 * and a thin effect layer over `electron-updater`'s `autoUpdater`. The
 * renderer never imports `electron-updater`; it sees `UpdateState` and the
 * `hs:update:*` channels.
 *
 * Nothing downloads or installs on its own: `autoDownload` and
 * `autoInstallOnAppQuit` are off, and every action is a press. The one
 * automatic call is the check, and the toggle stops it.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { app, ipcMain, type BrowserWindow } from 'electron';

// `electron-updater` is CommonJS, stays outside the main bundle, and
// publishes `autoUpdater` as a lazy `Object.defineProperty` getter that
// Node's CommonJS export detection cannot see, so an ESM named import of
// it fails to link.
const { autoUpdater } = createRequire(import.meta.url)(
  'electron-updater',
) as typeof import('electron-updater');

export type UpdateStatus =
  | 'disabled'
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'installing'
  | 'error';

export interface UpdateState {
  status: UpdateStatus;
  currentVersion: string;
  availableVersion: string | null;
  downloadedVersion: string | null;
  percent: number | null;
  checkedAt: string | null;
  /** The human error text, or the reason updates are off. */
  message: string | null;
  /** Turns still running while the install drains, or null when no drain
   *  is in progress. Pushed as the drain proceeds. */
  draining: number | null;
  /** Whether the automatic check runs, as `<shared>/updates.json` holds
   *  it. The General page's toggle draws from here. */
  auto: boolean;
}

/** The only reason updates are unavailable: a build that was never
 *  packaged has no installer to replace. */
const DISABLED_REASON = 'Updates run in an installed build.';

/** `checkForUpdates` answers null when the updater refuses the copy it is
 *  running from and raises no error of its own. An AppImage unpacked with
 *  `--appimage-extract` is that copy: the updater replaces the file named
 *  by `APPIMAGE`, and an extracted tree carries none. */
const NO_UPDATER_REASON = 'This copy cannot update itself. Run the file as it was downloaded.';

const CHECK_DELAY_MS = 15_000;
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

/** Where `tools/release/mock-update-server.mjs` serves a release tree, so
 *  the whole flow can be driven without cutting a public release. */
const MOCK_FEED_URL = 'http://127.0.0.1:7284';

function initial(currentVersion: string, packaged: boolean, auto: boolean): UpdateState {
  return {
    status: packaged ? 'idle' : 'disabled',
    currentVersion,
    availableVersion: null,
    downloadedVersion: null,
    percent: null,
    checkedAt: null,
    message: packaged ? null : DISABLED_REASON,
    draining: null,
    auto,
  };
}

/** A check keeps an offer the user has already seen: a routine poll that
 *  wiped a ready install would take the Restart button away mid-press. */
function onCheckStart(state: UpdateState, at: string): UpdateState {
  return {
    ...state,
    status: 'checking',
    checkedAt: at,
    message: null,
    percent: state.downloadedVersion ? 100 : null,
  };
}

/** A network blip must not hide a download that is already on disk. */
function onCheckFailure(state: UpdateState, message: string): UpdateState {
  return state.downloadedVersion
    ? { ...state, status: 'downloaded', message: null, percent: 100 }
    : { ...state, status: 'error', message };
}

function onUpdateAvailable(state: UpdateState, version: string): UpdateState {
  return version === state.downloadedVersion
    ? { ...state, status: 'downloaded', availableVersion: version, percent: 100, message: null }
    : { ...state, status: 'available', availableVersion: version, percent: null, message: null };
}

function onNoUpdate(state: UpdateState): UpdateState {
  return state.downloadedVersion
    ? { ...state, status: 'downloaded', percent: 100, message: null }
    : { ...state, status: 'up-to-date', message: null };
}

function onDownloadStart(state: UpdateState): UpdateState {
  return { ...state, status: 'downloading', percent: 0, message: null };
}

function onDownloadProgress(state: UpdateState, percent: number): UpdateState {
  return { ...state, status: 'downloading', percent };
}

function onDownloadComplete(state: UpdateState, version: string): UpdateState {
  return {
    ...state,
    status: 'downloaded',
    downloadedVersion: version,
    availableVersion: version,
    percent: 100,
    message: null,
  };
}

function onDownloadFailure(state: UpdateState, message: string): UpdateState {
  return state.availableVersion
    ? { ...state, status: 'available', percent: null, message }
    : { ...state, status: 'error', percent: null, message };
}

function onInstallStart(state: UpdateState, running: number): UpdateState {
  return { ...state, status: 'installing', draining: running };
}

function onDrainProgress(state: UpdateState, running: number): UpdateState {
  return { ...state, draining: running };
}

function onInstallFailure(state: UpdateState, message: string): UpdateState {
  return { ...state, status: 'downloaded', draining: null, message };
}

function reason(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export interface UpdateHost {
  /** The window every transition is pushed to. */
  window: BrowserWindow;
  /** Where machine-wide client preferences live, beside `appearance.json`. */
  sharedDir: string;
  /** The turns running now, which the install's first frame names. */
  running(): Promise<number>;
  /** The one shutdown path. `after` runs once the drain and the teardown
   *  are done, and hands the machine to the installer. */
  shutdown(options: { onDraining: (running: number) => void; after: () => void }): Promise<void>;
}

/** Wires the update state, its IPC and its poller. */
export async function startUpdates(host: UpdateHost): Promise<void> {
  const file = join(host.sharedDir, 'updates.json');
  const stored = await readFile(file, 'utf8')
    .then((text) => JSON.parse(text) as { auto?: boolean })
    .catch(() => ({}) as { auto?: boolean });

  let state = initial(app.getVersion(), app.isPackaged, stored.auto !== false);
  const push = (next: UpdateState): void => {
    state = next;
    if (!host.window.isDestroyed()) host.window.webContents.send('hs:update:changed', state);
  };

  // The three actions can never interleave: an action that arrives while
  // one is running is ignored, and the renderer derives the single
  // available action from the status, so it never sends another.
  let busy: 'check' | 'download' | 'install' | null = null;

  let first: NodeJS.Timeout | null = null;
  let every: NodeJS.Timeout | null = null;
  const stopPoll = (): void => {
    if (first) clearTimeout(first);
    if (every) clearInterval(every);
    first = null;
    every = null;
  };
  const startPoll = (): void => {
    stopPoll();
    if (state.status === 'disabled' || !state.auto) return;
    first = setTimeout(() => {
      void check();
      every = setInterval(() => void check(), CHECK_EVERY_MS);
    }, CHECK_DELAY_MS);
  };

  const check = async (): Promise<UpdateState> => {
    if (state.status === 'disabled' || busy) return state;
    busy = 'check';
    push(onCheckStart(state, new Date().toISOString()));
    try {
      if (!(await autoUpdater.checkForUpdates())) push(onCheckFailure(state, NO_UPDATER_REASON));
    } catch (e) {
      push(onCheckFailure(state, reason(e)));
    } finally {
      busy = null;
    }
    return state;
  };

  const download = async (): Promise<UpdateState> => {
    if (state.status !== 'available' || busy) return state;
    busy = 'download';
    push(onDownloadStart(state));
    try {
      await autoUpdater.downloadUpdate();
    } catch (e) {
      push(onDownloadFailure(state, reason(e)));
    } finally {
      busy = null;
    }
    return state;
  };

  const install = async (): Promise<UpdateState> => {
    if (state.status !== 'downloaded' || busy) return state;
    busy = 'install';
    push(onInstallStart(state, await host.running()));
    try {
      await host.shutdown({
        onDraining: (running) => push(onDrainProgress(state, running)),
        // The installer replaces the tree this process runs from, so it
        // starts only once every part of the process is down.
        after: () => autoUpdater.quitAndInstall(true, true),
      });
    } catch (e) {
      busy = null;
      push(onInstallFailure(state, reason(e)));
    }
    return state;
  };

  const setAuto = async (on: boolean): Promise<UpdateState> => {
    push({ ...state, auto: on });
    await writeFile(file, `${JSON.stringify({ auto: on }, null, 2)}\n`);
    startPoll();
    return state;
  };

  ipcMain.handle('hs:update:state', () => state);
  ipcMain.handle('hs:update:check', () => check());
  ipcMain.handle('hs:update:download', () => download());
  ipcMain.handle('hs:update:install', () => install());
  ipcMain.handle('hs:update:auto', (_event, on: boolean) => setAuto(Boolean(on)));

  if (state.status === 'disabled') return;

  autoUpdater.logger = {
    info: (message?: unknown) => console.log(`update: ${String(message)}`),
    warn: (message?: unknown) => console.log(`update: ${String(message)}`),
    error: (message?: unknown) => console.log(`update: ${String(message)}`),
  };
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  if (process.env.HEARTHSCALE_MOCK_UPDATES === '1') {
    autoUpdater.setFeedURL({ provider: 'generic', url: MOCK_FEED_URL });
  }

  // Emitting `error` with no listener would end the process; the failures
  // themselves are reduced where the action was started, which is the only
  // place that knows which state to fall back to.
  autoUpdater.on('error', () => {});
  autoUpdater.on('update-available', (info) => push(onUpdateAvailable(state, info.version)));
  autoUpdater.on('update-not-available', () => push(onNoUpdate(state)));
  autoUpdater.on('update-downloaded', (event) => push(onDownloadComplete(state, event.version)));
  // A progress bar must not be a message storm: the renderer hears each
  // tenth of the download and the end of it, and nothing between.
  let tenth = -1;
  autoUpdater.on('download-progress', (info) => {
    const step = Math.floor(info.percent / 10);
    if (step === tenth && info.percent < 100) return;
    tenth = step;
    push(onDownloadProgress(state, Math.round(info.percent)));
  });

  startPoll();
}
