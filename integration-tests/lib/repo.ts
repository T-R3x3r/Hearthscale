/**
 * Where the programs under test live in this checkout. The tests run the
 * built daemon bundle and the built desktop client, so a missing build is
 * refused up front instead of failing somewhere deep inside a test.
 */
import { spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The daemon and CLI bundle, `pnpm --filter hearthp build`. */
const hearthpBundle = join(repo, 'apps', 'hearthp', 'dist', 'hearthp.mjs');

/** How a test starts the daemon or a CLI command: the program that
 *  `HEARTHSCALE_HEARTHP` names, such as the Rust build of `apps/platform`,
 *  or else the bundle on this Node. A missing build is refused. */
export function hearthpLaunch(args: string[]): { command: string; args: string[] } {
  const named = process.env.HEARTHSCALE_HEARTHP;
  if (named) {
    const program = resolve(named);
    assertBuilt(program, 'cargo build --release in apps/platform');
    return { command: program, args };
  }
  assertBuilt(hearthpBundle, 'pnpm --filter hearthp build');
  return { command: process.execPath, args: ['--no-warnings', hearthpBundle, ...args] };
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
  spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
    stdio: 'ignore',
    windowsHide: true,
  });
  await exited;
}
