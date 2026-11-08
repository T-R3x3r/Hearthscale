/**
 * The client's update flow: one state object, the pure reducers over it,
 * and a thin effect layer over `electron-updater`'s `autoUpdater`. The
 * renderer never imports `electron-updater`; it sees `UpdateState` and the
 * `hs:update:*` channels.
 *
 * The check runs at start and every six hours, and the General toggle stops
 * it. A version it finds downloads on a press, or on its own once no turn runs and the machine has been idle for ten minutes while
 * the automatic check is on. A finished download installs at the person's
 * quit, silently and without starting the app again, or at once through
 * the restart sheet; one a past session left behind installs at the next
 * start, before the window opens. A Debian package installs only through the
 * restart sheet, because dpkg asks for the person's password. `autoDownload`
 * and `autoInstallOnAppQuit` stay off, so every download and install is one of
 * these.
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { app, powerMonitor, session, type BrowserWindow } from 'electron';
import type { UpdateInfo } from 'electron-updater';
import { build } from '../../package.json';
import { platform } from './platform/index.ts';
import { writeSettings } from './setting-file.ts';
import { answer } from './window-channels.ts';

// `electron-updater` is CommonJS, stays outside the main bundle, and
// publishes `autoUpdater` as a lazy `Object.defineProperty` getter that
// Node's CommonJS export detection cannot see, so an ESM named import of
// it fails to link.
const { autoUpdater, CancellationToken } = createRequire(import.meta.url)(
  'electron-updater',
) as typeof import('electron-updater');

/** The releases the client follows: Stable the latest release, Beta the
 *  newest release or pre-release. */
export type UpdateChannel = 'stable' | 'beta';

type UpdateStatus =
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
  /** The release notes the feed carries for the version on offer, as the
   *  updater reports them: the HTML of a GitHub release's body, or the
   *  text of `latest.yml`'s field on a generic feed; null for none. */
  notes: string | null;
  /** Turns still running while the install drains, or null when no drain
   *  is in progress or its count is not known yet. Pushed as it falls. */
  draining: number | null;
  /** Whether the automatic check runs, as `<shared>/updates.json` holds
   *  it. The General page's toggle draws from here. */
  auto: boolean;
  /** The releases followed, as `<shared>/updates.json` holds it. */
  channel: UpdateChannel;
}

/** The only reason updates are unavailable: a build that was never
 *  packaged has no installer to replace. */
const DISABLED_REASON = 'Updates run in an installed build.';

/** `checkForUpdates` answers null when the updater refuses the copy it is
 *  running from and raises no error of its own. An AppImage unpacked with
 *  `--appimage-extract` is that copy: the updater replaces the file named
 *  by `APPIMAGE`, and an extracted tree carries none. */
const NO_UPDATER_REASON = 'This copy cannot update itself. Run the file as it was downloaded.';
const CHECK_FAILED = 'Hearthscale could not check for updates.';
const DOWNLOAD_FAILED = 'The update could not be downloaded.';

/** Whether the system's package manager installs this copy, as the file the
 *  Debian package carries says. Its install asks for a password, so it never
 *  starts unasked at a quit or a start. */
const INSTALL_ASKS = existsSync(join(process.resourcesPath, 'package-type'));

const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

/** How long the machine has been idle, in seconds, before a found version
 *  downloads on its own. */
const IDLE_S = 600;

/** How often the idle download looks at the machine. */
const IDLE_POLL_MS = 60_000;

/** How long the start waits for the check and for the cache's answer
 *  before it opens the window as usual. */
const START_CHECK_MS = 10_000;

/** Where `tools/release/mock-update-server.mjs` serves a release tree, so
 *  the whole flow can be driven without cutting a public release. */
const MOCK_FEED_URL = 'http://127.0.0.1:7284';

/** The update file of this build. On Windows the feed's `latest.yml` names the
 *  x64 package, so the Arm build reads one of its own. */
const FEED_FILE =
  process.platform === 'win32' && process.arch === 'arm64' ? { channel: 'latest-arm64' } : {};

function initial(
  currentVersion: string,
  packaged: boolean,
  auto: boolean,
  channel: UpdateChannel,
): UpdateState {
  return {
    status: packaged ? 'idle' : 'disabled',
    currentVersion,
    availableVersion: null,
    downloadedVersion: null,
    percent: null,
    checkedAt: null,
    message: packaged ? null : DISABLED_REASON,
    notes: null,
    draining: null,
    auto,
    channel,
  };
}

/**
 * Points the updater at a channel's releases, before each check. The feed
 * publishes a version with a pre-release part as a pre-release. Stable reads
 * the feed's latest release. Beta reads the release or pre-release the feed
 * published last, whatever its pre-release part is named, from the feed's
 * list of releases, newest first; the updater offers it only when it is
 * newer than the version running, so leaving Beta keeps the version
 * installed until a newer stable one.
 */
async function aim(channel: UpdateChannel): Promise<void> {
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;
  if (process.env.HEARTHSCALE_MOCK_UPDATES === '1') {
    autoUpdater.setFeedURL({ provider: 'generic', url: MOCK_FEED_URL, ...FEED_FILE });
    return;
  }
  const { owner, repo } = build.publish;
  if (channel === 'stable') {
    autoUpdater.setFeedURL({ provider: 'github', owner, repo, ...FEED_FILE });
    return;
  }
  const releases = `https://github.com/${owner}/${repo}/releases`;
  // A session of its own: the default session's request filter holds the
  // views' network, and refuses this request.
  const listed = await session.fromPartition('update-feed').fetch(`${releases}.atom`);
  if (!listed.ok) throw new Error(`The list of releases answered ${listed.status}.`);
  const tag = /href="[^"]*\/releases\/tag\/([^"/]+)"/.exec(await listed.text())?.[1];
  if (!tag) throw new Error('The list of releases holds no release.');
  // GitHub serves a release's files from storage that answers one range of
  // bytes per request.
  autoUpdater.setFeedURL({
    provider: 'generic',
    url: `${releases}/download/${tag}`,
    useMultipleRangeRequest: false,
    ...FEED_FILE,
  });
}

/** A check keeps a ready install on offer: a routine poll that hid it
 *  would take the Restart button away mid-press. */
function onCheckStart(state: UpdateState, at: string): UpdateState {
  return state.downloadedVersion
    ? { ...state, checkedAt: at, message: null }
    : { ...state, status: 'checking', checkedAt: at, message: null, percent: null };
}

/** A network blip must not hide a download that is already on disk. */
function onCheckFailure(state: UpdateState, message: string): UpdateState {
  return state.downloadedVersion
    ? { ...state, status: 'downloaded', message: null, percent: 100 }
    : { ...state, status: 'error', message };
}

function onUpdateAvailable(state: UpdateState, version: string, notes: string | null): UpdateState {
  return version === state.downloadedVersion
    ? {
        ...state,
        status: 'downloaded',
        availableVersion: version,
        percent: 100,
        message: null,
        notes,
      }
    : {
        ...state,
        status: 'available',
        availableVersion: version,
        percent: null,
        message: null,
        notes,
      };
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

function onDownloadComplete(
  state: UpdateState,
  version: string,
  notes: string | null,
): UpdateState {
  return {
    ...state,
    status: 'downloaded',
    downloadedVersion: version,
    availableVersion: version,
    percent: 100,
    message: null,
    notes,
  };
}

function onDownloadFailure(state: UpdateState, message: string): UpdateState {
  return { ...state, status: 'available', percent: null, message };
}

function onInstallStart(state: UpdateState, running: number | null): UpdateState {
  return { ...state, status: 'installing', draining: running };
}

function onDrainProgress(state: UpdateState, running: number): UpdateState {
  return { ...state, draining: running };
}

function reason(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** The notes a version carries. The list form answers `fullChangelog`,
 *  which stays off, so a string is the only form the feed sends. */
function notesOf(info: UpdateInfo): string | null {
  return typeof info.releaseNotes === 'string' && info.releaseNotes ? info.releaseNotes : null;
}

/** The package a finished download left in the updater's cache, as the
 *  `update-info.json` beside it records it: its file name, which carries
 *  its version, and its sha512; null when no package is there. The cache
 *  folder is the updater's to resolve, through a method its typings keep
 *  private. */
async function pending(): Promise<{ fileName: string; sha512: string } | null> {
  const helper = await (
    autoUpdater as unknown as {
      getOrCreateDownloadHelper(): Promise<{ cacheDirForPendingUpdate: string }>;
    }
  )
    .getOrCreateDownloadHelper()
    .catch(() => null);
  if (!helper) return null;
  const folder = helper.cacheDirForPendingUpdate;
  const info = (await readFile(join(folder, 'update-info.json'), 'utf8')
    .then((text) => JSON.parse(text) as unknown)
    .catch(() => null)) as { fileName?: unknown; sha512?: unknown } | null;
  if (typeof info?.fileName !== 'string' || typeof info.sha512 !== 'string') return null;
  if (!existsSync(join(folder, info.fileName))) return null;
  return { fileName: info.fileName, sha512: info.sha512 };
}

/** Hands the machine to the installer of the finished download, silent,
 *  starting the app again after it when `runAfter` says so. Answers
 *  whether the installer took over, in which case the updater ends this
 *  process; a refusal is reported as an `error` while the call runs. */
function handOver(runAfter: boolean): boolean {
  // apt installs what a new version newly depends on in its one command, so a
  // person answers one password prompt. The updater's default, dpkg, runs a
  // second command with a prompt of its own when the first fails or is refused.
  if (INSTALL_ASKS) process.env.ELECTRON_BUILDER_LINUX_PACKAGE_MANAGER = 'apt';
  let refused = false;
  const onError = () => {
    refused = true;
  };
  autoUpdater.once('error', onError);
  autoUpdater.quitAndInstall(true, runAfter);
  autoUpdater.removeListener('error', onError);
  return !refused;
}

/** Whether a version's package is the download the cache holds. */
async function cached(info: UpdateInfo): Promise<boolean> {
  const left = await pending();
  return left !== null && info.files.some((file) => file.sha512 === left.sha512);
}

export interface UpdateHost {
  /** The window every transition is pushed to. */
  window: BrowserWindow;
  /** The turns running now, or null when no attachment answers. */
  running(): Promise<number | null>;
  /** The one shutdown path. `onDraining` hears the count of turns still
   *  running as it falls; `after` runs once the drain and the teardown are
   *  done, and ends the process: through the installer, or on its own. */
  shutdown(options: { onDraining: (running: number) => void; after: () => void }): Promise<void>;
}

export class Updates {
  private state: UpdateState;
  private host: UpdateHost | null = null;
  /** The three actions never interleave: an install waits for a check in
   *  flight, any other action that arrives while one runs is ignored, and
   *  the renderer derives the single available action from the status, so
   *  it never sends another. */
  private busy: 'check' | 'download' | 'install' | null = null;
  private checking: Promise<UpdateState> | null = null;
  private every: NodeJS.Timeout | null = null;
  private idle: NodeJS.Timeout | null = null;

  private constructor(
    private readonly file: string,
    auto: boolean,
    channel: UpdateChannel,
  ) {
    this.state = initial(app.getVersion(), app.isPackaged, auto, channel);
  }

  /** Reads the stored preference and sets the updater up. */
  static async load(sharedDir: string): Promise<Updates> {
    const file = join(sharedDir, 'updates.json');
    const stored = await readFile(file, 'utf8')
      .then((text) => JSON.parse(text) as { auto?: boolean; channel?: UpdateChannel })
      .catch(() => ({}) as { auto?: boolean; channel?: UpdateChannel });
    const updates = new Updates(
      file,
      stored.auto !== false,
      stored.channel === 'beta' ? 'beta' : 'stable',
    );
    if (updates.state.status === 'disabled') return updates;
    autoUpdater.logger = {
      info: (message?: unknown) => console.log(`update: ${String(message)}`),
      warn: (message?: unknown) => console.log(`update: ${String(message)}`),
      error: (message?: unknown) => console.log(`update: ${String(message)}`),
    };
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    // Emitting `error` with no listener would end the process; the failures
    // themselves are reduced where the action was started, which is the
    // only place that knows which state to fall back to.
    autoUpdater.on('error', () => {});
    return updates;
  }

  /**
   * A download a past session left behind: a logoff, a crash or a power
   * cut ended it before the quit that installs. The check runs at once;
   * when it finds the very package the cache holds, the download answers
   * from the cache and the installer runs, starting the app again once it
   * is done. Answers whether the install started, in which case nothing
   * else may start. Offline, or with a newer version on the feed, the
   * start goes on and the usual flow takes over. The package of the
   * version running now is the one that installed it, and asks for no
   * check.
   */
  async installLeftBehind(): Promise<boolean> {
    if (this.state.status === 'disabled' || INSTALL_ASKS) return false;
    const left = await pending();
    if (!left || left.fileName.split('-').includes(app.getVersion())) return false;
    const found = await Promise.race([
      aim(this.state.channel)
        .then(() => autoUpdater.checkForUpdates())
        .catch(() => null),
      sleep(START_CHECK_MS).then(() => null),
    ]);
    if (!found?.isUpdateAvailable || !(await cached(found.updateInfo))) return false;
    const token = new CancellationToken();
    const deadline = setTimeout(() => token.cancel(), START_CHECK_MS);
    const answered = await autoUpdater.downloadUpdate(token).then(
      () => true,
      () => false,
    );
    clearTimeout(deadline);
    if (!answered) return false;
    console.log(`update: installing ${found.updateInfo.version}, left by an earlier session`);
    return handOver(true);
  }

  /** Wires the IPC, the updater's events and the polls to the window. */
  attach(host: UpdateHost): void {
    this.host = host;
    answer('hs:update:state', () => this.state);
    answer('hs:update:check', () => this.check());
    answer('hs:update:download', () => this.download());
    answer('hs:update:install', () => this.install());
    answer('hs:update:auto', (_event, on: boolean) => this.setAuto(Boolean(on)));
    answer('hs:update:channel', (_event, channel: unknown) =>
      this.setChannel(channel === 'beta' ? 'beta' : 'stable'),
    );
    if (this.state.status === 'disabled') return;

    autoUpdater.on('update-available', (info) =>
      this.push(onUpdateAvailable(this.state, info.version, notesOf(info))),
    );
    autoUpdater.on('update-not-available', () => this.push(onNoUpdate(this.state)));
    autoUpdater.on('update-downloaded', (event) =>
      this.push(onDownloadComplete(this.state, event.version, notesOf(event))),
    );
    // A progress bar must not be a message storm: the renderer hears each
    // tenth of the download and the end of it, and nothing between.
    let tenth = -1;
    autoUpdater.on('download-progress', (info) => {
      const step = Math.floor(info.percent / 10);
      if (step === tenth && info.percent < 100) return;
      tenth = step;
      this.push(onDownloadProgress(this.state, Math.round(info.percent)));
    });

    this.startPoll();
    this.idle = setInterval(() => void this.downloadWhenIdle(), IDLE_POLL_MS);
  }

  /** The quit's first step: nothing checks or downloads on its own again. */
  stop(): void {
    this.stopPoll();
    if (this.idle) clearInterval(this.idle);
    this.idle = null;
  }

  /** The quit's last step: a finished download installs silently, and the
   *  app does not start again. Answers whether the installer took over,
   *  in which case the updater ends the process. */
  installAtQuit(): boolean {
    return !INSTALL_ASKS && this.state.downloadedVersion !== null && handOver(false);
  }

  private push(next: UpdateState): void {
    this.state = next;
    const window = this.host?.window;
    if (window && !window.isDestroyed()) window.webContents.send('hs:update:changed', next);
  }

  private stopPoll(): void {
    if (this.every) clearInterval(this.every);
    this.every = null;
  }

  private startPoll(): void {
    this.stopPoll();
    if (this.state.status === 'disabled' || !this.state.auto) return;
    void this.check();
    this.every = setInterval(() => void this.check(), CHECK_EVERY_MS);
  }

  /** Checks the feed; a version whose package the cache already holds is
   *  taken from the cache at once, with nothing to download. */
  private check(): Promise<UpdateState> {
    if (this.state.status === 'disabled' || this.busy) return Promise.resolve(this.state);
    this.busy = 'check';
    this.checking = this.runCheck().finally(() => {
      this.checking = null;
    });
    return this.checking;
  }

  private async runCheck(): Promise<UpdateState> {
    this.push(onCheckStart(this.state, new Date().toISOString()));
    let found: UpdateInfo | null = null;
    try {
      await aim(this.state.channel);
      const result = await autoUpdater.checkForUpdates();
      if (!result) this.push(onCheckFailure(this.state, NO_UPDATER_REASON));
      else if (result.isUpdateAvailable) found = result.updateInfo;
    } catch (e) {
      console.log(`update: the check failed: ${reason(e)}`);
      this.push(onCheckFailure(this.state, CHECK_FAILED));
    } finally {
      this.busy = null;
    }
    if (found && this.state.status === 'available' && (await cached(found))) {
      return this.download();
    }
    return this.state;
  }

  private async download(): Promise<UpdateState> {
    if (this.state.status !== 'available' || this.busy) return this.state;
    this.busy = 'download';
    this.push(onDownloadStart(this.state));
    try {
      await autoUpdater.downloadUpdate();
    } catch (e) {
      console.log(`update: the download failed: ${reason(e)}`);
      this.push(onDownloadFailure(this.state, DOWNLOAD_FAILED));
    } finally {
      this.busy = null;
    }
    return this.state;
  }

  /** The background download: a found version downloads once no turn
   *  runs and the machine has been idle long enough. */
  private async downloadWhenIdle(): Promise<void> {
    if (this.state.status !== 'available' || !this.state.auto || this.busy) return;
    if (powerMonitor.getSystemIdleTime() < IDLE_S) return;
    if ((await this.host?.running()) !== 0) return;
    await this.download();
  }

  /** Installs the ready download once a check in flight has ended. */
  private async install(): Promise<UpdateState> {
    await this.checking;
    const host = this.host;
    if (!host || this.state.status !== 'downloaded' || this.busy) return this.state;
    this.busy = 'install';
    this.push(onInstallStart(this.state, await host.running()));
    await host.shutdown({
      onDraining: (running) => this.push(onDrainProgress(this.state, running)),
      // The installer replaces the tree this process runs from, so it
      // starts only once every part of the process is down. A Debian package
      // has finished installing when the hand-over returns, and a person who
      // refuses the install gets the app back.
      after: () => {
        if (handOver(!INSTALL_ASKS) && !INSTALL_ASKS) return;
        platform.startAgain();
        app.exit(0);
      },
    });
    return this.state;
  }

  private async setAuto(on: boolean): Promise<UpdateState> {
    this.push({ ...this.state, auto: on });
    await this.save();
    this.startPoll();
    return this.state;
  }

  /** Follows another channel, and checks it at once in a build that
   *  updates. */
  private async setChannel(channel: UpdateChannel): Promise<UpdateState> {
    this.push({ ...this.state, channel });
    await this.save();
    if (this.state.status === 'disabled') return this.state;
    return this.check();
  }

  private save(): Promise<void> {
    const { auto, channel } = this.state;
    return writeSettings(this.file, { auto, channel });
  }
}
