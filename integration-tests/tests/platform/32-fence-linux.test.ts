/**
 * The fence on Linux: what a command sees in its container, and what keeps it
 * there. Programs load through the folders the container makes real, and system
 * folders it does not bind of its own accord are there. A folder of people is
 * there and refused, so its refusal reaches the model in words. A command has
 * only the loopback, makes no unix socket and no io_uring, and reaches no socket
 * of the system's services. What it writes belongs to the person, and stopping
 * it ends its container.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { exchange, only, runCommand, shellApp, toolText, until } from '../../lib/sessions.ts';

const LINUX = process.platform === 'linux';
const skip = !LINUX && 'the fence of this file is the one on Linux';

let daemon: Daemon;
let model: ScriptedModel;
const run = (command: string) => runCommand(daemon, model, 'linux', command);

before(async () => {
  if (!LINUX) return;
  ({ daemon, model } = await startWithModel());
  assert.equal((await daemon.client.hello()).sandbox.enforced, true, 'the fence is enforced');
  await shellApp(daemon, 'linux');
});

after(async () => {
  await daemon?.stop();
});

test('programs load and the system folders are there', { skip }, async () => {
  const folders = ['/usr/local', '/usr/include', '/var/lib', '/opt', '/sys/kernel'].filter((p) =>
    existsSync(p),
  );
  assert.ok(folders.includes('/usr/local'), 'this system has /usr/local');
  const text = await run(
    `/bin/sh -c "echo through bin"; /usr/bin/env sh -c "echo through usr"; for f in ${folders.join(' ')}; do ls "$f" > /dev/null && echo "read $f"; done`,
  );
  const lines = text.split('\n');
  for (const line of ['through bin', 'through usr', ...folders.map((f) => `read ${f}`)]) {
    assert.ok(lines.includes(line), `${line}: ${text}`);
  }
  assert.ok(!text.includes('Permission denied'), text);
});

test('a folder of people is there and refused, in words', { skip }, async () => {
  const own = join(daemon.scratch, 'not-given');
  await mkdir(own, { recursive: true });
  await writeFile(join(own, 'notes.txt'), 'the notes');
  const text = await run(`cat '${own}/notes.txt'; ls '${userInfo().homedir}'; ls /tmp; echo end`);
  assert.ok(text.split('\n').includes('end'), text);
  assert.ok(!text.includes('the notes'), text);
  assert.ok(!text.includes('No such file or directory'), text);
  assert.ok(text.includes('The sandbox kept this command from reading'), text);
});

test(
  'a folder given to the conversation is read and written, as the person',
  { skip },
  async () => {
    const given = join(daemon.scratch, 'given');
    await mkdir(given, { recursive: true });
    await writeFile(join(given, 'in.txt'), 'read me\n');
    model.queue(
      {
        toolCalls: [
          {
            name: 'bash',
            arguments: { command: `cat '${given}/in.txt'; id -un; echo o > '${given}/out.txt'` },
          },
        ],
      },
      { text: 'Ran it.' },
    );
    const { id } = await daemon.client.sessions.create({ app: 'linux' });
    await daemon.client.sessions.attachRoot(id, given, 'read-write');
    const lines = toolText(await exchange(daemon, id, 'Use the folder.')).split('\n');
    assert.ok(lines.includes('read me'), lines.join('\n'));
    assert.ok(lines.includes(userInfo().username), lines.join('\n'));
    assert.equal(statSync(join(given, 'out.txt')).uid, userInfo().uid);
  },
);

test('a command has only the loopback, and no socket of the system', { skip }, async () => {
  const text = await run(
    'tail -n +3 /proc/net/dev | cut -d: -f1 | tr -d " "; ls /run/user /run/dbus /var/run/dbus 2>&1 | head -3; echo end',
  );
  assert.equal(text.split('\n')[0], 'lo', `the loopback comes first and alone: ${text}`);
  assert.ok(!/bus$/m.test(text), `no bus socket is listed: ${text}`);
});

test('a command makes no unix socket and no io_uring', { skip }, async () => {
  const ioUringSetup = 425;
  const text = await run(
    `perl -e 'use Socket; socket(my $s, AF_UNIX, SOCK_STREAM, 0) or print "unix refused: $!\\n"; ` +
      `socket(my $t, AF_INET, SOCK_STREAM, 0) and print "inet made\\n"; ` +
      `syscall(${ioUringSetup}, 1, 0) < 0 and print "uring refused: $!\\n";'`,
  );
  assert.ok(text.includes('unix refused: Operation not permitted'), text);
  assert.ok(text.includes('inet made'), text);
  assert.ok(text.includes('uring refused: Operation not permitted'), text);
});

test('stopping a command ends its container and everything in it', { skip }, async () => {
  const marker = '98237';
  model.queue(
    { toolCalls: [{ name: 'bash', arguments: { command: `sleep ${marker}`, yield_s: 0.5 } }] },
    { text: 'It runs.' },
  );
  const { id } = await daemon.client.sessions.create({ app: 'linux' });
  const entries = await exchange(daemon, id, 'Run it in the background.');
  const count = () => {
    try {
      return execFileSync('pgrep', ['-c', '-f', `sleep ${marker}`], { encoding: 'utf8' }).trim();
    } catch (e) {
      return String((e as { stdout?: string }).stdout ?? '0').trim();
    }
  };
  assert.notEqual(count(), '0', 'the command is running');
  await daemon.client.sessions.stopProcess(id, only(entries, 'process.started').process);
  await until(
    async () => count(),
    (left) => left === '0',
    'the command to end',
  );
});
