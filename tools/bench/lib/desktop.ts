/**
 * The built desktop client, attached to a trial's daemon so that the page
 * commands of the trial's apps have a window to run in: the Electron
 * binary the desktop package resolves, running `out/main` from
 * `apps/desktop`, on a client home of the run's own. `LOCALAPPDATA`, and
 * `XDG_DATA_HOME` on Linux, name that home, and `--user-data-dir` puts
 * Electron's profile beside it, so the client's files and its web pages'
 * cookies stay out of the person's own client and last from one trial of
 * the run to the next. The client attaches to the daemon of the data root
 * it is given and to the person's Server on its loopback port.
 * Copied from `integration-tests/lib/desktop.ts`, which the bench does not
 * import.
 */
import type { ChildProcess } from 'node:child_process';
import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { _electron, type ElectronApplication, type Page } from 'playwright-core';
import { endTree, repo, requireFrom } from './repo.ts';

/** The Electron executable the desktop package installs. */
const electronExe = requireFrom('apps/desktop')('electron') as unknown as string;
const desktopDir = join(repo, 'apps', 'desktop');
const desktopMain = join(desktopDir, 'out', 'main', 'index.js');

/** A loopback port nothing listens on: the catalogue and the account
 *  service the client would otherwise reach on the network. */
const CLOSED_URL = 'http://127.0.0.1:9';

export interface Desktop {
  /** Opens a conversation in the window, which then runs its page
   *  commands, and waits until the window shows `words` of its messages. */
  open(session: string, words: string): Promise<void>;
  /** Quits the way the tray's Quit does; ends the process tree when it
   *  outlasts the bound. */
  close(): Promise<void>;
}

/** The environment the client runs in: this process's, without anything
 *  that would turn Electron into Node, load a dev server, or switch on a
 *  verification hook, and with the client home and the trial's daemon. */
function clientEnv(home: string, dataRoot: string): Record<string, string> {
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
  const local = join(home, 'local');
  return {
    ...env,
    LOCALAPPDATA: local,
    XDG_DATA_HOME: local,
    HEARTHSCALE_MARKET_URL: `${CLOSED_URL}/api/market`,
    HEARTHSCALE_API: CLOSED_URL,
    HEARTHSCALE_DATA_ROOT: dataRoot,
  };
}

/** Starts the client on `home`, attached to the daemon of `dataRoot`. */
export async function launchDesktop(home: string, dataRoot: string): Promise<Desktop> {
  if (!existsSync(desktopMain)) {
    throw new Error(`${desktopMain} is missing; build it with \`pnpm build\` first`);
  }
  if (!existsSync(electronExe)) throw new Error(`the Electron binary is missing: ${electronExe}`);
  const profileDir = join(home, 'profile');
  const sharedDir = join(
    home,
    'local',
    process.platform === 'linux' ? 'hearthscale' : 'Hearthscale',
    'shared',
  );
  await mkdir(sharedDir, { recursive: true });
  await mkdir(profileDir, { recursive: true });
  await writeFile(join(sharedDir, 'onboarding.json'), JSON.stringify({ client: true }));

  // The client's output is read from its spawn on, so a start that fails
  // can still be ended with every process it started.
  const spawned: { child?: ChildProcess } = {};
  const onSpawn = (message: unknown) => {
    const child = (message as { process: ChildProcess }).process;
    child.once('spawn', () => {
      if (child.spawnargs.some((arg) => arg.includes(profileDir))) spawned.child = child;
    });
  };
  let app: ElectronApplication | undefined;
  let page: Page;
  subscribe('child_process', onSpawn);
  try {
    app = await _electron.launch({
      executablePath: electronExe,
      args: [
        desktopDir,
        `--user-data-dir=${profileDir}`,
        // A window another one covers keeps painting and running its
        // timers, so its pages run as they would in front.
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
        '--disable-background-timer-throttling',
        '--disable-features=CalculateNativeWinOcclusion',
        ...(process.platform === 'linux' && process.env.DISPLAY ? ['--ozone-platform=x11'] : []),
      ],
      env: clientEnv(home, dataRoot),
      cwd: repo,
      timeout: 90_000,
    });
    page = await app.firstWindow({ timeout: 90_000 });
  } catch (e) {
    const child = app?.process() ?? spawned.child;
    if (child) await endTree(child);
    throw e;
  } finally {
    unsubscribe('child_process', onSpawn);
  }
  const launched = app;
  const child = launched.process();

  // A window whose page has not mounted yet drops the message, so it goes
  // again until the conversation shows.
  const open = async (session: string, words: string) => {
    const mark = words.trim().slice(0, 40);
    const end = Date.now() + 60_000;
    for (;;) {
      await launched.evaluate(({ BrowserWindow }, id) => {
        const shell = BrowserWindow.getAllWindows().find((w) =>
          w.webContents.getURL().includes('/renderer/index.html'),
        );
        shell?.webContents.send('hs:open-session', id);
      }, session);
      await new Promise((r) => setTimeout(r, 1000));
      const shown = await page
        .evaluate((m) => document.body.innerText.includes(m), mark)
        .catch(() => false);
      if (shown) return;
      if (Date.now() > end) throw new Error(`the client did not show conversation ${session}`);
    }
  };

  const close = async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exited = new Promise<void>((done) => child.once('exit', () => done()));
    const closing = launched.close().catch(() => {});
    const timer = setTimeout(() => void endTree(child), 60_000);
    await exited;
    clearTimeout(timer);
    await closing;
  };

  return { open, close };
}
