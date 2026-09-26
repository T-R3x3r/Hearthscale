/**
 * `hearthscale publish [dir]`: the release in one step. The folder is
 * packed; the commit is tagged with the version the manifests carry; the
 * branch and the tag are pushed; and the GitHub release that carries the
 * zips is created through the GitHub CLI signed in as the publisher. The
 * Marketplace lists a repository's latest release, so a release is what
 * publishing means.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { packFolder } from './pack.ts';

const run = promisify(execFile);

/** Runs a program in a folder and answers its trimmed output. The
 *  arguments reach the program as they are, with no shell to split them. */
async function runIn(cwd: string, command: string, ...args: string[]): Promise<string> {
  const { stdout } = await run(command, args, { cwd });
  return stdout.trim();
}

export async function publish(source: string): Promise<void> {
  await runIn(source, 'gh', '--version').catch(() => {
    throw new Error('publishing needs the GitHub CLI: install gh and run `gh auth login` first');
  });
  const root = await runIn(source, 'git', 'rev-parse', '--show-toplevel');
  const dirty = await runIn(root, 'git', 'status', '--porcelain');
  if (dirty) {
    throw new Error(`the repository has uncommitted changes; commit them first:\n${dirty}`);
  }
  const { zips, tag } = await packFolder(source);
  if (await runIn(root, 'git', 'tag', '--list', tag)) {
    throw new Error(`the tag ${tag} exists; raise the version in the manifest`);
  }
  const branch = await runIn(root, 'git', 'rev-parse', '--abbrev-ref', 'HEAD');
  await runIn(root, 'git', 'push', 'origin', branch);
  await runIn(root, 'git', 'tag', '-a', tag, '-m', tag);
  await runIn(root, 'git', 'push', 'origin', tag);
  const url = await runIn(
    root,
    'gh',
    'release',
    'create',
    tag,
    ...zips,
    '--title',
    tag,
    '--notes',
    `Release ${tag}.`,
  );
  console.log(`published ${url}`);
  console.log('the Marketplace reads it within five minutes');
}
