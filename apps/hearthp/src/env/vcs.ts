/**
 * The version-control read surface: what a repository the user attached
 * says about itself, the patch behind the diff panel, and one file whole as
 * a scope's new side holds it.
 *
 * `git` is the user's own program, spawned here with its stdout alone as
 * the answer: a combined capture, a clipping sentence or a tail cap far
 * under a patch would make the patch unparseable, and a route has no
 * session to spill into.
 *
 * So stdout alone becomes the patch, under `VCS_PATCH_BYTES`, keeping the
 * head and dropping the tail at a file boundary so the parser always sees
 * a valid prefix; stderr is kept apart under its own cap and supplies the
 * error sentence; and nothing is written anywhere.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import type {
  VcsDiff,
  VcsDiffQuery,
  VcsFile,
  VcsFileQuery,
  VcsRefs,
  VcsRepo,
} from '@hearthscale/contract';
import { isInside } from '../tools/paths.ts';
import { killTree } from './runs.ts';

/** The most patch or file text one read answers with. */
const VCS_PATCH_BYTES = 4_000_000;
/** Enough of stderr for `git`'s own sentence about a refusal. */
const STDERR_BYTES = 8_000;
/** The wall one `git` run gets before its tree is killed. */
const DEADLINE_MS = 10_000;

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

    const kill = () => killTree(child.pid!);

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

/** The top of the repository a folder belongs to, as `git` names it, or
 *  `null` where it belongs to none. */
export async function topOf(path: string, signal: AbortSignal): Promise<string | null> {
  const top = await spawnGit(['rev-parse', '--show-toplevel'], path, signal);
  if (top.timedOut) throw new Error('git took longer than ten seconds to read this folder.');
  if (top.code !== 0) return null;
  return top.stdout.trim() || null;
}

/** What `git` says about a folder: the repository it belongs to and the
 *  branch checked out there, or `null` where it is not in one. */
export async function repoAt(path: string, signal: AbortSignal): Promise<VcsRepo | null> {
  const root = await topOf(path, signal);
  if (!root) return null;
  // `--show-current` names the branch of a repository with no commits too,
  // where `rev-parse HEAD` has nothing to resolve.
  const head = await spawnGit(['branch', '--show-current'], root, signal);
  return { root, branch: answered(head, 'read the current branch').trim() };
}

/** The branches a `branch` scope can compare against, and the one checked
 *  out. */
export async function refsOf(root: string, signal: AbortSignal): Promise<VcsRefs> {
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

/** The pathspecs that leave each hidden path inside the repository at
 *  `root` out, named from its top, since a patch covers the whole
 *  repository wherever inside it `root` lies. */
async function exclusionsOf(
  root: string,
  hidden: string[],
  signal: AbortSignal,
): Promise<string[]> {
  if (hidden.length === 0) return [];
  const outcome = await spawnGit(['rev-parse', '--show-toplevel'], root, signal);
  const top = resolve(answered(outcome, 'read this repository’s changes').trim());
  return hidden
    .filter((path) => isInside(path, top))
    .map((path) => `:(top,exclude,literal)${relative(top, path).split(sep).join('/')}`);
}

/** One scope's patch, without anything inside `hidden`; `paths` are
 *  literal, so no glob or pathspec magic reaches past that. `truncated`
 *  says the cap cut the patch, and what comes back is then whole files up
 *  to the cut; `hidden` counts the changed files the patch leaves out. */
export async function diffOf(
  query: VcsDiffQuery,
  hidden: string[],
  signal: AbortSignal,
): Promise<VcsDiff> {
  const scope =
    query.scope === 'staged'
      ? ['--cached']
      : query.scope === 'branch'
        ? [`${query.base}...HEAD`]
        : [];
  const paths = (query.paths ?? []).map((path) => `:(literal)${path}`);
  const exclusions = await exclusionsOf(query.root, hidden, signal);
  const changed = async (pathspecs: string[]): Promise<number> =>
    answered(
      await spawnGit(
        ['--no-pager', 'diff', '--name-only', '-z', ...scope, '--', ...pathspecs],
        query.root,
        signal,
      ),
      'read this repository’s changes',
    )
      .split('\0')
      .filter(Boolean).length;
  const outcome = await spawnGit(
    ['--no-pager', 'diff', '--no-color', '--no-ext-diff', ...scope, '--', ...paths, ...exclusions],
    query.root,
    signal,
  );
  const patch = outcome.truncated
    ? wholePrefix(outcome.stdout)
    : answered(outcome, 'read this repository’s changes');
  const left =
    exclusions.length === 0
      ? 0
      : (await changed(paths)) - (await changed([...paths, ...exclusions]));
  return { patch, truncated: outcome.truncated, hidden: left };
}

const TOO_LARGE = 'This file is too large to show whole.';

/** A file's text, or the refusal of one that is no text: a NUL in its
 *  head marks it binary, as the file panel reads it. */
function textOf(text: string): VcsFile {
  if (text.slice(0, 8000).includes('\0')) throw new Error('This file is not text.');
  return { text };
}

/** One file whole, as the scope's new side holds it. */
export async function fileOf(query: VcsFileQuery, signal: AbortSignal): Promise<VcsFile> {
  if (query.scope === 'working') {
    const path = join(query.root, query.path);
    if ((await stat(path)).size > VCS_PATCH_BYTES) throw new Error(TOO_LARGE);
    return textOf(await readFile(path, 'utf8'));
  }
  const at = query.scope === 'staged' ? '' : 'HEAD';
  const outcome = await spawnGit(['--no-pager', 'show', `${at}:${query.path}`], query.root, signal);
  if (outcome.truncated) throw new Error(TOO_LARGE);
  return textOf(answered(outcome, 'read this file'));
}
