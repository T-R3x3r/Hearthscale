/**
 * The version-control read surface: what a repository the user attached
 * says about itself, and the patch behind the diff panel.
 *
 * `git` is the user's own program, spawned here rather than through the
 * bash tool's `executeShell`: that function answers with the tail of a
 * combined stdout-and-stderr buffer inside caps far under a patch, appends
 * its clipping sentence to the text, and spills a clipped capture into a
 * session's files. Each of those makes a patch unparseable, and a route
 * has no session to spill into.
 *
 * So stdout alone becomes the patch, under `VCS_PATCH_BYTES`, keeping the
 * head and dropping the tail at a file boundary so the parser always sees
 * a valid prefix; stderr is kept apart under its own cap and supplies the
 * error sentence; and nothing is written anywhere.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

/** The most patch text one read answers with. */
export const VCS_PATCH_BYTES = 4_000_000;
/** Enough of stderr for `git`'s own sentence about a refusal. */
const STDERR_BYTES = 8_000;
/** The wall one `git` run gets before its tree is killed. */
const DEADLINE_MS = 10_000;

/** What one repository answers about itself. */
export interface RepoHead {
  root: string;
  /** The checked-out branch, empty where HEAD is detached. */
  branch: string;
}

export interface DiffQuery {
  root: string;
  scope: 'working' | 'staged' | 'branch';
  /** The ref a `branch` scope compares the current branch against. */
  base?: string;
  /** Root-relative pathspecs the patch is narrowed to. */
  paths?: string[];
}

interface GitOutcome {
  stdout: string;
  stderr: string;
  code: number | null;
  /** stdout reached the cap and the tail was dropped. */
  truncated: boolean;
  timedOut: boolean;
}

function spawnGit(args: string[], cwd: string, signal: AbortSignal): Promise<GitOutcome> {
  if (!existsSync(cwd)) {
    return Promise.reject(new Error(`${cwd} is not a folder on this computer.`));
  }
  return new Promise((settle, fail) => {
    const child = spawn('git', args, {
      cwd,
      windowsHide: true,
      // A group of its own, so the whole tree dies with it.
      detached: process.platform !== 'win32',
    });

    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let outSize = 0;
    let errSize = 0;
    let truncated = false;
    let timedOut = false;

    const kill = () => {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/F', '/T', '/PID', String(child.pid)], { windowsHide: true });
      } else {
        try {
          process.kill(-child.pid!, 'SIGKILL');
        } catch {
          child.kill('SIGKILL');
        }
      }
    };

    child.stdout.on('data', (chunk: Buffer) => {
      if (truncated) return;
      out.push(chunk);
      outSize += chunk.length;
      if (outSize < VCS_PATCH_BYTES) return;
      // The head is the answer, so the rest of the run is worth nothing:
      // stop reading and end the tree.
      truncated = true;
      kill();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (errSize >= STDERR_BYTES) return;
      err.push(chunk);
      errSize += chunk.length;
    });

    const wall = setTimeout(() => {
      timedOut = true;
      kill();
    }, DEADLINE_MS);
    signal.addEventListener('abort', kill, { once: true });

    child.on('error', (e: NodeJS.ErrnoException) => {
      clearTimeout(wall);
      signal.removeEventListener('abort', kill);
      fail(
        e.code === 'ENOENT'
          ? new Error('git is not on this computer’s PATH. Install git to read a repository.')
          : e,
      );
    });
    child.on('close', (code) => {
      clearTimeout(wall);
      signal.removeEventListener('abort', kill);
      settle({
        stdout: Buffer.concat(out).subarray(0, VCS_PATCH_BYTES).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
        code,
        truncated,
        timedOut,
      });
    });
  });
}

/** The outcome's stdout, or `git`'s own sentence as an error. */
function answered(outcome: GitOutcome, what: string): string {
  if (outcome.timedOut) throw new Error(`git took longer than ten seconds to ${what}.`);
  if (outcome.code !== 0) {
    throw new Error(outcome.stderr.trim() || `git could not ${what}.`);
  }
  return outcome.stdout;
}

/** The longest prefix of a cut patch a parser reads whole: every file
 *  before the one the cap fell inside, or every hunk before it where the
 *  cap fell inside the first file. A patch with neither boundary is handed
 *  over as it stands, for the parser to show as text with its reason. */
function wholePrefix(text: string): string {
  const file = text.lastIndexOf('\ndiff --git ');
  if (file > 0) return text.slice(0, file + 1);
  const hunk = text.lastIndexOf('\n@@ ');
  return hunk > 0 ? text.slice(0, hunk + 1) : text;
}

/** What `git` says about a folder: the repository it belongs to and the
 *  branch checked out there, or `null` where it is not in one. */
export async function repoAt(path: string, signal: AbortSignal): Promise<RepoHead | null> {
  const top = await spawnGit(['rev-parse', '--show-toplevel'], path, signal);
  if (top.timedOut) throw new Error('git took longer than ten seconds to read this folder.');
  if (top.code !== 0) return null;
  const root = top.stdout.trim();
  if (!root) return null;
  // `--show-current` names the branch of a repository with no commits too,
  // where `rev-parse HEAD` has nothing to resolve.
  const head = await spawnGit(['branch', '--show-current'], root, signal);
  return { root, branch: answered(head, 'read the current branch').trim() };
}

/** The branches a `branch` scope can compare against, and the one checked
 *  out. */
export async function refsOf(
  root: string,
  signal: AbortSignal,
): Promise<{ current: string; branches: string[] }> {
  const listed = await spawnGit(
    ['branch', '--format=%(refname:short)', '--sort=-committerdate'],
    root,
    signal,
  );
  const branches = answered(listed, 'list the branches')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const head = await spawnGit(['branch', '--show-current'], root, signal);
  return { current: answered(head, 'read the current branch').trim(), branches };
}

/** One scope's patch. `truncated` says the cap cut it, and what comes back
 *  is then whole files up to the cut. */
export async function diffOf(
  query: DiffQuery,
  signal: AbortSignal,
): Promise<{ patch: string; truncated: boolean }> {
  const scope =
    query.scope === 'staged'
      ? ['--cached']
      : query.scope === 'branch'
        ? [`${query.base}...HEAD`]
        : [];
  const outcome = await spawnGit(
    ['--no-pager', 'diff', '--no-color', '--no-ext-diff', ...scope, '--', ...(query.paths ?? [])],
    query.root,
    signal,
  );
  if (outcome.truncated) return { patch: wholePrefix(outcome.stdout), truncated: true };
  return { patch: answered(outcome, 'read this repository’s changes'), truncated: false };
}
