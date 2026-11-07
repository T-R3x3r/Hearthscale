/**
 * The built desktop client, launched and driven for one test: the
 * Electron binary the desktop package resolves, running `out/main` from
 * `apps/desktop` with the unpackaged resources tree, on a temporary home
 * of its own. `LOCALAPPDATA`, and `XDG_DATA_HOME` on Linux, name a temporary
 * folder, so the client's own files (appearance, themes, the onboarding flag, the Server startup
 * preference) land there, and `--user-data-dir` moves Electron's profile
 * (local storage, partitions, the single-instance lock) beside it. The
 * platform data root is the one the test names. Nothing reads or writes
 * the person's own client state.
 *
 * The client supervises the inference Server on its loopback port and
 * starts the Server program from the resources tree when that port is
 * silent. While a client runs, the port is held by a listener that drops
 * every connection, so supervision sees another program there and never
 * starts a Server; a test that names a stand-in of the Server holds the
 * port with it instead, and supervision attaches to that and starts none
 * either.
 */
import type { ChildProcess } from 'node:child_process';
import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import type { RequestListener } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import {
  _electron,
  type ElectronApplication,
  type Frame,
  type Locator,
  type Page,
} from 'playwright-core';
import {
  assertBuilt,
  desktopDir,
  desktopMain,
  endTree,
  removeTree,
  repo,
  requireFrom,
} from './repo.ts';
import { CLOSED_URL, holdEnginePort, releaseEnginePort } from './daemon.ts';
import type { AuthorityEntry } from '../../packages/contract/src/index.ts';

/** The part of the shell window's bridge a test reads. */
export interface ShellBridge {
  platform: {
    daemon(): Promise<
      | { kind: 'starting' }
      | { kind: 'running'; url: string; instanceId: string; owned: boolean }
      | { kind: 'stopped'; reason: string }
    >;
  };
  themesDir: string;
  onboardingSeen(): Record<string, number | boolean>;
}

declare global {
  interface Window {
    hearthscale: ShellBridge;
  }
}

/** An authority entry without its sequence, time and author. */
export function actOf(entry: AuthorityEntry): Record<string, unknown> {
  const { seq: _seq, at: _at, by: _by, ...act } = entry;
  return act;
}

/** The Electron executable the desktop package installs. */
const electronExe = requireFrom('apps/desktop')('electron') as unknown as string;

export interface LaunchOptions {
  /** The platform data root: a running daemon's to attach to, or an
   *  empty folder for the client to start its own daemon in. */
  dataRoot: string;
  /** Marks the client's own first run as finished before the launch, so
   *  the walkthrough does not cover the window. True by default. */
  seen?: boolean;
  /** Reuse the temporary home of an earlier launch (its client files and
   *  Electron profile) instead of a fresh one. */
  home?: string;
  /** A stand-in of the inference Server on its port, answering each
   *  request the client and the daemon send there. Without one the port
   *  drops every connection, as another program's would. */
  engine?: RequestListener;
  /** A real Server answers on its port already, so the client attaches to it
   *  and nothing holds the port. */
  serverRunning?: boolean;
}

export interface Desktop {
  app: ElectronApplication;
  /** Whether the process has ended. */
  exited(): boolean;
  /** The shell window's page. */
  page: Page;
  /** The temporary home: `local` is LOCALAPPDATA, `profile` Electron's. */
  home: string;
  localAppData: string;
  /** `<LOCALAPPDATA>/Hearthscale/shared`, the client's own files. */
  sharedDir: string;
  profileDir: string;
  /** Every line the main process printed. */
  log: string[];
  /** Waits for a main-process line that matches. */
  waitForLog(pattern: RegExp, ms?: number): Promise<string>;
  /** Quits the way the tray's Quit does and waits for the process to end;
   *  kills the process tree when it outlasts the bound. */
  quit(ms?: number): Promise<{ clean: boolean }>;
  /** Quits, then removes the temporary home unless `keepHome`. */
  close(options?: { keepHome?: boolean }): Promise<void>;
}

const samePath = (a: string, b: string) => resolve(a).toLowerCase() === resolve(b).toLowerCase();

/** The environment the client runs in: this process's, without anything
 *  that would turn Electron into Node, load a dev server, or switch on a
 *  verification hook, and with the temporary home and the test's daemon. */
function clientEnv(localAppData: string, dataRoot: string) {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  for (const key of [
    'ELECTRON_RUN_AS_NODE',
    'ELECTRON_RENDERER_URL',
    'NODE_OPTIONS',
    'HEARTHSCALE_SHOT',
    'HEARTHSCALE_DRIVE',
    'HEARTHSCALE_MOCK_UPDATES',
  ]) {
    delete env[key];
  }
  return {
    ...env,
    LOCALAPPDATA: localAppData,
    XDG_DATA_HOME: localAppData,
    HEARTHSCALE_MARKET_URL: `${CLOSED_URL}/api/market`,
    HEARTHSCALE_API: CLOSED_URL,
    HEARTHSCALE_DATA_ROOT: dataRoot,
  };
}

export async function launchDesktop(options: LaunchOptions): Promise<Desktop> {
  assertBuilt(desktopMain, 'pnpm --filter @hearthscale/desktop build');
  if (!existsSync(electronExe)) throw new Error(`the Electron binary is missing: ${electronExe}`);
  if (!options.serverRunning) await holdEnginePort(options.engine);
  const home = options.home ?? (await mkdtemp(join(tmpdir(), 'hs-desk-')));
  const localAppData = join(home, 'local');
  const profileDir = join(home, 'profile');
  const sharedDir = join(
    localAppData,
    process.platform === 'linux' ? 'hearthscale' : 'Hearthscale',
    'shared',
  );
  await mkdir(sharedDir, { recursive: true });
  await mkdir(profileDir, { recursive: true });
  if (options.seen !== false && !options.home) {
    await writeFile(join(sharedDir, 'onboarding.json'), JSON.stringify({ client: true }));
  }

  const log: string[] = [];
  // Playwright reads the client's output from its spawn on, so the harness
  // starts its own reader at the same moment: a reader added once the
  // launch resolves misses every line the client printed meanwhile.
  const spawned: { child?: ChildProcess } = {};
  const onSpawn = (message: unknown) => {
    const child = (message as { process: ChildProcess }).process;
    child.once('spawn', () => {
      if (!child.spawnargs.some((arg) => arg.includes(profileDir))) return;
      spawned.child = child;
      for (const stream of [child.stdout, child.stderr]) {
        if (!stream) continue;
        createInterface({ input: stream, crlfDelay: Infinity }).on('line', (line) => {
          if (line) log.push(line);
        });
      }
    });
  };

  let launched: ElectronApplication | undefined;
  let page: Page;
  subscribe('child_process', onSpawn);
  try {
    launched = await _electron.launch({
      executablePath: electronExe,
      args: [
        desktopDir,
        `--user-data-dir=${profileDir}`,
        // A window another one covers keeps painting and running its
        // timers, so a test reads the same page on every desktop.
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
        '--disable-background-timer-throttling',
        '--disable-features=CalculateNativeWinOcclusion',
        // A client that starts itself again on Wayland would leave the driver.
        ...(process.platform === 'linux' && process.env.DISPLAY ? ['--ozone-platform=x11'] : []),
      ],
      env: clientEnv(localAppData, options.dataRoot),
      cwd: repo,
      timeout: 90_000,
    });
    if (launched.process() !== spawned.child) {
      throw new Error('the harness did not see the client start, so it cannot read its output');
    }
    const userData = await launched.evaluate(({ app: electronApp }) =>
      electronApp.getPath('userData'),
    );
    if (!samePath(userData, profileDir)) {
      throw new Error(`the client's profile is ${userData}, not the temporary ${profileDir}`);
    }
    await launched.evaluate(({ app: electronApp, webContents }) => {
      for (const contents of webContents.getAllWebContents()) {
        contents.setBackgroundThrottling(false);
      }
      electronApp.on('web-contents-created', (_event, contents) =>
        contents.setBackgroundThrottling(false),
      );
    });
    page = await launched.firstWindow({ timeout: 90_000 });
  } catch (e) {
    // A start that fails ends the client and every process it started,
    // its own daemon included, and frees the engine's port before it reports.
    const child = launched?.process() ?? spawned.child;
    if (child) await endTree(child);
    await releaseEnginePort();
    throw e;
  } finally {
    unsubscribe('child_process', onSpawn);
  }
  const app = launched;
  const child = app.process();
  let exited = child.exitCode !== null;
  const exit = new Promise<void>((done) => {
    if (exited) done();
    app.once('close', () => {
      exited = true;
      done();
    });
  });
  // A locator call on an element that just left waits this long, not the
  // default half minute; the polls around it say what was awaited.
  page.setDefaultTimeout(5_000);

  const waitForLog = async (pattern: RegExp, ms = 90_000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const line = log.find((l) => pattern.test(l));
      if (line) return line;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`no main-process line matched ${pattern} in ${ms} ms:\n${log.join('\n')}`);
  };

  let released = false;
  const release = async () => {
    if (released) return;
    released = true;
    await releaseEnginePort();
  };

  const quit = async (ms = 60_000) => {
    if (exited) {
      await release();
      return { clean: true };
    }
    // Playwright's close asks Electron's app to quit, which the client
    // takes through its one shutdown path, and ends its own connections.
    const closing = app.close().catch(() => {});
    let timer: NodeJS.Timeout | undefined;
    const clean = await Promise.race([
      exit.then(() => true),
      new Promise<boolean>((r) => {
        timer = setTimeout(() => r(false), ms);
      }),
    ]);
    clearTimeout(timer);
    if (!clean) {
      await endTree(child);
      await exit;
    }
    await closing;
    await release();
    return { clean };
  };

  const close = async (closeOptions: { keepHome?: boolean } = {}) => {
    await quit();
    if (!closeOptions.keepHome) await removeTree(home);
  };

  return {
    app,
    exited: () => exited,
    page,
    home,
    localAppData,
    sharedDir,
    profileDir,
    log,
    waitForLog,
    quit,
    close,
  };
}

/** Reads a JSON file of the client's own, or null when there is none. */
export async function readClientFile(desktop: Desktop, name: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(join(desktop.sharedDir, name), 'utf8')) as unknown;
  } catch {
    return null;
  }
}

/** Polls a condition in the page until it holds; fails with what the
 *  page showed last. */
export async function until<T>(
  page: Page,
  what: string,
  probe: () => Promise<T | null | undefined | false>,
  ms = 30_000,
): Promise<T> {
  const end = Date.now() + ms;
  let last: unknown = null;
  while (Date.now() < end) {
    try {
      const value = await probe();
      if (value) return value;
      last = value;
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  const body = await page
    .evaluate(() => document.body.innerText.slice(0, 3000))
    .catch(() => '(the page is gone)');
  throw new Error(
    `timed out after ${ms} ms waiting for ${what}; last: ${JSON.stringify(last)}\nthe window shows:\n${body}`,
  );
}

/** Waits until a locator is visible, naming it when it never is. */
export async function visible(page: Page, locator: Locator, what: string, ms = 30_000) {
  await until(page, what, async () => (await locator.isVisible()) || null, ms);
  return locator;
}

/** The composer's editor of the chat on screen. */
export const composer = (page: Page) => page.locator('.hs-composer-editor[contenteditable="true"]');

/** Types a message into the chat on screen and sends it with Enter. */
export async function sendMessage(page: Page, text: string): Promise<void> {
  const editor = await visible(page, composer(page), 'the composer');
  await editor.click();
  await editor.fill(text);
  await until(page, 'the composer to hold the typed words', async () => {
    const shown = await editor.innerText();
    return shown.trim() === text ? true : null;
  });
  await page.keyboard.press('Enter');
}

/** Presses a rung of the rail's ladder as a person does: the pointer comes
 *  onto the ladder, which unfolds, and the press comes once the ladder is
 *  open and the rung has stopped moving. */
export async function pressLadderRung(page: Page, rung: Locator): Promise<void> {
  await page.locator('.hs-ladder').hover();
  await until(page, 'the ladder to unfold and settle', async () =>
    rung.evaluate(
      (el) =>
        el.closest('.hs-ladder')?.getAttribute('data-open') === 'true' &&
        el.getAnimations().length === 0,
    ),
  );
  await rung.click();
}

/** Opens Settings from the rail's ladder, as a tab of the focused tile,
 *  and one page by its name. */
export async function openSettings(page: Page, pageName?: string): Promise<void> {
  const nav = page.locator('.hs-nav-column:has(input[aria-label="Search settings"])');
  if (!(await nav.isVisible())) {
    await pressLadderRung(page, page.locator('.hs-ladder-rung[aria-label="Settings"]'));
  }
  await visible(page, nav, 'the settings navigation');
  if (pageName) {
    await nav
      .locator('.hs-navrow')
      .filter({ has: page.getByText(pageName, { exact: true }) })
      .click();
    await visible(
      page,
      nav.locator('.hs-navrow[data-sel="true"]', { hasText: pageName }),
      `the ${pageName} page`,
    );
  }
}

/** Whether a process is alive. */
export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** The frame of an app's view in a page once it has loaded: the view's
 *  own document on its app's origin, `hs-view://<app>.view`, not its
 *  proxy. */
export function viewFrame(page: Page, app: string, ms = 30_000): Promise<Frame> {
  return until(
    page,
    `the view of ${app}`,
    async () => page.frames().find((f) => f.url().startsWith(`hs-view://${app}.view/`)),
    ms,
  );
}

/** A permission as `navigator.permissions.query` takes it. */
export interface Queried {
  name: string;
  sysex?: boolean;
}

/** What `navigator.permissions.query` answers in a frame for each
 *  permission, in order: its state, or the words of the failure for one
 *  the frame cannot query. A query opens no device and asks nothing. */
export function permissionStates(frame: Frame, queried: Queried[]): Promise<string[]> {
  return frame.evaluate(
    (list) =>
      Promise.all(
        list.map((descriptor) =>
          navigator.permissions.query(descriptor as unknown as PermissionDescriptor).then(
            (status) => status.state as string,
            (e: unknown) => `failed: ${e instanceof Error ? e.message : String(e)}`,
          ),
        ),
      ),
    queried,
  );
}

/** A device request of an app's view as Chromium hands it to the client
 *  when the view calls `requestDevice`: the default session's
 *  `select-hid-device` or `select-usb-device`, from the frame of the
 *  app's view in the shell's page or, with `window`, in the window of
 *  that name, offering these devices and no real one. Answers the device
 *  the client picked, or null. */
export function requestDevice(
  desktop: Desktop,
  request: {
    family: 'hid' | 'usb';
    app: string;
    devices: Record<string, unknown>[];
    window?: string;
  },
): Promise<string | null> {
  return desktop.app.evaluate(async ({ BrowserWindow, session }, asked) => {
    const windows = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed());
    let held: (typeof windows)[number] | undefined;
    for (const w of windows) {
      const matches =
        asked.window === undefined
          ? w.webContents.getURL().includes('/renderer/index.html')
          : (await w.webContents.executeJavaScript('window.name').catch(() => '')) === asked.window;
      if (matches) {
        held = w;
        break;
      }
    }
    if (!held) throw new Error(`no window ${asked.window ?? 'of the shell'} is open`);
    const origin = `hs-view://${asked.app}.view`;
    const frame = held.webContents.mainFrame.framesInSubtree.find((f) => f.origin === origin);
    if (!frame) throw new Error(`no view of ${asked.app} is loaded in that window`);
    return new Promise<string | null>((done) => {
      session.defaultSession.emit(
        `select-${asked.family}-device`,
        { preventDefault() {} },
        { deviceList: asked.devices, frame },
        (id?: string | null) => done(id ?? null),
      );
    });
  }, request);
}
