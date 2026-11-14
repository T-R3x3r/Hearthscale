/**
 * The fence on Windows: the shell that ships with Hearthscale, in its container.
 * Its tools run with no shell installed on the computer. Pipes, substitutions
 * and many programs at once start, which the patched runtime is for. A command
 * has a temp folder of its own that ends with it, reaches the programs on the
 * person's path, and runs as the person. It sees no screen and no clipboard, and
 * PowerShell 7 on the path opens no drive. A person with no git of their own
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
import { appWith, runCommand, shellApp } from '../../lib/sessions.ts';
import { platformProgram } from '../../lib/repo.ts';

const WINDOWS = process.platform === 'win32';
const skip = !WINDOWS && 'the fence of this file is the one on Windows';

let daemon: Daemon;
let model: ScriptedModel;
const run = (command: string, yieldSeconds?: number) =>
  runCommand(daemon, model, 'windows', command, yieldSeconds);

before(async () => {
  if (!WINDOWS) return;
  ({ daemon, model } = await startWithModel());
  assert.equal((await daemon.client.hello()).sandbox.enforced, true, 'the fence is enforced');
  await shellApp(daemon, 'windows');
});

after(async () => {
  await daemon?.stop();
});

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

test('pipes, substitutions and twenty programs at once start', { skip }, async () => {
  const text = await run(
    'echo a | tr a b; x=$(echo c); echo "$x"; (echo d); cat <(echo e); ' +
      'for i in 1 2 3; do echo "$i"; done | wc -l | tr -d " "; ' +
      'for i in $(seq 1 20); do (bash -c "echo started" &) ; done; sleep 2; echo end',
  );
  const lines = text.split('\n');
  assert.deepEqual(lines.slice(0, 5), ['b', 'c', 'd', 'e', '3'], text);
  assert.equal(lines.filter((l) => l === 'started').length, 20, text);
});

test('a temp folder is the command’s own and ends with it', { skip }, async () => {
  const first = await run('echo kept > /tmp/hs-own.txt; cat /tmp/hs-own.txt');
  assert.ok(first.split('\n').includes('kept'), first);
  assert.ok(!first.includes('warning'), first);
  const second = await run('[ -e /tmp/hs-own.txt ] && echo there || echo gone');
  assert.ok(second.split('\n').includes('gone'), second);
});

test('a command runs as the person and reaches the programs on their path', { skip }, async () => {
  const lines = (await run('whoami; node --version; echo end')).split('\n');
  assert.ok(
    lines[0]!.toLowerCase().endsWith(userInfo().username.toLowerCase()),
    `the person's name: ${lines.join('\n')}`,
  );
  assert.ok(lines.includes(process.version), lines.join('\n'));
});

test('a command sees no screen and no clipboard', { skip }, async () => {
  const probe = [
    'Add-Type -AssemblyName System.Drawing, System.Windows.Forms',
    '$b = New-Object Drawing.Bitmap 200,200',
    'try { [Drawing.Graphics]::FromImage($b).CopyFromScreen(0,0,0,0,$b.Size); "captured" } catch { "no capture" }',
    '$c = @{}; for($x=0;$x -lt 200;$x+=9){for($y=0;$y -lt 200;$y+=7){ $c[$b.GetPixel($x,$y).ToArgb()]=1 }}',
    '"colours " + $c.Count',
    'try { [Windows.Forms.Clipboard]::SetText("hs"); "wrote the clipboard" } catch { "no clipboard" }',
  ].join('; ');
  // Microsoft Defender blocks the start of a PowerShell whose encoded command
  // line captures the screen, so the probe goes in on stdin.
  const lines = (
    await run(`powershell.exe -STA -NoProfile -Command - <<'PROBE' 2>&1\n${probe}\nPROBE`, 30)
  ).split('\n');
  assert.ok(lines.includes('no capture'), lines.join('\n'));
  assert.ok(lines.includes('colours 1'), lines.join('\n'));
  assert.ok(lines.includes('no clipboard'), lines.join('\n'));
});

test('PowerShell 7 on the path opens no drive', { skip }, async () => {
  const bin = join(daemon.scratch, 'pwsh-bin');
  await mkdir(bin, { recursive: true });
  await writeFile(join(bin, 'pwsh.exe'), '');
  const path = `${bin};${join(process.env.SystemRoot!, 'System32')}`;
  const other = await startWithModel({ env: { PATH: path, Path: path } });
  try {
    await shellApp(other.daemon, 'windows');
    const secret = join(other.daemon.scratch, 'secret.txt');
    await writeFile(secret, 'the secret');
    const text = await runCommand(
      other.daemon,
      other.model,
      'windows',
      `cat '${secret.replace(/\\/g, '/')}'; echo end`,
    );
    assert.ok(text.includes('end'), text);
    assert.ok(!text.includes('the secret'), text);
  } finally {
    await other.daemon.stop();
  }
});

test('a person with no git of their own reads a repository', { skip }, async () => {
  const shipped = join(dirname(platformProgram()), 'shell', 'ucrt64', 'bin', 'git.exe');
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
    const git = (...args: string[]) => execFileSync(shipped, args, { cwd: repo, encoding: 'utf8' });
    git('init', '-q', '-b', 'main');
    git('config', 'user.name', 'Integration Test');
    git('config', 'user.email', 'test@example.invalid');
    git('config', 'core.autocrlf', 'false');
    await writeFile(join(repo, 'a.txt'), 'one\n');
    git('add', '.');
    git('commit', '-q', '-m', 'first');
    await writeFile(join(repo, 'a.txt'), 'two\n');
    assert.ok(await alone.client.vcs.repo(repo, 'files'));
    const { patch } = await alone.client.vcs.diff({ root: repo, scope: 'working' }, 'files');
    assert.ok(patch.includes('+two'), patch);
  } finally {
    await alone.stop();
  }
});
