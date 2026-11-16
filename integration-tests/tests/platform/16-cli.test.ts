/**
 * The `hearthscale` command, run from the built bundle against a daemon
 * on a scratch data root: the help and the unknown command; every client
 * command with what it prints and what it changes in the daemon; the
 * account commands against the closed account address; the commands
 * that run alone (`logs`, `pack`, `fsck`, `sandbox status`) and the
 * refusals of `publish`; and `stop`, after which the client commands find
 * no daemon.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { delimiter, dirname, join } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { createHash, randomBytes } from 'node:crypto';
import { startDaemon, startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { MANIFEST_API, chatApp, writeApp } from '../../lib/fixtures.ts';
import { requireFrom } from '../../lib/repo.ts';
import { authorityFile, discoveryFile, exited } from '../../lib/attach.ts';
import { runCli, startCli, type CliResult } from '../../lib/cli.ts';
import { connectorApp } from '../../lib/mcp.ts';
import { until } from '../../lib/sessions.ts';
import {
  PLATFORM_API,
  type AuthorityEntry,
  type ModelsAnswer,
} from '../../../packages/contract/src/index.ts';

const fflate = requireFrom('apps/desktop')('fflate') as {
  unzipSync(data: Uint8Array): Record<string, Uint8Array>;
};

const USAGE =
  'usage: hearthscale <serve [--data-root <dir>] [--port <n>] [--dev] | stop | doctor | authority | cards [<card> <option>|no] | model role <kind> [card] | model-api [on|off|new-token] | launch <tool> [--model <id>] [-- <arguments>] | level [app] [level] [--confirm] | account [link|unlink|cancel] | connector login <id> | app login <app> | chat <text> | dev [dir] | logs [app] | pack [dir] | publish [dir] | import <dir> | sandbox [status] | fsck | backup <file> | restore [--replace] <file> | pair [endpoint id] | unpair <device>>, or --on <device> <command>';

let daemon: Daemon;
let model: ScriptedModel;
let card: string;
/** Folders the commands write outside the scratch folder, removed at the end. */
const outside: string[] = [];

const cli = (args: string[], options: { input?: string; env?: Record<string, string> } = {}) =>
  runCli(args, { dataRoot: daemon.dataRoot, ...options });

/** The acts appended since a sequence number, but for the end of an
 *  attachment registered before it. A command a test stops without a
 *  detach, such as a follower it kills, ends on the daemon's clock: its
 *  attachment ends as `closed` once the grace after its stream closed
 *  runs out, which may fall inside a later command's acts. */
function actsAfter(seq: number): AuthorityEntry[] {
  const log = authorityFile(daemon.dataRoot);
  const earlier = new Set(
    log.flatMap((e) => (e.seq <= seq && e.type === 'surface.registered' ? [e.id] : [])),
  );
  return log.filter(
    (e) =>
      e.seq > seq && !(e.type === 'surface.detached' && e.reason === 'closed' && earlier.has(e.id)),
  );
}

function lastSeq(): number {
  return authorityFile(daemon.dataRoot).at(-1)?.seq ?? 0;
}

/** A client command registers one attachment without commands and
 *  detaches it when done; answers its id and the acts between. */
async function commandAttachment(seq: number): Promise<{ id: string; acts: AuthorityEntry[] }> {
  const acts = await until(
    () => actsAfter(seq),
    (list) => list.some((e) => e.type === 'surface.detached'),
    'the command detaching',
  );
  const first = acts[0];
  assert.ok(first?.type === 'surface.registered', 'the command registers first');
  assert.equal(first.commands, false, 'a CLI attachment offers no commands');
  assert.deepEqual(first.by, { kind: 'surface', id: first.id });
  const last = acts.at(-1);
  assert.ok(last?.type === 'surface.detached');
  assert.deepEqual(
    { id: last.id, reason: last.reason, by: last.by },
    { id: first.id, reason: 'detached', by: { kind: 'core' } },
    'and detaches itself at the end',
  );
  return { id: first.id, acts: acts.slice(1, -1) };
}

/** What a kind runs on, in the words the documentation gives. */
function choiceWords(models: ModelsAnswer, kind: string): string {
  const chosen = models.effective[kind]!;
  if (chosen.card === null) return `none, ${chosen.reason}`;
  const label = models.cards.find((c) => c.id === chosen.card)?.label ?? chosen.card;
  return chosen.source === 'recommended' ? `recommended (${label})` : label;
}

function lines(result: CliResult): string[] {
  return result.stdout.split('\n').filter(Boolean);
}

before(async () => {
  ({ daemon, model, card } = await startWithModel());
  await chatApp(daemon, 'clapp');
});

after(async () => {
  await daemon?.stop();
  for (const folder of outside) await rm(folder, { recursive: true, force: true });
});

test('--help, -h, help and no command print the usage and succeed', async () => {
  for (const args of [
    ['--help'],
    ['-h'],
    ['help'],
    [],
    ['doctor', '--help'],
    ['level', 'x', '-h'],
  ]) {
    const answer = await cli(args);
    assert.deepEqual(answer, { code: 0, stdout: `${USAGE}\n`, stderr: '' }, args.join(' '));
  }
});

test('an unknown command prints the usage and fails without reaching the daemon', async () => {
  const seq = lastSeq();
  const answer = await cli(['frobnicate', 'now']);
  assert.deepEqual(answer, { code: 1, stdout: `${USAGE}\n`, stderr: '' });
  assert.deepEqual(actsAfter(seq), [], 'no attachment was registered');
});

test('serve refuses a stray word and a port that is not one before it starts', async () => {
  const root = join(daemon.scratch, 'never-served');
  const cases: [string[], string][] = [
    [['serve', 'extra'], USAGE],
    [['serve', '--port', 'abc'], '--port abc is not a port'],
    [['serve', '--port', '70000'], '--port 70000 is not a port'],
    [['serve', '--port', '-1'], '--port -1 is not a port'],
    [['serve', '--data-root'], '--data-root needs a value'],
  ];
  for (const [args, message] of cases) {
    const answer = await runCli([...args], { dataRoot: root });
    assert.deepEqual(answer, { code: 1, stdout: '', stderr: `${message}\n` }, args.join(' '));
  }
  assert.equal(existsSync(root), false, 'nothing was created');
});

test('doctor prints the daemon and what it holds, in the documented lines', async () => {
  const seq = lastSeq();
  const answer = await cli(['doctor']);
  assert.equal(answer.code, 0, answer.stderr);
  assert.equal(answer.stderr, '');
  const { id } = await commandAttachment(seq);
  const hello = await daemon.client.hello();
  const models = await daemon.client.models.list();
  const apps = await daemon.client.apps.list();
  const environment = hello.environments[0]!;
  const e = environment.enforces;
  const expected = [
    `daemon ${daemon.url}: api ${PLATFORM_API}, seq ${hello.seq}, 0 running`,
    `fence: enforced, keychain blocked, port blocked, ${hello.sandbox.status}`,
    `attachment ${daemon.surfaceId}: commands true`,
    `attachment ${id}: commands false`,
    `environment process: files ${e.files}, network ${e.network}, children ${e.children}, listen ${e.listen}` +
      (e.reason ? `, ${e.reason}` : ''),
    ...apps.map((a) => `${a.id}@${a.manifest.version}: enabled, available`),
    ...models.providers.map(
      (p) =>
        `provider ${p.id}: ${p.kind}, ${p.status}, ${models.cards.filter((c) => c.provider === p.id).length} cards` +
        (p.message ? `, ${p.message}` : ''),
    ),
    ...Object.keys(models.effective).map((kind) => `${kind}: ${choiceWords(models, kind)}`),
  ];
  const out = lines(answer);
  assert.deepEqual(out.slice(0, -1), expected);
  // The Server keeps its folder in the product folder, wherever the
  // platform's data root is.
  const product =
    process.platform === 'win32'
      ? join(process.env.LOCALAPPDATA!, 'Hearthscale')
      : process.platform === 'darwin'
        ? join(homedir(), 'Library', 'Application Support', 'Hearthscale')
        : join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'hearthscale');
  const inference = join(product, 'inference', 'logs', 'hearthd.log');
  assert.match(
    out.at(-1)!,
    new RegExp(`^engine hearthd not answering \\(.+\\); log ${inference.replace(/\\/g, '\\\\')}$`),
  );
  assert.ok(!answer.stdout.includes('PROBLEM'), 'a data root in the temp folder is not synced');
});

test('doctor, level, model role and chat on a daemon with no model and a synced data root', async () => {
  const synced = await mkdtemp(join(tmpdir(), 'hs-it-OneDrive-'));
  const bare = await startDaemon({ dataRoot: join(synced, 'platform') });
  try {
    const run = (args: string[]) => runCli(args, { dataRoot: bare.dataRoot });
    const models = await bare.client.models.list();
    const chat = models.effective.chat;
    assert.ok(chat?.card === null, 'no chat model on this daemon');
    const doctor = await run(['doctor']);
    assert.equal(doctor.code, 1, 'a synced data root is a problem');
    const out = lines(doctor);
    assert.equal(out.at(-1), `PROBLEM the data root ${bare.dataRoot} sits inside a synced folder`);
    assert.ok(out.includes(`chat: none, ${chat.reason}`));
    const levels = await bare.client.levels.get();
    assert.ok(levels.autoUnavailable, 'Auto needs a utility model');
    assert.deepEqual(await run(['level']), {
      code: 0,
      stdout: `global: Supervised\nAuto is unavailable: ${levels.autoUnavailable}\n`,
      stderr: '',
    });
    assert.deepEqual(await run(['model', 'role', 'chat']), {
      code: 0,
      stdout: `chat: none, ${chat.reason}\n`,
      stderr: '',
    });
    assert.deepEqual(await run(['model', 'role', 'separation']), {
      code: 0,
      stdout: 'separation: none, no model answers as separation\n',
      stderr: '',
    });
    const said = await run(['chat', 'Hello?']);
    assert.deepEqual(said, { code: 1, stdout: '', stderr: `${chat.reason}\n` });
  } finally {
    await bare.stop();
    await rm(synced, { recursive: true, force: true });
  }
});

test('authority prints the log in words and follows new acts until it is stopped', async () => {
  const running = startCli(['authority'], { dataRoot: daemon.dataRoot });
  try {
    const log = authorityFile(daemon.dataRoot);
    const first = log[0]!;
    await running.waitFor(new RegExp(`^ {3}1 ${first.at} core minted a bootstrap token$`, 'm'));
    const registered = log[1]!;
    assert.ok(registered.type === 'surface.registered');
    await running.waitFor(
      new RegExp(
        `^ {3}2 ${registered.at} surface:${daemon.surfaceId} registered \\(commands true\\)$`,
        'm',
      ),
    );
    const linked = log.find((e) => e.type === 'app.dev-linked');
    assert.ok(linked?.type === 'app.dev-linked');
    const answered = log.find((e) => e.type === 'ask.answered');
    assert.ok(answered?.type === 'ask.answered');
    const printed = running.stdout();
    assert.ok(
      printed.includes(
        `${String(answered.seq).padStart(4)} ${answered.at} surface:${daemon.surfaceId} answered a developer link card: yes`,
      ),
      printed,
    );
    assert.ok(
      printed.includes(
        `${String(linked.seq).padStart(4)} ${linked.at} surface:${daemon.surfaceId} dev-linked clapp from ${linked.path}`,
      ),
    );
    const own = await until(
      () => authorityFile(daemon.dataRoot),
      (l) => l.some((e) => e.type === 'surface.registered' && !e.commands),
      "the command's registration",
    );
    const mine = own.filter((e) => e.type === 'surface.registered').at(-1)!;
    assert.ok(mine.type === 'surface.registered');
    await running.waitFor(
      new RegExp(
        `^ *${mine.seq} ${mine.at} surface:${mine.id} registered \\(commands false\\)$`,
        'm',
      ),
    );

    await daemon.client.levels.set('clapp', 'skip');
    const set = await until(
      () => authorityFile(daemon.dataRoot),
      (l) => l.some((e) => e.type === 'level.set' && e.app === 'clapp'),
      'the level act',
    );
    const act = set.filter((e) => e.type === 'level.set').at(-1)!;
    await running.waitFor(
      new RegExp(
        `^ *${act.seq} ${act.at} surface:${daemon.surfaceId} set the level of clapp to Full access$`,
        'm',
      ),
    );
    const printedLines = running.stdout().split('\n').filter(Boolean);
    assert.equal(printedLines.length, act.seq, 'one line per act, none twice');
    assert.ok(printedLines.every((l, i) => l.startsWith(`${String(i + 1).padStart(4)} `)));
    assert.equal(running.child.exitCode, null, 'it keeps following');
  } finally {
    await running.kill();
    await daemon.client.levels.set('clapp', null);
  }
});

test('model role shows what a kind runs on and sets a role', async () => {
  const models = await daemon.client.models.list();
  const chatCards = models.cards.filter((c) => c.kind === 'chat');
  assert.ok(chatCards.some((c) => c.id === card));
  const row = (c: (typeof chatCards)[number]) =>
    `  ${c.label} (${c.id}): ${[
      c.state,
      c.contextTokens ? `${c.contextTokens} tokens` : 'no window',
      ...(c.tools ? ['tools'] : []),
      ...(c.vision ? ['vision'] : []),
    ].join(', ')}`;
  const label = chatCards.find((c) => c.id === card)!.label;

  const seq = lastSeq();
  assert.deepEqual(await cli(['model', 'role', 'chat']), {
    code: 0,
    stdout: [`chat: ${label}`, ...chatCards.map(row)].join('\n') + '\n',
    stderr: '',
  });
  await commandAttachment(seq);
  assert.deepEqual(await cli(['model', 'role', 'utility']), {
    code: 0,
    stdout: [`utility: recommended (${label})`, ...chatCards.map(row)].join('\n') + '\n',
    stderr: '',
  });
  assert.deepEqual(await cli(['model', 'role', 'utility', card]), {
    code: 0,
    stdout: `utility: ${label}\n`,
    stderr: '',
  });
  assert.equal((await daemon.client.models.list()).roles.utility, card, 'the role is set');

  const refusal = await daemon.raw('PUT', '/models/roles/chat', { card: 'nobody/nothing' });
  assert.equal(refusal.status >= 400, true);
  const refused = await cli(['model', 'role', 'chat', 'nobody/nothing']);
  assert.deepEqual(refused, {
    code: 1,
    stdout: '',
    stderr: `${(refusal.body as { message: string }).message}\n`,
  });
  assert.equal((await daemon.client.models.list()).roles.chat, card, 'the role is unchanged');

  const seqBefore = lastSeq();
  assert.deepEqual(await cli(['model', 'role', 'Bogus']), {
    code: 1,
    stdout: '',
    stderr: 'no role "Bogus"; a role is utility or a kind word, such as chat\n',
  });
  for (const args of [['model'], ['model', 'role'], ['model', 'kinds', 'chat']]) {
    assert.deepEqual(
      await cli(args),
      { code: 1, stdout: '', stderr: 'usage: hearthscale model role <kind> [card]\n' },
      args.join(' '),
    );
  }
  assert.deepEqual(actsAfter(seqBefore), [], 'a refused word never reaches the daemon');
  await daemon.client.models.setRole('utility', null);
});

test('level shows and sets the permission levels', async () => {
  const run = async (args: string[], expected: Partial<CliResult>) => {
    const answer = await cli(args);
    assert.deepEqual(answer, { code: 0, stderr: '', ...expected } as CliResult, args.join(' '));
  };
  await run(['level'], { stdout: 'global: Supervised\n' });
  await run(['level', 'clapp'], { stdout: 'clapp: Supervised (the global level)\n' });

  const seq = lastSeq();
  await run(['level', 'clapp', 'full'], { stdout: 'clapp: Full access\n' });
  const { id, acts } = await commandAttachment(seq);
  assert.deepEqual(
    acts.map(({ seq: _s, at: _a, ...rest }) => rest),
    [
      {
        by: { kind: 'surface', id },
        type: 'level.set',
        app: 'clapp',
        level: 'skip',
        label: 'Full access',
      },
    ],
  );
  assert.equal((await daemon.client.levels.get()).apps.clapp, 'skip');
  await run(['level'], { stdout: 'global: Supervised\nclapp: Full access\n' });

  const record = await daemon.client.apps.get('clapp');
  const warning = await cli(['level', 'clapp', 'bypass']);
  assert.deepEqual(warning, {
    code: 1,
    stdout: `Bypass all permissions for ${record.manifest.name}?\n\n${record.manifest.name}'s agent runs every command, and ${record.manifest.name}'s backend every program, with no sandbox and no checks. They can read, change and delete any of your files, your browser profiles and saved passwords, and Hearthscale's own settings and permissions. A web page, a file or a message the agent reads can tell it to do harm, and nothing stops it. Use this only with an app and a model you trust.\n\nRun it again with --confirm to set it.\n`,
    stderr: '',
  });
  assert.equal(
    (await daemon.client.levels.get()).apps.clapp,
    'skip',
    'the warning changes nothing',
  );
  await run(['level', 'clapp', 'bypass', '--confirm'], {
    stdout: 'clapp: Bypass all permissions\n',
  });
  assert.equal((await daemon.client.levels.get()).apps.clapp, 'bypass');
  await run(['level', 'clapp', 'auto'], { stdout: 'clapp: Auto\n' });
  await run(['level', 'clapp', 'supervised'], { stdout: 'clapp: Supervised\n' });
  assert.equal((await daemon.client.levels.get()).apps.clapp, 'manual');
  await run(['level', 'clapp', 'global'], { stdout: 'clapp: Supervised (the global level)\n' });
  assert.deepEqual((await daemon.client.levels.get()).apps, {});

  const before = lastSeq();
  assert.deepEqual(await cli(['level', 'clapp', 'nope']), {
    code: 1,
    stdout: '',
    stderr: 'no level "nope"; one of supervised, auto, full, bypass, global\n',
  });
  assert.deepEqual(actsAfter(before), [], 'a wrong level never reaches the daemon');
  assert.deepEqual(await cli(['level', 'ghost', 'full']), {
    code: 1,
    stdout: '',
    stderr: 'no app "ghost"\n',
  });
});

test('account shows the link and fails in words against an account service that does not answer', async () => {
  assert.deepEqual(await cli(['account']), {
    code: 0,
    stdout: 'http://127.0.0.1:9: not linked\n',
    stderr: '',
  });
  const link = await cli(['account', 'link']);
  assert.equal(link.code, 1);
  assert.equal(link.stdout, '');
  assert.match(link.stderr, /^the account service did not answer: .+\n$/);
  const state = await daemon.client.account.state();
  assert.deepEqual(state, { linked: false, linking: null, origin: 'http://127.0.0.1:9' });
  assert.deepEqual(await cli(['account', 'cancel']), {
    code: 1,
    stdout: '',
    stderr: 'no link is in flight\n',
  });
  assert.deepEqual(await cli(['account', 'unlink']), {
    code: 1,
    stdout: '',
    stderr: 'this device is not linked\n',
  });
  const seq = lastSeq();
  assert.deepEqual(await cli(['account', 'bogus']), {
    code: 1,
    stdout: '',
    stderr: 'usage: hearthscale account [link | unlink | cancel]\n',
  });
  await commandAttachment(seq);
});

test('connector login names the daemon refusal and the usage', async () => {
  for (const args of [['connector'], ['connector', 'login'], ['connector', 'logout', 'x']]) {
    assert.deepEqual(
      await cli(args),
      { code: 1, stdout: '', stderr: 'usage: hearthscale connector login <id>\n' },
      args.join(' '),
    );
  }
  const refusal = await daemon.raw('POST', '/connectors/ghost/login', {
    redirectUri: 'http://127.0.0.1:1/callback',
  });
  assert.equal(refusal.status, 404);
  const seq = lastSeq();
  assert.deepEqual(await cli(['connector', 'login', 'ghost']), {
    code: 1,
    stdout: '',
    stderr: `${(refusal.body as { message: string }).message}\n`,
  });
  await commandAttachment(seq);
});

test('chat streams one completion on the chat card and starts no conversation', async () => {
  for (const args of [['chat'], ['chat', '   ']]) {
    assert.deepEqual(await cli(args), {
      code: 1,
      stdout: '',
      stderr: 'usage: hearthscale chat <text>\n',
    });
  }
  const sessions = await daemon.client.sessions.list();
  model.queue({
    reasoning: 'private reasoning words',
    text: 'Here is some help, streamed.',
    usage: { prompt: 21, completion: 7 },
  });
  const requests = model.requests.length;
  const answer = await cli(['chat', 'I', 'need', 'help', 'with', 'this']);
  assert.deepEqual(answer, {
    code: 0,
    stdout: 'Here is some help, streamed.\n(21 in, 7 out, end_turn)\n',
    stderr: '',
  });
  const sent = model.requests.slice(requests);
  assert.equal(sent.length, 1);
  assert.deepEqual(
    sent[0]!.messages.filter((m) => m.role === 'user'),
    [{ role: 'user', content: 'I need help with this' }],
    'the words are joined, "help" among them',
  );
  assert.deepEqual(await daemon.client.sessions.list(), sessions, 'no conversation is created');

  model.queue({ status: 400 });
  const failed = await cli(['chat', 'Fail please.']);
  assert.equal(failed.code, 1);
  assert.match(failed.stderr, /scripted status 400/);
});

test('dev builds a folder outside it, leaves the link card to a window when its input is not a terminal, and rebuilds on a change of the package only', async () => {
  const source = await writeApp(
    daemon,
    {
      id: 'devapp',
      name: 'Dev app',
      version: '1.0.0',
      description: 'An app linked by the dev command.',
      agent: { name: 'Dev agent', model: { kind: 'chat' }, prompt: ['prompt/system.md'] },
    },
    { 'prompt/system.md': 'The first prompt.', 'notes.txt': 'not part of the package' },
  );
  const seq = lastSeq();
  // Standard input is a pipe, as for a command an agent runs, and an
  // answer on it is no answer to the card.
  const running = startCli(['dev', source], { dataRoot: daemon.dataRoot, input: 'y\n' });
  try {
    const asked = await running.waitFor(
      /Link (.+) as an app on this daemon\? Answer its card in a window\.\n/,
    );
    const built = asked[1]!;
    outside.push(built);
    assert.equal(dirname(built), tmpdir(), 'the build lands in the temp folder');
    assert.match(built, /hearthscale-dev-[0-9a-f]{8}$/);
    const ask = (await daemon.client.asks.list()).find((a) => a.kind === 'app.dev');
    assert.deepEqual(ask?.facts, { path: built }, 'the card names the build folder');
    assert.deepEqual((await readdir(built)).sort(), ['app.json', 'prompt'], 'only the package');
    await new Promise((r) => setTimeout(r, 1_000));
    assert.ok(
      (await daemon.client.asks.list()).some((a) => a.id === ask!.id),
      'the card waits for a window',
    );
    await daemon.client.asks.answer(ask!.id, { allow: true, option: 'yes' });
    await running.waitFor(/linked devapp@1\.0\.0\+0 from .+\n/);
    await running.waitFor(/watching .+; press Ctrl-C to stop\n/);
    const out = running.stdout();
    assert.ok(out.includes(`linked devapp@1.0.0+0 from ${built}\n`));
    assert.ok(out.includes(`watching ${source}; press Ctrl-C to stop\n`));
    const record = await daemon.client.apps.get('devapp');
    assert.equal(record.state, 'enabled');
    assert.equal(record.dev, true);
    assert.equal(record.devPath, built);
    const acts = actsAfter(seq);
    const cliId = acts.find((e) => e.type === 'surface.registered')!;
    assert.ok(cliId.type === 'surface.registered');
    const answered = acts.find((e) => e.type === 'ask.answered');
    assert.ok(answered?.type === 'ask.answered');
    assert.notDeepEqual(
      answered.by,
      { kind: 'surface', id: cliId.id },
      'the command answered nothing',
    );
    assert.deepEqual(
      { kind: answered.kind, option: answered.option, allow: answered.allow },
      { kind: 'app.dev', option: 'yes', allow: true },
      'the window answered the card',
    );
    assert.ok(acts.some((e) => e.type === 'app.dev-linked' && e.path === built));

    await writeFile(join(source, 'prompt', 'system.md'), 'The second prompt.');
    await running.waitFor(/rebuilt\n/);
    const second = await until(
      () => daemon.client.apps.get('devapp'),
      (r) => r.revision !== record.revision,
      'the revision moving',
    );
    assert.equal(readFileSync(join(built, 'prompt', 'system.md'), 'utf8'), 'The second prompt.');
    await running.waitFor(/devapp: enabled\n/);

    // A file the package does not carry, the folders no package carries and
    // a file's times alone move nothing.
    const printed = running.stdout().length;
    await writeFile(join(source, 'notes.txt'), 'still not part of the package');
    await mkdir(join(source, '.git'), { recursive: true });
    await writeFile(join(source, '.git', 'index'), 'a commit');
    await mkdir(join(source, 'node_modules', 'left'), { recursive: true });
    await writeFile(join(source, 'node_modules', 'left', 'index.js'), 'module.exports = 1;');
    const later = new Date(Date.now() + 60_000);
    await utimes(join(source, 'prompt', 'system.md'), later, later);
    await new Promise((r) => setTimeout(r, 3_000));
    assert.equal(running.stdout().slice(printed), '', 'no rebuild was printed');
    assert.equal(
      (await daemon.client.apps.get('devapp')).revision,
      second.revision,
      'the daemon linked nothing again',
    );
  } finally {
    await running.kill();
  }

  // A path linked before links again without a card.
  const again = startCli(['dev', source], { dataRoot: daemon.dataRoot });
  try {
    await again.waitFor(/watching .+; press Ctrl-C to stop\n/);
    assert.ok(!again.stdout().includes('[y/N]'), 'no second card');
  } finally {
    await again.kill();
  }
});

test('dev refuses a folder whose app.json names no id, before it reaches the daemon', async () => {
  const empty = join(daemon.scratch, 'no-app');
  await mkdir(empty, { recursive: true });
  await writeFile(join(empty, 'app.json'), '{"name":"no id"}');
  const seq = lastSeq();
  assert.deepEqual(await runCli(['dev', empty], { dataRoot: daemon.dataRoot }), {
    code: 1,
    stdout: '',
    stderr: `${empty} holds no app.json with an id\n`,
  });
  assert.deepEqual(actsAfter(seq), []);
});

test('dev stops at an invalid app.json with the reason, as the workflow page says', async () => {
  const source = join(daemon.scratch, 'dev-invalid');
  await mkdir(source, { recursive: true });
  await writeFile(
    join(source, 'app.json'),
    JSON.stringify({
      id: 'dev-invalid',
      name: 'Invalid',
      version: '1.0.0',
      api: 2,
      description: 'Built for an earlier api.',
    }),
  );
  // The build folder the command prepares, keyed by the project path.
  outside.push(
    join(
      tmpdir(),
      `hearthscale-dev-${createHash('sha256').update(source.toLowerCase()).digest('hex').slice(0, 8)}`,
    ),
  );
  const running = startCli(['dev', source], { dataRoot: daemon.dataRoot });
  try {
    await until(
      () => running.stderr(),
      (text) => text.includes('\n'),
      'the reason being printed',
    );
    assert.equal(
      running.stderr(),
      `app.json: "api" must be ${MANIFEST_API}, the api of this Hearthscale; an app built for an earlier api has to be rebuilt, and one built for a later api needs a newer Hearthscale\n`,
    );
    const code = await exited(running.child, 15_000).catch(() => 'still running');
    assert.equal(code, 1, 'the command stops');
  } finally {
    await running.kill();
  }
});

test('dev ends when the window refuses the link card, and the end of its input answers nothing', async () => {
  const source = await writeApp(daemon, {
    id: 'devno',
    name: 'Dev no',
    version: '1.0.0',
    description: 'An app the person does not link.',
  });
  const refused = startCli(['dev', source], { dataRoot: daemon.dataRoot, input: '' });
  try {
    const asked = await refused.waitFor(
      /Link (.+) as an app on this daemon\? Answer its card in a window\.\n/,
    );
    outside.push(asked[1]!);
    await new Promise((r) => setTimeout(r, 1_000));
    const card = (await daemon.client.asks.list()).find(
      (a) => a.kind === 'app.dev' && a.facts.path === asked[1],
    );
    assert.ok(card, 'the closed input left the card open');
    await daemon.client.asks.answer(card.id, { allow: false });
    await until(
      () => refused.stderr(),
      (text) => text.length > 0,
      'the refusal being printed',
    );
    assert.equal(refused.stderr(), 'the daemon refused the link: the dev-link was not allowed\n');
    assert.ok(!(await daemon.client.apps.list()).some((a) => a.id === 'devno'), 'not linked');
    const code = await exited(refused.child, 15_000).catch(() => 'still running');
    assert.equal(code, 1, 'the command ends with the refusal');
  } finally {
    await refused.kill();
  }
});

test('logs prints the log, follows it, and narrows to one app', async () => {
  const all = startCli(['logs'], { dataRoot: daemon.dataRoot });
  const one = startCli(['logs', 'clapp'], { dataRoot: daemon.dataRoot });
  try {
    const instance = (await daemon.client.hello()).instanceId;
    await all.waitFor(
      new RegExp(`INFO  \\[boot\\] listening on 127\\.0\\.0\\.1:${daemon.port} as ${instance}\\n`),
    );
    const bogus = randomBytes(32).toString('hex');
    const hashed = createHash('sha256').update(bogus).digest('hex').slice(0, 8);
    await daemon.raw('GET', '/levels', undefined, bogus);
    await all.waitFor(
      new RegExp(
        `WARN  \\[auth\\] unauthorized: a token with the hash ${hashed}… names no live attachment\\n`,
      ),
    );
    await daemon.client.apps.disable('clapp');
    await daemon.client.apps.enable(await daemon.client.apps.get('clapp'));
    await one.waitFor(/INFO {2}\[app:clapp\] enabled\n/);
    await new Promise((r) => setTimeout(r, 1_500));
    const narrowed = one.stdout().split('\n').filter(Boolean);
    assert.ok(narrowed.length > 0);
    assert.ok(
      narrowed.every((l) => l.includes('[app:clapp]')),
      narrowed.join('\n'),
    );
    for (const line of all.stdout().split('\n').filter(Boolean)) {
      assert.match(line, /^\d{4}-\d\d-\d\dT[\d:.]+Z (INFO |WARN |ERROR) \[[^\]]+\] /);
    }
    assert.equal(all.child.exitCode, null, 'it keeps following');
  } finally {
    await all.kill();
    await one.kill();
  }
});

test('pack writes the release zip of an app with its tag and facts, its backend bundled into one module', async () => {
  const source = await writeApp(
    daemon,
    {
      id: 'packme',
      name: 'Pack me',
      version: '1.2.0',
      description: 'A plugin that packs.',
      environment: { kind: 'process', network: ['api.example.com'] },
      uses: ['notifications'],
      tools: [
        {
          name: 'greet',
          title: 'Greet',
          description: 'Greets.',
          input: { type: 'object', properties: {} },
          mutating: false,
          outbound: true,
        },
      ],
      capabilities: { tools: ['greet'] },
    },
    {
      'backend.js':
        "const own = require('./own.js');\nmodule.exports = { tools: { greet: () => own } };\n",
      'own.js': "module.exports = 'hello from a second file';\n",
      'README.md': 'Not in the zip.',
    },
  );
  const builds = async () =>
    (await readdir(tmpdir())).filter((n) => n.startsWith('hearthscale-pack-')).sort();
  const buildsBefore = await builds();
  const answer = await runCli(['pack', source], { dataRoot: daemon.dataRoot });
  const zip = join(dirname(source), 'packme-1.2.0.zip');
  assert.deepEqual(answer, {
    code: 0,
    stdout: [
      `packed 2 files into ${zip}`,
      'release tag: 1.2.0',
      'facts the listing publishes:',
      '  capability:tool:greet',
      '  environment:process',
      '  network:api.example.com',
      '  tool:greet:outbound',
      '  uses:notifications',
      '',
    ].join('\n'),
    stderr: '',
  });
  const files = fflate.unzipSync(readFileSync(zip));
  assert.deepEqual(Object.keys(files).sort(), ['app.json', 'backend.js']);
  const bundle = Buffer.from(files['backend.js']!).toString('utf8');
  assert.match(bundle, /export default /, 'the backend is one ES module');
  assert.match(bundle, /hello from a second file/, 'what it requires is bundled into it');
  assert.equal(
    Buffer.from(files['app.json']!).toString('utf8'),
    readFileSync(join(source, 'app.json'), 'utf8'),
  );
  assert.deepEqual(await builds(), buildsBefore, 'the build folder in the temp folder is gone');
  assert.deepEqual(
    (await readdir(source)).sort(),
    ['README.md', 'app.json', 'backend.js', 'own.js'],
    'nothing is built inside the project folder',
  );
});

test('pack refuses what does not pack, in words', async () => {
  const base = join(daemon.scratch, 'pack-cases');
  const write = async (folder: string, files: Record<string, string>) => {
    for (const [name, text] of Object.entries(files)) {
      await mkdir(dirname(join(base, folder, name)), { recursive: true });
      await writeFile(join(base, folder, name), text);
    }
    return join(base, folder);
  };
  const app = (id: string, version: string, extra: Record<string, unknown> = {}) =>
    JSON.stringify({
      id,
      name: id,
      version,
      api: MANIFEST_API,
      description: `The ${id} app.`,
      ...extra,
    });

  const builds = async () =>
    (await readdir(tmpdir())).filter((n) => n.startsWith('hearthscale-pack-')).sort();
  const buildsBefore = await builds();
  // The build folders these packs may prepare, keyed by the project path.
  for (const folder of ['old-api', 'iconless', 'node-builtin']) {
    const key = createHash('sha256')
      .update(join(base, folder).toLowerCase())
      .digest('hex')
      .slice(0, 8);
    outside.push(join(tmpdir(), `hearthscale-pack-${key}`));
  }

  const empty = await write('empty', { 'README.md': 'nothing to pack' });
  assert.deepEqual(await runCli(['pack', empty], { dataRoot: daemon.dataRoot }), {
    code: 1,
    stdout: '',
    stderr: `${empty} holds no app.json, no manifest.json, and no folder with one\n`,
  });

  const oldApi = await write('old-api', { 'app.json': app('old-api', '1.0.0', { api: 2 }) });
  const old = await runCli(['pack', oldApi], { dataRoot: daemon.dataRoot });
  assert.equal(old.code, 1);
  assert.equal(
    old.stderr,
    `app.json: "api" must be ${MANIFEST_API}, the api of this Hearthscale; an app built for an earlier api has to be rebuilt, and one built for a later api needs a newer Hearthscale\n`,
  );

  const iconless = await write('iconless', {
    'app.json': app('iconless', '1.0.0', { icon: 'icon.svg' }),
  });
  const noIcon = await runCli(['pack', iconless], { dataRoot: daemon.dataRoot });
  assert.equal(noIcon.code, 1);
  assert.match(
    noIcon.stderr,
    new RegExp(`^${iconless.replace(/\\/g, '\\\\')} does not pack:\\n {2}.*icon\\.svg`),
  );

  // A backend runs with no Node built-ins, so one it imports fails the
  // build.
  const builtin = await write('node-builtin', {
    'app.json': app('node-builtin', '1.0.0', { environment: { kind: 'process' } }),
    'backend.js': "const fs = require('node:fs');\nmodule.exports = { tools: {} };\n",
  });
  const noBuiltin = await runCli(['pack', builtin], { dataRoot: daemon.dataRoot });
  assert.equal(noBuiltin.code, 1);
  assert.match(noBuiltin.stderr, /Could not resolve "node:fs"/);

  const mixed = await write('mixed', {
    'one/app.json': app('one', '1.0.0'),
    'plugins/two/app.json': app('two', '2.0.0'),
  });
  assert.deepEqual(await runCli(['pack', mixed], { dataRoot: daemon.dataRoot }), {
    code: 1,
    stdout: '',
    stderr: 'the packages carry different versions (1.0.0, 2.0.0); one release has one tag\n',
  });

  const theme = await write('bad-theme', {
    'manifest.json': JSON.stringify({
      id: 'bad-theme',
      name: 'Bad',
      version: '1.0.0',
      description: 'Bad.',
    }),
    'theme.css': '@import "base.css";\n',
  });
  assert.deepEqual(await runCli(['pack', theme], { dataRoot: daemon.dataRoot }), {
    code: 1,
    stdout: '',
    stderr:
      'the theme does not pass the lint:\n  theme.css:1: @import — a theme reads nothing off the network\n',
  });

  const connector = await write('lost-entry', {
    'app.json': JSON.stringify(
      connectorApp({
        id: 'lost-entry',
        name: 'Lost',
        description: 'Its entry is missing.',
        version: '1.0.0',
        entry: 'server.mjs',
      }),
    ),
  });
  assert.deepEqual(await runCli(['pack', connector], { dataRoot: daemon.dataRoot }), {
    code: 1,
    stdout: '',
    stderr: `${connector} does not pack:\n  "mcp" names server.mjs, which is not in the package\n`,
  });
  const zips = (await readdir(base, { recursive: true })).filter((n) => String(n).endsWith('.zip'));
  assert.deepEqual(zips, [], 'a refused pack writes no zip');
  assert.deepEqual(
    await builds(),
    buildsBefore,
    'a refused pack leaves no build folder in the temp folder',
  );
});

test('pack packs a theme, a connector and a folder of packages under one tag', async () => {
  const base = join(daemon.scratch, 'pack-many');
  const put = async (name: string, text: string) => {
    await mkdir(dirname(join(base, name)), { recursive: true });
    await writeFile(join(base, name), text);
  };
  await put(
    'soft/manifest.json',
    JSON.stringify({ id: 'soft', name: 'Soft', version: '2.0.0', description: 'Soft corners.' }),
  );
  await put('soft/theme.css', ':root { --hs-radius: 12px; }\n');
  await put('soft/icons/mark.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
  await put('soft/notes.txt', 'not part of a theme');
  const theme = await runCli(['pack', join(base, 'soft')], { dataRoot: daemon.dataRoot });
  assert.deepEqual(theme, {
    code: 0,
    stdout: `packed 3 files into ${join(base, 'soft-2.0.0.zip')}\nrelease tag: 2.0.0\n`,
    stderr: '',
  });
  assert.deepEqual(
    Object.keys(fflate.unzipSync(readFileSync(join(base, 'soft-2.0.0.zip')))).sort(),
    ['icons/mark.svg', 'manifest.json', 'theme.css'],
  );

  await put(
    'repo/connectors/finder/app.json',
    JSON.stringify(
      connectorApp({
        id: 'finder',
        name: 'Finder',
        description: 'Finds things.',
        version: '3.0.0',
        entry: 'server.mjs',
      }),
    ),
  );
  await put('repo/connectors/finder/server.mjs', 'export {};\n');
  await put('repo/connectors/finder/node_modules/dep/index.js', 'module.exports = 1;\n');
  await put(
    'repo/notes/app.json',
    JSON.stringify({
      id: 'notes',
      name: 'Notes',
      version: '3.0.0',
      api: MANIFEST_API,
      description: 'Notes.',
    }),
  );
  await put('repo/notes/icon.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>\n');
  await put('repo/.hidden/app.json', '{}');
  const repo = join(base, 'repo');
  const many = await runCli(['pack', repo], { dataRoot: daemon.dataRoot });
  assert.equal(many.code, 0, many.stderr);
  assert.ok(many.stdout.includes(`packed 2 files into ${join(repo, 'notes-3.0.0.zip')}\n`));
  assert.ok(many.stdout.includes(`packed 2 files into ${join(repo, 'finder-3.0.0.zip')}\n`));
  assert.equal(many.stdout.match(/release tag: 3\.0\.0\n/g)?.length, 2);
  assert.deepEqual(
    Object.keys(fflate.unzipSync(readFileSync(join(repo, 'finder-3.0.0.zip')))).sort(),
    ['app.json', 'server.mjs'],
    'a connector zip leaves node_modules out',
  );
  assert.deepEqual(
    (await readdir(repo)).filter((n) => n.endsWith('.zip')).sort(),
    ['finder-3.0.0.zip', 'notes-3.0.0.zip'],
    'one zip per package, in the folder passed, none for a hidden folder',
  );
});

test('publish refuses without the GitHub CLI, outside a repository, with changes, and on an existing tag', async () => {
  const bin = join(daemon.scratch, 'bin');
  const empty = join(daemon.scratch, 'empty-bin');
  await mkdir(bin, { recursive: true });
  await mkdir(empty, { recursive: true });
  // A stand-in `gh` that answers `--version`; publish never gets further.
  const exe = process.platform === 'win32' ? '.exe' : '';
  copyFileSync(process.execPath, join(bin, `gh${exe}`));
  const gitDir = (process.env.PATH ?? '')
    .split(delimiter)
    .find((d) => d && existsSync(join(d, `git${exe}`)));
  assert.ok(gitDir, 'git is on the PATH');
  const path = [bin, gitDir].join(delimiter);
  const source = await writeApp(daemon, {
    id: 'pubapp',
    name: 'Pub app',
    version: '1.0.0',
    description: 'An app to publish.',
  });
  const publish = (env: Record<string, string>) =>
    runCli(['publish', source], { dataRoot: daemon.dataRoot, env });

  assert.deepEqual(await publish({ PATH: empty, Path: empty }), {
    code: 1,
    stdout: '',
    stderr: 'publishing needs the GitHub CLI: install gh and run `gh auth login` first\n',
  });

  const outsideRepo = await publish({ PATH: path, Path: path });
  assert.equal(outsideRepo.code, 1);
  assert.match(
    outsideRepo.stderr,
    /^Command failed: git rev-parse --show-toplevel\n.*not a git repository/s,
  );

  const git = (...args: string[]) =>
    execFileSync(
      join(gitDir, `git${exe}`),
      ['-c', 'user.name=Test', '-c', 'user.email=t@example.com', ...args],
      {
        cwd: source,
        encoding: 'utf8',
      },
    );
  git('init', '-q');
  const dirty = await publish({ PATH: path, Path: path });
  assert.deepEqual(dirty, {
    code: 1,
    stdout: '',
    stderr: 'the repository has uncommitted changes; commit them first:\n?? app.json\n',
  });

  git('add', '.');
  git('commit', '-q', '-m', 'first');
  git('tag', '1.0.0');
  const tagged = await publish({ PATH: path, Path: path });
  assert.equal(tagged.code, 1);
  assert.equal(tagged.stderr, 'the tag 1.0.0 exists; raise the version in the manifest\n');
  assert.ok(tagged.stdout.includes('release tag: 1.0.0\n'), 'it packed before it checked the tag');
  assert.equal(git('status', '--porcelain'), '', 'the zip landed outside the repository');
  assert.equal(git('tag', '--list'), '1.0.0\n', 'no tag was added');
  assert.equal(git('remote'), '', 'and nothing could have been pushed');
});

test('sandbox status reads the running daemon, and refuses a wrong word', async () => {
  const hello = await daemon.client.hello();
  for (const args of [['sandbox', 'status'], ['sandbox']]) {
    const seq = lastSeq();
    assert.deepEqual(await cli(args), {
      code: 0,
      stdout: `keychain try: blocked, port try: blocked\n${hello.sandbox.status}\n`,
      stderr: '',
    });
    const { acts } = await commandAttachment(seq);
    assert.deepEqual(acts, [], 'reading the report changes nothing');
  }
  assert.deepEqual(await cli(['sandbox', 'open']), {
    code: 1,
    stdout: '',
    stderr: 'usage: hearthscale sandbox [status]\n',
  });
});

test('stop closes the daemon; then the client commands find none and the commands that run alone still work', async () => {
  const running = (await daemon.client.hello()).sandbox;
  assert.deepEqual(await cli(['stop']), { code: 0, stdout: 'the daemon is closing\n', stderr: '' });
  assert.equal(await exited(daemon.process), 0);
  assert.equal(discoveryFile(daemon.dataRoot), null, 'the discovery file is gone');
  const none = `no daemon is running on ${daemon.dataRoot}; start one with \`hearthscale serve\`\n`;
  for (const args of [
    ['stop'],
    ['doctor'],
    ['authority'],
    ['level'],
    ['model', 'role', 'chat'],
    ['account'],
    ['chat', 'hello'],
    ['connector', 'login', 'x'],
  ]) {
    assert.deepEqual(await cli(args), { code: 1, stdout: '', stderr: none }, args.join(' '));
  }

  const fsck = await cli(['fsck']);
  assert.equal(fsck.code, 0, fsck.stdout);
  assert.match(
    fsck.stdout,
    /^fsck: \d+ sessions, \d+ entries, 0 assets, root .+\nREPAIRED index\.db rebuilt for \d+ sessions\nclean\n$/,
  );

  const logs = startCli(['logs'], { dataRoot: daemon.dataRoot });
  try {
    await logs.waitFor(/INFO {2}\[boot\] closing\n/);
    assert.equal(logs.child.exitCode, null, 'it follows with no daemon');
  } finally {
    await logs.kill();
  }

  // Alone, the probe stands a listener of its own in for the platform
  // port, so it reports what the running daemon reported.
  const alone = await cli(['sandbox', 'status'], {});
  assert.deepEqual(alone, {
    code: running.enforced ? 0 : 1,
    stdout: `keychain try: ${running.tries.keychain}, port try: ${running.tries.port}\n${running.status}\n`,
    stderr: '',
  });
  assert.equal(discoveryFile(daemon.dataRoot), null);
});
