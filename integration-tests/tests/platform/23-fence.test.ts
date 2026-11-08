/**
 * The fence rules this machine can show. Without an enforced fence, the
 * status says so and what each level does, and the levels do it:
 * Supervised asks before every command, Auto reviews each one, Full
 * access runs it. With an enforced fence, a command keeps writing its
 * folder while another conversation's command is kept from a folder no
 * conversation was given,
 * a command at Supervised that reaches outside runs once to its end
 * before its card opens, a read the fence keeps is told in words and never
 * asks, and a yes for a new file lets the command create that file. A
 * test of the other state skips and names why.
 */
import { after, before, test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import {
  appWith,
  exchange,
  ofType,
  shellApp,
  toolText,
  turnsDone,
  until,
} from '../../lib/sessions.ts';
import type { Entry, PermissionLevel } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;
let enforced: boolean;

before(async () => {
  ({ daemon, model } = await startWithModel());
  enforced = (await daemon.client.hello()).sandbox.enforced;
  await appWith(
    daemon,
    {
      id: 'fenced',
      agent: {
        name: 'Fenced',
        model: { kind: 'chat', tools: true },
        prompt: ['prompt.md'],
        tools: ['bash', 'bash_wait'],
        roots: ['workspace'],
      },
    },
    { 'prompt.md': 'You run commands.' },
  );
});

after(async () => {
  await daemon?.stop();
});

/** What the system says of a write the fence blocked: the container has no
 *  right on Windows, the system is bound read-only on Linux, and
 *  the sandbox refuses the operation on macOS. */
const BLOCKED_WRITE =
  process.platform === 'win32'
    ? 'Permission denied'
    : process.platform === 'linux'
      ? 'Read-only file system'
      : 'Operation not permitted';

/** Skips a test whose rules belong to the other state of the fence. */
function needs(t: TestContext, fence: boolean): boolean {
  if (enforced === fence) return true;
  t.skip(fence ? 'the fence is not enforced on this machine' : 'the fence is enforced here');
  return false;
}

async function level(value: PermissionLevel): Promise<void> {
  await daemon.client.levels.set('fenced', value);
}

/** Starts a conversation whose model runs one command, then answers. */
async function start(command: string, extra: Record<string, unknown> = {}): Promise<string> {
  model.queue(
    { toolCalls: [{ name: 'bash', arguments: { command, ...extra } }] },
    { text: 'Ran it.' },
  );
  const { id } = await daemon.client.sessions.create({ app: 'fenced' });
  await daemon.client.sessions.post(id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Run the command.' }],
  });
  return id;
}

function bashResult(entries: Entry[]): { text: string; failed: boolean } {
  const [result] = ofType(entries, 'tool.result');
  return {
    text: (result!.content as { kind: string; text?: string }[]).map((p) => p.text ?? '').join(''),
    failed: result!.isError,
  };
}

test('the fence status says whether it is enforced, and what each level does without it', async () => {
  const { sandbox } = await daemon.client.hello();
  if (sandbox.enforced) {
    assert.match(sandbox.status, /^Enforced through /);
    assert.ok(
      sandbox.status.includes(
        'each one reaches the hosts it started with and those allowed while it runs, and only the folders it started with',
      ),
      sandbox.status,
    );
  } else {
    assert.match(sandbox.status, /^Not enforced: /);
    assert.ok(
      sandbox.status.endsWith(
        'Without it, Supervised asks before every shell command, Auto sends each one to the review, and Full access runs it.',
      ),
      sandbox.status,
    );
  }
});

test('without the fence, Supervised asks before every command, Auto reviews it and Full access runs it', async (t) => {
  if (!needs(t, false)) return;
  await level('manual');
  const asked = await start('echo asked');
  const card = await until(
    () => daemon.client.asks.list(),
    (asks) => asks.some((a) => a.session === asked),
    'the command card',
  );
  const ask = card.find((a) => a.session === asked)!;
  assert.deepEqual([ask.kind, ask.facts.tool], ['tool', 'bash']);
  await daemon.client.asks.answer(ask.id, { allow: true, option: 'once' });
  const first = await turnsDone(daemon, asked);
  assert.deepEqual(bashResult(first), { text: 'asked\n\nExit code 0.', failed: false });
  assert.equal(ofType(first, 'consent.decision')[0]!.decidedBy, 'person');

  await level('auto');
  const reviewed = await turnsDone(daemon, await start('echo reviewed'));
  const decision = ofType(reviewed, 'consent.decision')[0]!;
  assert.ok(['judge', 'review'].includes(decision.decidedBy), decision.decidedBy);
  assert.deepEqual(await daemon.client.asks.list(), [], 'Auto never asks');

  await level('skip');
  const ran = await turnsDone(daemon, await start('echo ran'));
  assert.deepEqual(bashResult(ran), { text: 'ran\n\nExit code 0.', failed: false });
  assert.equal(ofType(ran, 'consent.decision')[0]!.decidedBy, 'level');
});

test("with the fence, a command keeps writing its folder while another conversation's is kept from a folder nobody was given", async (t) => {
  if (!needs(t, true)) return;
  await level('skip');
  const mine = join(daemon.scratch, 'fence-mine');
  const theirs = join(daemon.scratch, 'fence-theirs');
  const nobodys = join(daemon.scratch, 'fence-nobodys');
  await mkdir(mine, { recursive: true });
  await mkdir(theirs, { recursive: true });
  await mkdir(nobodys, { recursive: true });
  const slash = (p: string) => p.replace(/\\/g, '/');

  model.queue(
    {
      toolCalls: [
        {
          name: 'bash',
          arguments: { command: `sleep 3; printf a > '${slash(mine)}/a.txt'`, yield_s: 0.5 },
        },
      ],
    },
    { text: 'It runs.' },
  );
  const first = await daemon.client.sessions.create({ app: 'fenced' });
  await daemon.client.sessions.attachRoot(first.id, mine, 'read-write');
  await exchange(daemon, first.id, 'Write into my folder slowly.');

  const second = await daemon.client.sessions.create({ app: 'fenced' });
  await daemon.client.sessions.attachRoot(second.id, theirs, 'read-write');
  model.queue(
    {
      toolCalls: [{ name: 'bash', arguments: { command: `printf b > '${slash(nobodys)}/b.txt'` } }],
    },
    { text: 'Kept out.' },
  );
  const kept = await exchange(daemon, second.id, 'Write into the other folder.');
  assert.ok(
    bashResult(kept).text.includes('The sandbox kept this command from writing to'),
    bashResult(kept).text,
  );
  await daemon.waitFor(first.id, (es) => ofType(es, 'process.ended').length === 1, 30_000);
  assert.equal(existsSync(join(mine, 'a.txt')), true, 'the first run still writes its folder');
  assert.equal(
    await readFile(join(nobodys, 'b.txt'), 'utf8'),
    '',
    'the second run never wrote it, and Full access made it empty for the later commands',
  );
});

test('with the fence, a command reaches no other run’s folder, even inside a folder it was given', async (t) => {
  if (!needs(t, true)) return;
  const temp = join(daemon.scratch, 'fence-temp');
  await mkdir(temp, { recursive: true });
  const other = await startWithModel({ env: { TEMP: temp, TMP: temp } });
  try {
    await shellApp(other.daemon, 'runs');
    other.model.queue(
      {
        toolCalls: [
          {
            name: 'bash',
            arguments: {
              command: 'cd "$HOME"; echo "home=$(pwd -W 2>/dev/null || pwd)"; sleep 20',
              yield_s: 1,
            },
          },
        ],
      },
      { text: 'It runs.' },
    );
    const first = await other.daemon.client.sessions.create({ app: 'runs' });
    const started = await exchange(other.daemon, first.id, 'Run it in the background.');
    const home = /home=(.+)/.exec(toolText(started))![1]!.trim();
    const job = join(home, '.job.json');
    const before = await readFile(job, 'utf8');
    other.model.queue(
      {
        toolCalls: [
          {
            name: 'bash',
            arguments: {
              command: `cat '${home}/.job.json'; echo changed > '${home}/.job.json'; ls '${home}/..'; echo end`,
            },
          },
        ],
      },
      { text: 'Ran it.' },
    );
    const second = await other.daemon.client.sessions.create({ app: 'runs' });
    await other.daemon.client.sessions.attachRoot(second.id, temp, 'read');
    const text = toolText(await exchange(other.daemon, second.id, 'Read the other run.'));
    assert.ok(text.split('\n').includes('end'), text);
    assert.ok(!text.includes('"command"'), text);
    assert.equal(await readFile(job, 'utf8'), before, 'the job file stays as the daemon wrote it');
  } finally {
    await other.daemon.stop();
  }
});

test('with the fence, a command at Supervised that reaches outside runs once, and its card follows its end', async (t) => {
  if (!needs(t, true)) return;
  await level('manual');
  const outside = join(daemon.scratch, 'fence-outside');
  await mkdir(outside, { recursive: true });
  const id = await start(
    `printf x > inside.txt; printf y > '${outside.replace(/\\/g, '/')}/o.txt'; echo done`,
  );
  const card = await until(
    () => daemon.client.asks.list(),
    (asks) => asks.some((a) => a.session === id),
    'the sandbox card',
  );
  const ask = card.find((a) => a.session === id)!;
  assert.equal(ask.kind, 'sandbox.violation');
  const log = await daemon.client.sessions.entries(id);
  assert.ok(
    !log.some((e) => e.type === 'tool.result'),
    'the call waits on the card after the command ended',
  );
  await daemon.client.asks.answer(ask.id, { allow: false });
  const entries = await turnsDone(daemon, id);
  const { text } = bashResult(entries);
  assert.ok(text.split('\n').includes('done'), text);
  assert.ok(text.includes(BLOCKED_WRITE), 'the write outside was blocked');
  assert.ok(text.includes('It ran to its end, so it may have changed files before that.'), text);
  assert.equal(
    existsSync(join(daemon.dataRoot, 'workspace', 'fenced', 'inside.txt')),
    true,
    'the command ran once, to its end',
  );
});

test('with the fence, a read it keeps a command from is told in words and never asks', async (t) => {
  if (!needs(t, true)) return;
  await level('manual');
  const other = join(daemon.scratch, 'fence-read');
  await mkdir(other, { recursive: true });
  await writeFile(join(other, 'notes.txt'), 'notes');
  const slash = (p: string) => p.replace(/\\/g, '/');
  const entries = await turnsDone(
    daemon,
    await start(`cat '${slash(other)}/notes.txt'; ls '${slash(other)}'; echo end`),
  );
  assert.deepEqual(await daemon.client.asks.list(), [], 'a read raises no card');
  const { text } = bashResult(entries);
  assert.ok(text.split('\n').includes('end'), text);
  assert.ok(!text.includes('kept this command from writing'), text);
  if (text.includes('Permission denied')) {
    assert.ok(text.includes('The sandbox kept this command from reading'), text);
  }
});

test('with the fence, a yes for a new folder makes a folder', async (t) => {
  if (!needs(t, true)) return;
  await level('manual');
  const parent = join(daemon.scratch, 'fence-new-folder');
  await mkdir(parent, { recursive: true });
  const fresh = join(parent, 'fresh');
  const command = `mkdir '${fresh.replace(/\\/g, '/')}'; echo x > '${fresh.replace(/\\/g, '/')}/f.txt'`;
  model.queue(
    { toolCalls: [{ name: 'bash', arguments: { command } }] },
    { toolCalls: [{ name: 'bash', arguments: { command } }] },
    { text: 'Done.' },
  );
  const { id } = await daemon.client.sessions.create({ app: 'fenced' });
  await daemon.client.sessions.post(id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Make the folder.' }],
  });
  const card = await until(
    () => daemon.client.asks.list(),
    (asks) => asks.some((a) => a.session === id),
    'the sandbox card',
  );
  await daemon.client.asks.answer(card.find((a) => a.session === id)!.id, {
    allow: true,
    option: 'yes',
  });
  await turnsDone(daemon, id);
  assert.equal(await readFile(join(fresh, 'f.txt'), 'utf8'), 'x\n');
});

test('with the fence, a yes for a new file lets the command create it, and nothing else in its folder', async (t) => {
  if (!needs(t, true)) return;
  await level('manual');
  const folder = join(daemon.scratch, 'fence-approve');
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'keep.txt'), 'kept');
  const target = `${folder.replace(/\\/g, '/')}`;
  model.queue(
    { toolCalls: [{ name: 'bash', arguments: { command: `printf a > '${target}/new.txt'` } }] },
    { toolCalls: [{ name: 'bash', arguments: { command: `printf a > '${target}/new.txt'` } }] },
    { toolCalls: [{ name: 'bash', arguments: { command: `printf b >> '${target}/keep.txt'` } }] },
    { text: 'Done.' },
  );
  const { id } = await daemon.client.sessions.create({ app: 'fenced' });
  await daemon.client.sessions.post(id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Write the file.' }],
  });
  const card = await until(
    () => daemon.client.asks.list(),
    (asks) => asks.some((a) => a.session === id),
    'the sandbox card',
  );
  const ask = card.find((a) => a.session === id)!;
  assert.deepEqual(ask.facts.paths, [join(folder, 'new.txt')]);
  await daemon.client.asks.answer(ask.id, { allow: true, option: 'yes' });
  const second = await until(
    () => daemon.client.asks.list(),
    (asks) => asks.some((a) => a.session === id),
    'the card for the file that was there before',
  );
  const other = second.find((a) => a.session === id)!;
  assert.deepEqual(other.facts.paths, [join(folder, 'keep.txt')]);
  await daemon.client.asks.answer(other.id, { allow: false });
  await turnsDone(daemon, id);
  assert.equal(await readFile(join(folder, 'new.txt'), 'utf8'), 'a', 'the rerun created the file');
  assert.equal(await readFile(join(folder, 'keep.txt'), 'utf8'), 'kept');
});
