/**
 * The built desktop client, launched and driven for one test: the
 * Electron binary the desktop package resolves, running `out/main` from
 * `apps/desktop` with the unpackaged resources tree, on a temporary home
 * of its own. `LOCALAPPDATA` names a temporary folder, so the client's
 * own files (appearance, themes, the onboarding flag, the Server startup
 * preference) land there, and `--user-data-dir` moves Electron's profile
 * (local storage, partitions, the single-instance lock) beside it. The
 * platform data root is the one the test names. Nothing reads or writes
 * the person's own client state.
 *
 * The client supervises the inference Server on its loopback port and
 * starts the Server program from the resources tree when that port is
 * silent. While a client runs, the port is held by a listener that drops
 * every connection, so supervision sees another program there and never
 * starts a Server.
 */
import { spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron, type ElectronApplication, type Locator, type Page } from 'playwright-core';
import { assertBuilt, desktopDir, desktopMain, repo, requireFrom } from './repo.ts';
import { CLOSED_URL } from './daemon.ts';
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

/** The inference engine's loopback port, which the client probes. */
export const ENGINE_PORT = 7283;

/** The Electron executable the desktop package installs. */
export const electronExe = requireFrom('apps/desktop')('electron') as unknown as string;

let held: { server: Server | null; users: number } | null = null;

/** Holds the engine's port with a listener that drops every connection.
 *  A port another program already holds is left to it: supervision then
 *  attaches to it or reports the conflict, and starts nothing either way. */
async function holdEnginePort(): Promise<void> {
  if (held) {
    held.users += 1;
    return;
  }
  const server = createServer((socket) => socket.destroy());
  const bound = await new Promise<boolean>((done) => {
    server.once('error', () => done(false));
    server.listen(ENGINE_PORT, '127.0.0.1', () => done(true));
  });
  held = { server: bound ? server : null, users: 1 };
}

async function releaseEnginePort(): Promise<void> {
  if (!held) return;
  held.users -= 1;
  if (held.users > 0) return;
  const server = held.server;
  held = null;
  if (server) await new Promise<void>((done) => server.close(() => done()));
}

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
  env?: Record<string, string>;
}

export interface Desktop {
  app: ElectronApplication;
  /** The launched process: on Windows the shell that runs Electron. */
  process: ChildProcess;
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
  /** Kills the process tree at once. */
  kill(): void;
  /** Quits, then removes the temporary home unless `keepHome`. */
  close(options?: { keepHome?: boolean }): Promise<void>;
}

async function removeTree(path: string): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      await rm(path, { recursive: true, force: true });
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 300));
    }
  }
}

const samePath = (a: string, b: string) => resolve(a).toLowerCase() === resolve(b).toLowerCase();

/** The environment the client runs in: this process's, without anything
 *  that would turn Electron into Node, load a dev server, or switch on a
 *  verification hook, and with the temporary home and the test's daemon. */
function clientEnv(localAppData: string, dataRoot: string, extra: Record<string, string> = {}) {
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
    'HEARTHSCALE_DOCS_ORIGIN',
    'HEARTHSCALE_SHARED_DIR',
    'HEARTHSCALE_BUNDLED_THEMES_DIR',
    'HEARTHSCALE_BUNDLED_FONTS_DIR',
  ]) {
    delete env[key];
  }
  return {
    ...env,
    LOCALAPPDATA: localAppData,
    HEARTHSCALE_MARKET_URL: `${CLOSED_URL}/api/market`,
    HEARTHSCALE_API: CLOSED_URL,
    ...extra,
    HEARTHSCALE_DATA_ROOT: dataRoot,
  };
}

function killTree(pid: number | undefined): void {
  if (pid === undefined) return;
  spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
}

export async function launchDesktop(options: LaunchOptions): Promise<Desktop> {
  assertBuilt(desktopMain, 'pnpm --filter @hearthscale/desktop build');
  if (!existsSync(electronExe)) throw new Error(`the Electron binary is missing: ${electronExe}`);
  const home = options.home ?? (await mkdtemp(join(tmpdir(), 'hs-desk-')));
  const localAppData = join(home, 'local');
  const profileDir = join(home, 'profile');
  const sharedDir = join(localAppData, 'Hearthscale', 'shared');
  await mkdir(sharedDir, { recursive: true });
  await mkdir(profileDir, { recursive: true });
  if (options.seen !== false && !options.home) {
    await writeFile(join(sharedDir, 'onboarding.json'), JSON.stringify({ client: true }));
  }
  await holdEnginePort();

  const log: string[] = [];
  let app: ElectronApplication;
  try {
    app = await _electron.launch({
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
      ],
      env: clientEnv(localAppData, options.dataRoot, options.env),
      cwd: repo,
      timeout: 90_000,
    });
  } catch (e) {
    await releaseEnginePort();
    throw e;
  }
  const child = app.process();
  const collect = (chunk: Buffer) => {
    for (const line of chunk.toString('utf8').split(/\r?\n/)) if (line) log.push(line);
  };
  child.stdout?.on('data', collect);
  child.stderr?.on('data', collect);
  let exited = child.exitCode !== null;
  const exit = new Promise<void>((done) => {
    if (exited) done();
    app.once('close', () => {
      exited = true;
      done();
    });
  });

  const kill = () => killTree(child.pid);

  try {
    const userData = await app.evaluate(({ app: electronApp }) => electronApp.getPath('userData'));
    if (!samePath(userData, profileDir)) {
      kill();
      throw new Error(`the client's profile is ${userData}, not the temporary ${profileDir}`);
    }
    await app.evaluate(({ app: electronApp, webContents }) => {
      for (const contents of webContents.getAllWebContents()) {
        contents.setBackgroundThrottling(false);
      }
      electronApp.on('web-contents-created', (_event, contents) =>
        contents.setBackgroundThrottling(false),
      );
    });
  } catch (e) {
    kill();
    await releaseEnginePort();
    throw e;
  }
  const page = await app.firstWindow({ timeout: 90_000 });
  // A locator call on an element that just left waits this long, not the
  // default half minute; the polls around it say what was awaited.
  page.setDefaultTimeout(5_000);

  const waitForLog = async (pattern: RegExp, ms = 30_000) => {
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
      kill();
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
    process: child,
    exited: () => exited,
    page,
    home,
    localAppData,
    sharedDir,
    profileDir,
    log,
    waitForLog,
    quit,
    kill: () => {
      kill();
    },
    close,
  };
}

/** Removes a temporary home a test kept across launches. */
export async function removeHome(home: string): Promise<void> {
  await removeTree(home);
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

/** Opens the settings mode from the title bar and one page by its name. */
export async function openSettings(page: Page, pageName?: string): Promise<void> {
  const gear = page.locator('.hs-utility-button', { hasText: 'Settings' });
  const mode = page.locator('.hs-toolbar .hs-settings-home');
  if (!(await mode.isVisible())) await gear.click();
  await visible(page, mode, 'the settings mode');
  if (pageName) {
    await page
      .locator('.hs-nav-column .hs-navrow')
      .filter({ has: page.getByText(pageName, { exact: true }) })
      .click();
    await visible(
      page,
      page.locator('.hs-settings-crumb', { hasText: pageName }),
      `the ${pageName} page`,
    );
  }
}

/** Runs a script inside an app's realm guest and answers its value. */
export async function inRealm<T>(page: Page, app: string, script: string): Promise<T> {
  return page.evaluate(
    async ([id, code]) => {
      const guest = document.querySelector(`webview[partition="persist:app-${id}"]`) as
        (HTMLElement & { executeJavaScript(code: string): Promise<unknown> }) | null;
      if (!guest) throw new Error(`no realm guest for ${id}`);
      return guest.executeJavaScript(code);
    },
    [app, script] as const,
  ) as Promise<T>;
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
