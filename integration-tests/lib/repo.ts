/**
 * Where the programs under test live in this checkout. The tests run the
 * platform's release build and the built desktop client, so a missing build
 * is refused up front instead of failing somewhere deep inside a test.
 */
import { spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The platform daemon and the `hearthscale` command, the release build
 *  of `apps/platform`. A missing build is refused. */
export function platformProgram(): string {
  const program = join(
    repo,
    'apps',
    'platform',
    'target',
    'release',
    process.platform === 'win32' ? 'hearthp.exe' : 'hearthp',
  );
  assertBuilt(program, 'cargo build --release in apps/platform');
  return program;
}

/** The desktop client's main process, `pnpm --filter @hearthscale/desktop build`. */
export const desktopMain = join(repo, 'apps', 'desktop', 'out', 'main', 'index.js');
export const desktopDir = join(repo, 'apps', 'desktop');

/** Resolves a package the way one of the repository's own packages does. */
export function requireFrom(pkg: string): NodeJS.Require {
  return createRequire(join(repo, pkg, 'package.json'));
}

/** Fails loudly when a program the tests need was never built. */
export function assertBuilt(path: string, command: string): void {
  if (!existsSync(path) || statSync(path).size === 0) {
    throw new Error(`${path} is missing; build it with \`${command}\` first`);
  }
}

/** Removes a temporary folder, trying again while a process that just
 *  ended still holds a file in it. */
export async function removeTree(path: string): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      await rm(path, { recursive: true, force: true });
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 300));
    }
  }
}

/** Ends a process and every process it started, and waits until it has
 *  exited. */
export async function endTree(child: ChildProcess): Promise<void> {
  if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise<void>((done) => child.once('exit', () => done()));
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
  } else {
    killDescendants(child.pid);
  }
  await exited;
}

/** Ends a process and its children, the children first. */
function killDescendants(pid: number): void {
  const children = spawnSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' }).stdout;
  for (const child of children.split('\n').filter(Boolean)) killDescendants(Number(child));
  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    return;
  }
}
