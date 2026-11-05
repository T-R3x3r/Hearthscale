/**
 * The fence on Windows: the shell that ships with Hearthscale, in its container.
 * Its tools run with no shell installed on the computer. Pipes, substitutions
 * and many programs at once start, which the patched runtime is for. A command
 * has a temp folder of its own that ends with it, reaches the programs on the
 * person's path, and runs as the person. A person with no git of their own
 * still reads a repository.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { startDaemon, startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { appWith, exchange, ofType } from '../../lib/sessions.ts';
import { platformProgram } from '../../lib/repo.ts';
import type { Entry } from '../../../packages/contract/src/index.ts';

const WINDOWS = process.platform === 'win32';
const skip = !WINDOWS && 'the fence of this file is the one on Windows';

let daemon: Daemon;
let model: ScriptedModel;

before(async () => {
  if (!WINDOWS) return;
  ({ daemon, model } = await startWithModel());
  assert.equal((await daemon.client.hello()).sandbox.enforced, true, 'the fence is enforced');
  await appWith(
    daemon,
    {
      id: 'windows',
      agent: {
        name: 'Windows',
        model: { kind: 'chat', tools: true },
        prompt: ['prompt.md'],
        tools: ['bash', 'bash_wait'],
        roots: ['workspace'],
      },
    },
    { 'prompt.md': 'You run commands.' },
  );
  await daemon.client.levels.set('windows', 'skip');
});

after(async () => {
  await daemon?.stop();
});

function textOf(entries: Entry[]): string {
  const [result] = ofType(entries, 'tool.result');
  return (result!.content as { kind: string; text?: string }[]).map((p) => p.text ?? '').join('');
}

/** What one command answers, in a conversation of its own. */
async function run(command: string): Promise<string> {
  model.queue({ toolCalls: [{ name: 'bash', arguments: { command } }] }, { text: 'Ran it.' });
  const { id } = await daemon.client.sessions.create({ app: 'windows' });
  return textOf(await exchange(daemon, id, 'Run the command.'));
}

test('the shell and its tools are the ones beside the program', { skip }, async () => {
  const shell = join(dirname(platformProgram()), 'shell', 'usr', 'bin', 'bash.exe').replace(
    /\\/g,
    '/',
  );
  const text = await run(
    'cygpath -m "$BASH"; for t in git sed grep awk find tar curl; do command -v $t > /dev/null && echo "has $t"; done; ' +
      'git --version; awk "BEGIN { print 6 * 7 }"',
  );
  const lines = text.split('\n');
  assert.equal(lines[0]!.toLowerCase(), shell.toLowerCase(), text);
  for (const tool of ['git', 'sed', 'grep', 'awk', 'find', 'tar', 'curl']) {
    assert.ok(lines.includes(`has ${tool}`), `${tool}: ${text}`);
  }
  assert.ok(
    lines.some((l) => l.startsWith('git version')),
    text,
  );
  assert.ok(lines.includes('42'), text);
});

test('pipes, substitutions and process substitution start', { skip }, async () => {
  const text = await run(
    'echo a | tr a b; x=$(echo c); echo "$x"; (echo d); cat <(echo e); ' +
      'for i in 1 2 3; do echo "$i"; done | wc -l | tr -d " "; echo end',
  );
  assert.deepEqual(text.split('\n').slice(0, 7), ['b', 'c', 'd', 'e', '3', 'end', '']);
});

test('twenty programs started at once all start', { skip }, async () => {
  const text = await run(
    'for i in $(seq 1 20); do (bash -c "echo started" &) ; done; sleep 2; wait; echo end',
  );
  const started = text.split('\n').filter((l) => l === 'started').length;
  assert.equal(started, 20, text);
});

test('a temp folder is the command’s own and ends with it', { skip }, async () => {
  const first = await run('echo kept > /tmp/hs-own.txt; cat /tmp/hs-own.txt; echo "temp $TMP"');
  assert.ok(first.split('\n').includes('kept'), first);
  assert.ok(!first.includes('warning'), first);
  const second = await run('[ -e /tmp/hs-own.txt ] && echo there || echo gone');
  assert.ok(second.split('\n').includes('gone'), second);
});

test('a command runs as the person and reaches the programs on their path', { skip }, async () => {
  const onPath = execFileSync('where.exe', ['node'], { encoding: 'utf8' }).split(/\r?\n/)[0]!;
  assert.ok(onPath, 'node is on this path');
  const text = await run('whoami; node --version; echo end');
  const lines = text.split('\n');
  assert.ok(
    lines[0]!.toLowerCase().endsWith(userInfo().username.toLowerCase()),
    `the person's name: ${text}`,
  );
  assert.ok(lines.includes(process.version), text);
});

test('an exit code and both streams come back', { skip }, async () => {
  const text = await run('echo out; echo err >&2; exit 7');
  const lines = text.split('\n');
  assert.ok(lines.includes('out'), text);
  assert.ok(lines.includes('err'), text);
  assert.ok(text.includes('Exit code 7.'), text);
});

test('a person with no git of their own reads a repository', { skip }, async () => {
  const git = join(dirname(platformProgram()), 'shell', 'ucrt64', 'bin', 'git.exe');
  const system = join(process.env.SystemRoot!, 'System32');
  const alone = await startDaemon({ env: { PATH: system, Path: system } });
  try {
    await appWith(
      alone,
      {
        id: 'files',
        agent: { name: 'Files', model: { kind: 'chat' }, prompt: ['prompt.md'] },
      },
      { 'prompt.md': 'You read files.' },
    );
    const repo = join(alone.scratch, 'repo');
    await mkdir(repo, { recursive: true });
    const run = (...args: string[]) => execFileSync(git, args, { cwd: repo, encoding: 'utf8' });
    run('init', '-q', '-b', 'main');
    run('config', 'user.name', 'Integration Test');
    run('config', 'user.email', 'test@example.invalid');
    run('config', 'core.autocrlf', 'false');
    await writeFile(join(repo, 'a.txt'), 'one\n');
    run('add', '.');
    run('commit', '-q', '-m', 'first');
    await writeFile(join(repo, 'a.txt'), 'two\n');
    assert.ok(await alone.client.vcs.repo(repo, 'files'));
    const { patch } = await alone.client.vcs.diff({ root: repo, scope: 'working' }, 'files');
    assert.ok(patch.includes('+two'), patch);
  } finally {
    await alone.stop();
  }
});
