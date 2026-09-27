/**
 * Background commands: a `bash` call that ends within `yield_s` answers
 * its output and exit; one that runs on answers its process number and
 * `bash_wait` reads it, writes a line to its input or stops it; a timeout
 * ends it; what a command leaves running ends with it; a long output keeps
 * its head and tail and the whole capture as an asset; a command outlives
 * its turn, the row's Stop and the deletion of its conversation end it;
 * a conversation runs eight at once; and a daemon killed during a command
 * leaves no process behind once it starts again, which records it lost.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startDaemon, startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { Reply, ScriptedModel } from '../../lib/model.ts';
import { appWith, exchange, ofType, only, until } from '../../lib/sessions.ts';
import type { Entry } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;

before(async () => {
  ({ daemon, model } = await startWithModel());
  await appWith(
    daemon,
    {
      id: 'shell',
      agent: {
        name: 'Shell',
        model: { kind: 'chat', tools: true },
        prompt: ['prompt.md'],
        tools: ['bash', 'bash_wait'],
        roots: ['workspace'],
      },
    },
    { 'prompt.md': 'You run commands.' },
  );
  await daemon.client.levels.set('shell', 'skip');
});

after(async () => {
  await daemon?.stop();
});

const bash = (command: string, extra: Record<string, unknown> = {}): Reply => ({
  toolCalls: [{ name: 'bash', arguments: { command, ...extra } }],
});
const wait = (args: Record<string, unknown>): Reply => ({
  toolCalls: [{ name: 'bash_wait', arguments: args }],
});

/** Whether a process of this machine still runs. */
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** The text a call answered and whether it failed, by the call's id. */
function answerOf(entries: Entry[], callId: string): { text: string; failed: boolean } {
  const result = ofType(entries, 'tool.result').find((r) => r.callId === callId)!;
  const text = (result.content as { kind: string; text?: string }[])
    .map((p) => p.text ?? '')
    .join('');
  return { text, failed: result.isError };
}

function callsOf(entries: Entry[], name: string): string[] {
  return ofType(entries, 'agent.message').flatMap((m) =>
    (m.toolCalls ?? []).filter((c) => c.name === name).map((c) => c.id),
  );
}

async function run(...replies: Reply[]): Promise<{ session: string; entries: Entry[] }> {
  model.queue(...replies);
  const { id } = await daemon.client.sessions.create({ app: 'shell' });
  const entries = await exchange(daemon, id, 'Run a command.');
  return { session: id, entries };
}

const RUNNING =
  /^Process (\d+) is running, \d+\.\d s so far; read it, answer what it asks or stop it with bash_wait\./;

test('a command that ends within yield_s answers its output and its exit code', async () => {
  const { entries } = await run(bash('echo hi'), { text: 'It said hi.' });
  const [id] = callsOf(entries, 'bash');
  assert.deepEqual(answerOf(entries, id!), { text: 'hi\n\nExit code 0.', failed: false });
  assert.deepEqual(ofType(entries, 'process.started'), [], 'it never ran on');
});

test('a command that runs past yield_s answers its number, and bash_wait reads its end', async () => {
  const { session, entries } = await run(
    bash('echo start; sleep 2; echo end', { yield_s: 0.5 }),
    wait({ process: 1, yield_s: 20 }),
    { text: 'It ended.' },
  );
  const [id] = callsOf(entries, 'bash');
  const [read] = callsOf(entries, 'bash_wait');
  const first = answerOf(entries, id!);
  assert.match(first.text, RUNNING);
  assert.equal(first.text.split('\n').slice(1).join('\n'), 'start');
  assert.deepEqual(answerOf(entries, read!), { text: 'end\n\nExit code 0.', failed: false });
  const started = only(entries, 'process.started');
  assert.deepEqual(
    [started.process, started.callId, started.command],
    [1, id, 'echo start; sleep 2; echo end'],
  );
  assert.ok(started.pid > 0);
  const ended = only(entries, 'process.ended');
  assert.deepEqual([ended.process, ended.outcome, ended.code], [1, 'exited', 0]);
  assert.deepEqual((await daemon.client.sessions.get(session)).processes, []);
});

test("a line written to a command's input answers what it asks", async () => {
  const { entries } = await run(
    bash('read -r name; echo "hello $name"', { yield_s: 0.5 }),
    wait({ process: 1, input: 'Morgan', yield_s: 10 }),
    { text: 'It greeted Morgan.' },
  );
  const [read] = callsOf(entries, 'bash_wait');
  const answer = answerOf(entries, read!);
  assert.equal(answer.failed, false);
  assert.ok(answer.text.includes('hello Morgan'), answer.text);
  assert.ok(answer.text.endsWith('Exit code 0.'), answer.text);
});

test('bash_wait stops a command with every process under it, and a timeout ends one', async () => {
  const { entries } = await run(
    bash('sleep 60 & sleep 60', { yield_s: 0.5 }),
    wait({ process: 1, stop: true }),
    bash('sleep 30', { timeout: 1, yield_s: 20 }),
    { text: 'Both ended.' },
  );
  const [, timed] = callsOf(entries, 'bash');
  const [stop] = callsOf(entries, 'bash_wait');
  assert.deepEqual(answerOf(entries, stop!), {
    text: 'The command was stopped: stopped by the agent.',
    failed: true,
  });
  const started = only(entries, 'process.started');
  const stopped = ofType(entries, 'process.ended').find((e) => e.process === 1)!;
  assert.deepEqual([stopped.outcome, stopped.reason], ['stopped', 'stopped by the agent']);
  assert.equal(alive(started.pid), false);
  assert.deepEqual(answerOf(entries, timed!), {
    text: 'The command was stopped: its timeout of 1 s ended it.',
    failed: true,
  });
});

test('a command ends at its own exit, and what it left running ends with it', async () => {
  const { entries } = await run(bash('(sleep 30 &); echo done', { yield_s: 20 }), {
    text: 'Done.',
  });
  const [id] = callsOf(entries, 'bash');
  // In the fence the run's job ends what the command left at its exit, so
  // nothing outlives it to report.
  const note = (await daemon.client.hello()).sandbox.enforced
    ? ''
    : ' It left processes running, which ended with it: run a long command as it is, and it runs on in the background.';
  assert.deepEqual(answerOf(entries, id!), {
    text: `done\n\nExit code 0.${note}`,
    failed: false,
  });
});

test('a long output keeps its head and its tail, and the whole capture as an asset', async () => {
  const { entries } = await run(bash('yes line | head -c 1500000', { yield_s: 20 }), {
    text: 'That was long.',
  });
  const [id] = callsOf(entries, 'bash');
  const result = ofType(entries, 'tool.result').find((r) => r.callId === id)!;
  const text = (result.content[0] as { text: string }).text;
  assert.ok(text.includes('[The whole output is kept as an asset.]'), text.slice(-300));
  assert.ok(text.endsWith('Exit code 0.'));
  const asset = result.content.find((c) => c.kind === 'asset') as
    { kind: 'asset'; asset: string; mediaType: string; name?: string } | undefined;
  assert.ok(asset, 'the capture is an asset');
  assert.equal(asset.mediaType, 'text/plain');
  const bytes = await daemon.client.assets.bytes(asset.asset, new AbortController().signal);
  assert.equal(bytes.byteLength, 1_500_000);
});

test("a command outlives its turn, and the row's Stop and a deleted conversation end one", async () => {
  const { session, entries } = await run(bash('sleep 60', { yield_s: 0.5 }), {
    text: 'It runs on.',
  });
  const [id] = callsOf(entries, 'bash');
  assert.deepEqual((await daemon.client.sessions.get(session)).processes, [
    { process: 1, callId: id },
  ]);
  const started = only(entries, 'process.started');
  await daemon.client.sessions.stopProcess(session, 1);
  const ended = await daemon.waitFor(session, (es) => ofType(es, 'process.ended').length === 1);
  const end = only(ended, 'process.ended');
  assert.deepEqual([end.outcome, end.reason], ['stopped', 'stopped by the person']);
  assert.equal(alive(started.pid), false);
  const again = await daemon.raw('POST', `/sessions/${session}/processes/1/stop`);
  assert.deepEqual(
    [again.status, again.body],
    [404, { error: 'not-found', message: 'no such command runs in this conversation' }],
  );

  const other = await run(bash('sleep 60', { yield_s: 0.5 }), { text: 'It runs on.' });
  const pid = only(other.entries, 'process.started').pid;
  assert.equal(alive(pid), true);
  await daemon.client.sessions.delete(other.session);
  await until(
    async () => alive(pid),
    (running) => !running,
    'the command of a deleted conversation to end',
  );
});

test('a conversation runs eight commands at once, and a ninth is refused', async () => {
  const { session, entries } = await run(
    {
      toolCalls: Array.from({ length: 9 }, (_, i) => ({
        name: 'bash',
        arguments: { command: `sleep ${60 + i}`, yield_s: 0.3 },
      })),
    },
    { text: 'Eight run.' },
  );
  const answers = callsOf(entries, 'bash').map((id) => answerOf(entries, id));
  assert.equal(answers.filter((a) => RUNNING.test(a.text)).length, 8);
  assert.deepEqual(
    answers.filter((a) => !RUNNING.test(a.text)),
    [
      {
        text: 'refused: 8 commands already run in this conversation; stop one with bash_wait',
        failed: true,
      },
    ],
  );
  const pids = ofType(entries, 'process.started').map((e) => e.pid);
  await daemon.client.sessions.delete(session);
  await until(
    async () => pids.filter(alive).length,
    (n) => n === 0,
    'every command of the deleted conversation to end',
  );
});

test('a daemon killed during a command leaves no process behind, and the next start records it lost', async () => {
  const { session, entries } = await run(bash('sleep 600', { yield_s: 0.5 }), {
    text: 'It runs on.',
  });
  const started = only(entries, 'process.started');
  daemon.process.kill();
  await daemon.stop({ keep: true });
  daemon = await startDaemon({ dataRoot: daemon.dataRoot });
  const after = await daemon.waitFor(session, (es) => ofType(es, 'process.ended').length === 1);
  assert.equal(only(after, 'process.ended').outcome, 'lost');
  assert.equal(alive(started.pid), false);
  assert.deepEqual((await daemon.client.sessions.get(session)).processes, []);
});
