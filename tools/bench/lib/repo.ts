/**
 * Where the platform's build lives in this checkout, and the clean-up of
 * the processes and folders a trial leaves.
 */
import { spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const bench = join(repo, 'tools', 'bench');

/** The platform daemon, the release build of `apps/platform`. A missing
 *  build is refused. */
export function platformProgram(): string {
  const program = join(
    repo,
    'apps',
    'platform',
    'target',
    'release',
    process.platform === 'win32' ? 'hearthp.exe' : 'hearthp',
  );
  if (!existsSync(program) || statSync(program).size === 0) {
    throw new Error(
      `${program} is missing; build it with \`cargo build --release\` in apps/platform first`,
    );
  }
  return program;
}

/** Resolves a package the way one of the repository's own packages does. */
export function requireFrom(pkg: string): NodeJS.Require {
  return createRequire(join(repo, pkg, 'package.json'));
}

function git(folder: string, args: string[]): string {
  const answer = spawnSync('git', args, { cwd: folder, encoding: 'utf8' });
  if (answer.status !== 0)
    throw new Error(`git ${args.join(' ')} failed in ${folder}: ${answer.stderr}`);
  return answer.stdout;
}

/** The commit a folder's checkout is at. */
export function commitOf(folder: string): string {
  return git(folder, ['rev-parse', 'HEAD']).trim();
}

/** The paths of a folder's checkout that differ from its commit, as
 *  `git status --porcelain` lists them; none for a clean tree. */
export function changesOf(folder: string): string[] {
  return git(folder, ['status', '--porcelain'])
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => l.trim());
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

function killDescendants(pid: number): void {
  const children = spawnSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' }).stdout;
  for (const child of children.split('\n').filter(Boolean)) killDescendants(Number(child));
  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    return;
  }
}
