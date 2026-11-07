/**
 * What apps hand one another: the events an app offers in
 * `capabilities.events`, published under the offer's schema, size and
 * rate to every switched-on app whose `event` trigger names them, starting
 * a stopped backend, and found by a search of the catalogue; the skills an
 * app adds and removes while it runs, with the names no skill takes; the
 * context a view aims at its own chat slot; and files and assets a view
 * hands another app's view, a granted file through a grant tied to the
 * giver's, checked on each read and ending with it, also after a restart.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, symlink, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startDaemon, startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ChatRequest, ScriptedModel } from '../../lib/model.ts';
import { PAGE_SURFACE, chatApp, linkApp, withPage, writeApp } from '../../lib/fixtures.ts';
import { BRIDGE, runSession, textOf, until } from '../../lib/extensions.ts';
import { authorityMark, authoritySince } from '../../lib/attach.ts';
import { ofType, pathHash, refused } from '../../lib/sessions.ts';
import { hostView, isRefusal, startSession, systemOf } from '../../lib/workspace.ts';
import { heard, heardAfter, hearing } from '../../lib/triggers.ts';
import type {
  AppSkill,
  ChipSlot,
  FileOpened,
  Grant,
  SkillRow,
  UserPart,
} from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;
let dataRoot = '';
/** The folder the person gave the giver app to read. */
let shared = '';
let report = '';
let notes = '';
/** A folder no app is given. */
let elsewhere = '';

const STEPS = {
  name: 'steps',
  title: 'Steps',
  description: 'Runs the steps it is given.',
  input: {
    type: 'object',
    properties: { steps: { type: 'array', items: { type: 'object' } } },
    required: ['steps'],
  },
  mutating: false,
  outbound: false,
};

const NOTE_SAVED = {
  name: 'note-saved',
  description: 'Fires when the person saves a note.',
  data: {
    type: 'object',
    properties: { id: { type: 'string' }, title: { type: 'string' } },
    required: ['id', 'title'],
    additionalProperties: false,
  },
};

/** The view of the taker app that opens text and pictures. */
const VIEWER = {
  id: 'viewer',
  kind: 'view',
  title: 'Viewer',
  entry: 'views/viewer.js',
  placements: ['tab'],
  opens: ['.txt', '.png'],
};

/** A backend that logs each fire of its triggers and answers each step's
 *  value or its failure in words. */
const backendOf = (names: string[]) => `'use strict';
let ctx;
const attempt = async (fn) => {
  try {
    return { ok: (await fn()) ?? null };
  } catch (e) {
    return { error: e.message };
  }
};
const run = (s) => {
  switch (s.op) {
    case 'publish':
      return ctx.events.publish(s.event, s.data);
    case 'burst':
      return Promise.all(s.data.map((data) => attempt(() => ctx.events.publish(s.event, data))));
    case 'search':
      return ctx.capabilities.search(s.queries);
    case 'add':
      return ctx.skills.add(s.skill);
    case 'remove':
      return ctx.skills.remove(s.name);
    case 'skills':
      return ctx.skills.list();
    case 'put':
      return ctx.assets.put(new TextEncoder().encode(s.text), s.mediaType, s.name);
    case 'mkdir':
      return ctx.fs.mkdir(s.at);
    case 'writeBytes':
      return ctx.fs.writeBytes(s.at, new Uint8Array(s.bytes));
    case 'read':
      return ctx.fs.read(s.at);
    case 'show':
      return ctx.surfaces.show(s.surface, s.options);
    case 'look': {
      const refusal = (fn) => fn().then(
        () => null,
        (e) => e.message,
      );
      return Promise.all([
        refusal(() => ctx.events.emit({ name: 'look', data: null })),
        refusal(() => ctx.events.publish('unknown', null)),
        refusal(() => ctx.skills.list()),
      ]).then(([emit, publish, skills]) => ({ emit, publish, skills }));
    }
    default:
      throw new Error('no step ' + s.op);
  }
};
module.exports = {
  activate(context) {
    ctx = context;
    ${hearing(names)}
  },
  tools: {
    async steps(input) {
      const results = [];
      for (const s of input.steps) results.push(await attempt(() => run(s)));
      return { results };
    },
  },
};
`;

/** Links an app with a backend that runs steps and hears `heardNames`. */
async function stepsApp(
  id: string,
  name: string,
  fields: Record<string, unknown> = {},
  files: Record<string, string> = {},
  heardNames: string[] = [],
): Promise<void> {
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id,
        name,
        version: '1.0.0',
        description: `${name}, an app that works with other apps.`,
        environment: { kind: 'process' },
        tools: [STEPS],
        capabilities: { tools: ['steps'] },
        ...fields,
      },
      { 'backend.js': backendOf(heardNames), ...files },
    ),
  );
}

const agentOf = (name: string) => ({
  name,
  model: { kind: 'chat', tools: true },
  prompt: ['prompt.md'],
  tools: ['steps'],
});

before(async () => {
  ({ daemon, model } = await startWithModel());
  dataRoot = daemon.dataRoot;
  shared = join(daemon.scratch, 'shared');
  elsewhere = join(daemon.scratch, 'elsewhere');
  report = join(shared, 'report.txt');
  notes = join(shared, 'sub', 'notes.txt');
  await mkdir(join(shared, 'sub'), { recursive: true });
  await mkdir(elsewhere, { recursive: true });
  await writeFile(report, 'Quarterly numbers');
  await writeFile(notes, 'Inner notes');
  await writeFile(join(shared, 'brief.pdf'), 'Not a PDF a viewer opens');
  await writeFile(join(daemon.scratch, 'loose.txt'), 'Nobody gave this');

  await stepsApp('notes', 'Notes', { capabilities: { tools: ['steps'], events: [NOTE_SAVED] } });
  await stepsApp(
    'indexer',
    'Indexer',
    {
      uses: ['catalogue'],
      triggers: [{ name: 'saved', kind: 'event', app: 'notes', event: 'note-saved' }],
    },
    {},
    ['saved'],
  );
  await stepsApp(
    'mirror',
    'Mirror',
    { triggers: [{ name: 'copied', kind: 'event', app: 'notes', event: 'note-saved' }] },
    {},
    ['copied'],
  );
  await chatApp(daemon, 'agentic', { tools: BRIDGE });
  await stepsApp('recipes', 'Recipes', { agent: agentOf('Cook') }, { 'prompt.md': 'You cook.' });
  const page = withPage();
  await chatApp(daemon, 'writer', {}, page.fields, page.files);
  await chatApp(daemon, 'other', {}, page.fields, page.files);
  await stepsApp(
    'giver',
    'Giver',
    { uses: ['surfaces.open'], agent: agentOf('Giver'), surfaces: [PAGE_SURFACE] },
    { 'prompt.md': 'You hand files on.', 'views/page.js': 'export {};\n' },
  );
  await stepsApp('taker', 'Taker', { surfaces: [VIEWER] }, { 'views/viewer.js': 'export {};\n' });
  await stepsApp(
    'bystander',
    'Bystander',
    { surfaces: [PAGE_SURFACE] },
    { 'views/page.js': 'export {};\n' },
  );
  await daemon.client.grants.add(giverGrant());
});

after(async () => {
  await daemon?.stop();
});

// ---- Helpers ---------------------------------------------------------------

type Outcome = { ok?: unknown; error?: string };
type Step = Record<string, unknown>;

/** Runs steps through an app's tool, from the window. */
async function steps(app: string, list: Step[]): Promise<Outcome[]> {
  const answer = await daemon.client.capabilities.call(app, `${app}_steps`, { steps: list });
  return (answer.structured as { results: Outcome[] }).results;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const count = (app: string, name: string) => heard(daemon, app, name).length;
const environmentHost = async (app: string) => (await daemon.client.apps.environment(app)).host;

/** Switches an app off and on, which leaves its backend stopped. */
async function restartApp(app: string): Promise<void> {
  await daemon.client.apps.disable(app);
  await daemon.client.apps.enable(await daemon.client.apps.get(app));
  assert.equal(await environmentHost(app), undefined, `${app}'s backend is stopped`);
}

// ---- Event topics --------------------------------------------------------------

test('an app that offers events publishes them without any uses entry, and one that offers none is refused in words', async () => {
  assert.deepEqual(await steps('notes', [{ op: 'look' }]), [
    {
      ok: {
        emit: 'capability.denied: the manifest does not use "events"',
        publish: 'Notes offers no event "unknown"',
        skills: 'capability.denied: the manifest declares no agent to carry skills',
      },
    },
  ]);
  assert.deepEqual(await steps('indexer', [{ op: 'look' }]), [
    {
      ok: {
        emit: 'capability.denied: the manifest does not use "events"',
        publish: 'capability.denied: the manifest offers no event in "capabilities.events"',
        skills: 'capability.denied: the manifest declares no agent to carry skills',
      },
    },
  ]);
});

test('a published event reaches every switched-on app whose event trigger names it, and starts a stopped backend', async () => {
  for (const app of ['indexer', 'mirror']) await restartApp(app);
  const from = { indexer: count('indexer', 'saved'), mirror: count('mirror', 'copied') };
  assert.deepEqual(
    await steps('notes', [
      { op: 'publish', event: 'note-saved', data: { id: 'n1', title: 'Plan' } },
    ]),
    [{ ok: null }],
  );
  const fire = { app: 'notes', event: 'note-saved', data: { id: 'n1', title: 'Plan' } };
  const [indexed] = await heardAfter(daemon, 'indexer', 'saved', from.indexer, 1);
  assert.deepEqual([indexed!.kind, indexed!.data], ['event', fire]);
  const [mirrored] = await heardAfter(daemon, 'mirror', 'copied', from.mirror, 1);
  assert.deepEqual([mirrored!.kind, mirrored!.data], ['event', fire]);
  assert.ok(await environmentHost('indexer'), 'the event started the indexer’s backend');
  assert.ok(await environmentHost('mirror'), 'the event started the mirror’s backend');
});

test('publish holds the data to the offer’s schema and size, and an app to 50 events a second, sending nothing it refuses', async () => {
  const from = count('indexer', 'saved');
  const [missing, wrongType, extra, unknown, large] = await steps('notes', [
    { op: 'publish', event: 'note-saved', data: { id: 'n2' } },
    { op: 'publish', event: 'note-saved', data: { id: 5, title: 'Five' } },
    { op: 'publish', event: 'note-saved', data: { id: 'n3', title: 'Three', colour: 'red' } },
    { op: 'publish', event: 'note-gone', data: { id: 'n4', title: 'Gone' } },
    { op: 'publish', event: 'note-saved', data: { id: 'n5', title: 'x'.repeat(70_000) } },
  ]);
  assert.match(missing!.error ?? '', /^the data .*title/);
  assert.match(wrongType!.error ?? '', /^the field "id" of the data /);
  assert.match(extra!.error ?? '', /^the data .*\(colour\)$/);
  assert.deepEqual(unknown, { error: 'Notes offers no event "note-gone"' });
  assert.deepEqual(large, { error: 'an event carries at most 64 KiB of data' });

  await sleep(1_100);
  assert.equal(count('indexer', 'saved'), from, 'no refused event reached a subscriber');
  const burst = Array.from({ length: 60 }, (_, i) => ({ id: `b${i}`, title: `Burst ${i}` }));
  const [answer] = await steps('notes', [{ op: 'burst', event: 'note-saved', data: burst }]);
  const outcomes = answer!.ok as Outcome[];
  const sent = burst.filter((_, i) => outcomes[i]!.error === undefined).map((d) => d.id);
  assert.equal(sent.length, 50, 'fifty of the burst are sent');
  assert.deepEqual(
    outcomes.filter((o) => o.error !== undefined).map((o) => o.error),
    Array.from({ length: 10 }, () => 'an app publishes at most 50 events a second'),
  );
  const got = await heardAfter(daemon, 'indexer', 'saved', from, 50, 1_500);
  assert.deepEqual(
    got.map((h) => (h.data as { data: { id: string } }).data.id).sort(),
    [...sent].sort(),
    'the subscriber heard exactly the events that were sent',
  );
});

test('an app switched off hears nothing of an event, and hears the next once it is on again', async () => {
  await daemon.client.apps.disable('mirror');
  const from = { indexer: count('indexer', 'saved'), mirror: count('mirror', 'copied') };
  await steps('notes', [
    { op: 'publish', event: 'note-saved', data: { id: 'n6', title: 'While off' } },
  ]);
  await heardAfter(daemon, 'indexer', 'saved', from.indexer, 1, 1_000);
  assert.equal(count('mirror', 'copied'), from.mirror, 'a switched-off app hears nothing');

  await daemon.client.apps.enable(await daemon.client.apps.get('mirror'));
  await steps('notes', [
    { op: 'publish', event: 'note-saved', data: { id: 'n7', title: 'On again' } },
  ]);
  const heardNow = await heardAfter(daemon, 'mirror', 'copied', from.mirror, 1);
  assert.deepEqual(
    heardNow.map((h) => (h.data as { data: { id: string } }).data.id),
    ['n7'],
    'the event published while it was off is not delivered later',
  );
});

test('a search of the catalogue finds an offered event with the trigger that hears it, for a backend and for an agent', async () => {
  const trigger = '{"kind":"event","name":"note-saved","app":"notes","event":"note-saved"}';
  const [found] = await steps('indexer', [{ op: 'search', queries: ['note saved'] }]);
  const text = found!.ok as string;
  assert.ok(
    text.includes('The event note-saved of Notes: Fires when the person saves a note. Its data: '),
    text,
  );
  assert.ok(
    text.includes(` An app receives it by declaring the trigger ${trigger} in the app manifest.`),
    text,
  );

  const listed = (await daemon.client.capabilities.list('indexer')).find((e) => e.kind === 'event');
  assert.deepEqual(
    listed && {
      id: listed.id,
      name: listed.name,
      source: listed.source,
      sourceName: listed.sourceName,
      title: listed.title,
      description: listed.description,
      parameters: listed.parameters,
    },
    {
      id: 'app:notes/events:note-saved',
      name: 'notes_note-saved',
      source: 'notes',
      sourceName: 'Notes',
      title: 'note-saved',
      description: NOTE_SAVED.description,
      parameters: NOTE_SAVED.data,
    },
  );

  const { entries } = await runSession(
    daemon,
    model,
    'agentic',
    'Which event tells of a saved note?',
    [
      { toolCalls: [{ name: 'tool_search', arguments: { queries: ['note saved'] } }] },
      { text: 'Found it.' },
    ],
  );
  const [result] = ofType(entries, 'tool.result');
  assert.ok(textOf(result!.content).includes(trigger), textOf(result!.content));
});

test('a manifest whose event takes a tool’s name, has no backend to publish it or is named in other than kebab-case is refused at the link', async () => {
  const cases: [Record<string, unknown>, Record<string, string>, RegExp][] = [
    [
      {
        id: 'clash',
        environment: { kind: 'process' },
        tools: [STEPS],
        capabilities: { tools: ['steps'], events: [{ ...NOTE_SAVED, name: 'steps' }] },
      },
      { 'backend.js': backendOf([]) },
      /event "steps" takes the name of one of the app's tools/,
    ],
    [
      { id: 'bodiless', capabilities: { events: [NOTE_SAVED] } },
      {},
      /"capabilities\.events" needs an "environment" for the backend that publishes them/,
    ],
    [
      {
        id: 'shouty',
        environment: { kind: 'process' },
        capabilities: { events: [{ ...NOTE_SAVED, name: 'Note_Saved' }] },
      },
      { 'backend.js': backendOf([]) },
      /must be lowercase kebab-case, such as note-saved/,
    ],
  ];
  for (const [fields, files, words] of cases) {
    const dir = await writeApp(
      daemon,
      { name: 'Refused', version: '1.0.0', description: 'An app the link refuses.', ...fields },
      files,
    );
    await refused(daemon.client.apps.dev(dir), 403, 'refused', words);
  }
});

// ---- Skills at run time ----------------------------------------------------------

const WEEKLY: AppSkill = {
  name: 'weekly-review',
  title: 'Weekly review',
  description: 'Reviews the week.',
  body: 'Read the notes of the week and list the open tasks.\n',
};
const WEEKLY_TEXT =
  '---\nname: weekly-review\ntitle: Weekly review\ndescription: Reviews the week.\n---\nRead the notes of the week and list the open tasks.\n';

const recipes = (list: Step[]) => steps('recipes', list);
const skillFolder = () => join(dataRoot, 'app-skills', 'recipes', 'weekly-review');
const weeklyRow = (): SkillRow => ({
  name: 'weekly-review',
  title: 'Weekly review',
  description: 'Reviews the week.',
  path: skillFolder(),
  source: 'app',
  app: 'recipes',
  enabled: true,
});

test('an app adds a skill while it runs: its agent carries it, the composer lists it, and the platform keeps its file', async () => {
  assert.deepEqual(await recipes([{ op: 'add', skill: WEEKLY }, { op: 'skills' }]), [
    { ok: null },
    { ok: [WEEKLY] },
  ]);
  assert.equal(await readFile(join(skillFolder(), 'SKILL.md'), 'utf8'), WEEKLY_TEXT);
  assert.deepEqual(await daemon.client.skills.of({ app: 'recipes' }), [weeklyRow()]);
  assert.deepEqual(await daemon.client.skills.get('recipes', 'weekly-review'), {
    skill: weeklyRow(),
    text: WEEKLY_TEXT,
  });
  assert.ok(
    (await daemon.client.skills.list()).skills.some(
      (s) => s.app === 'recipes' && s.name === 'weekly-review',
    ),
    'the index of every skill holds it',
  );
  const turn = await startSession(daemon, model, { app: 'recipes' }, 'What can you do?');
  const system = systemOf(turn.requests[0]!);
  assert.match(system, /- weekly-review \(root skill-[0-9a-f]{8}\): Reviews the week\./);

  const better: AppSkill = {
    ...WEEKLY,
    description: 'Reviews the week and plans the next.',
    body: 'Plan the next week too.\n',
  };
  assert.deepEqual(await recipes([{ op: 'add', skill: better }, { op: 'skills' }]), [
    { ok: null },
    { ok: [better] },
  ]);
  assert.equal(
    (await daemon.client.skills.get('recipes', 'weekly-review')).skill.description,
    better.description,
    'a skill of the same name replaces the one before',
  );
});

test('an app removes its skill: true once, false after, and its agent no longer carries it', async () => {
  assert.deepEqual(
    await recipes([
      { op: 'remove', name: 'weekly-review' },
      { op: 'remove', name: 'weekly-review' },
      { op: 'skills' },
    ]),
    [{ ok: true }, { ok: false }, { ok: [] }],
  );
  assert.equal(existsSync(skillFolder()), false);
  assert.deepEqual(await daemon.client.skills.of({ app: 'recipes' }), []);
  await refused(
    daemon.client.skills.get('recipes', 'weekly-review'),
    404,
    'not-found',
    'no skill weekly-review of recipes',
  );
  const turn = await startSession(daemon, model, { app: 'recipes' }, 'And now?');
  assert.ok(!systemOf(turn.requests[0]!).includes('weekly-review'));
});

test('a name Windows keeps for a device, a name not in kebab-case and lines that do not fit are refused, and nothing is kept', async () => {
  const device = (name: string) =>
    `"${name}" is a name Windows keeps for a device, so no skill takes it`;
  const kebab = '"name" is lowercase kebab-case of at most 64 characters, such as weekly-review';
  const cases: [Partial<AppSkill> & Record<string, unknown>, string | RegExp][] = [
    ...['con', 'prn', 'aux', 'nul', 'com1', 'lpt9'].map((name): [Partial<AppSkill>, string] => [
      { name },
      device(name),
    ]),
    ...['Weekly', 'weekly_review', 'weekly--review', '-weekly', 'w'.repeat(65), ''].map(
      (name): [Partial<AppSkill>, string] => [{ name }, kebab],
    ),
    [{ title: '' }, '"title" has 1 to 80 characters'],
    [{ title: '   ' }, '"title" has 1 to 80 characters'],
    [{ title: 't'.repeat(81) }, '"title" has 1 to 80 characters'],
    [{ title: 'Two\nlines' }, '"title" is one line'],
    [{ description: 'd'.repeat(1_025) }, '"description" has 1 to 1024 characters'],
    [{ body: '  \n ' }, '"body" holds 1 to 64 KiB of text'],
    [{ body: 'b'.repeat(64 * 1024 + 1) }, '"body" holds 1 to 64 KiB of text'],
    [{ icon: 'star' }, /^a skill is \{ name, title, description, body \}: unknown field `icon`/],
  ];
  const outcomes = await recipes(
    cases.map(([change]) => ({ op: 'add', skill: { ...WEEKLY, ...change } })),
  );
  cases.forEach(([change, words], i) => {
    const error = outcomes[i]!.error ?? '';
    if (typeof words === 'string') assert.equal(error, words, JSON.stringify(change).slice(0, 80));
    else assert.match(error, words);
  });
  assert.deepEqual(
    await recipes([{ op: 'remove', name: 'Not A Name' }, { op: 'skills' }]),
    [{ ok: false }, { ok: [] }],
    'a name no skill takes removes nothing',
  );
});

test('a backend without an agent is refused ctx.skills in words, and an app’s skills go when it is removed', async () => {
  assert.deepEqual(await steps('notes', [{ op: 'look' }]), [
    {
      ok: {
        emit: 'capability.denied: the manifest does not use "events"',
        publish: 'Notes offers no event "unknown"',
        skills: 'capability.denied: the manifest declares no agent to carry skills',
      },
    },
  ]);
  assert.deepEqual(await recipes([{ op: 'add', skill: WEEKLY }]), [{ ok: null }]);
  assert.ok(existsSync(skillFolder()));
  await daemon.client.apps.remove('recipes');
  await until(
    'the app’s skills to go',
    async () => !existsSync(join(dataRoot, 'app-skills', 'recipes')),
  );
});

// ---- Context chips ---------------------------------------------------------------

/** Sends a message to a session, from a slot when one is named, and
 *  waits for its turn: the parts the message carried and the model's
 *  request. */
async function send(
  session: string,
  text: string,
  slot?: ChipSlot,
): Promise<{ parts: UserPart[]; request: ChatRequest }> {
  const finished = ofType(await daemon.client.sessions.entries(session), 'turn.finished').length;
  const sent = model.turnRequests.length;
  model.queue({ text: 'Noted.' });
  await daemon.client.sessions.post(session, {
    type: 'user.message',
    parts: [{ kind: 'text', text }],
    ...(slot && { slot }),
  });
  const entries = await daemon.waitFor(
    session,
    (es) => ofType(es, 'turn.finished').length > finished,
  );
  return {
    parts: ofType(entries, 'user.message').at(-1)!.parts,
    request: model.turnRequests[sent]!,
  };
}

/** The context parts a message carried, each as its app, title and content. */
const contexts = (parts: UserPart[]) =>
  parts.flatMap((p) => (p.kind === 'context' ? [[p.app, p.title ?? null, p.content]] : []));

test('a chip a view aims at its own chat slot rides only a message from that slot to its app’s conversation; a chip aimed at none rides the next', async () => {
  const writer = await hostView(daemon, 'writer');
  const twin = await hostView(daemon, 'writer');
  const other = await hostView(daemon, 'other');
  const draft = { type: 'text', text: 'Draft paragraph', _meta: { 'openai/title': 'Draft' } };
  const aimed = await daemon.client.views.context(writer.instance, {
    content: [draft],
    slot: 'chat',
    activation: true,
  });
  assert.deepEqual(aimed.state, { updateId: aimed.updateId, content: [draft] });
  await daemon.client.views.context(other.instance, {
    content: [{ type: 'text', text: 'Shared note' }],
    activation: true,
  });
  assert.deepEqual(
    (await daemon.client.views.chips()).map((c) => [c.app, c.instance, c.slot ?? null, c.block]),
    [
      ['writer', writer.instance, 'chat', draft],
      ['other', other.instance, null, { type: 'text', text: 'Shared note' }],
    ],
  );
  const mine = await daemon.client.sessions.create({ app: 'writer' });
  const theirs = await daemon.client.sessions.create({ app: 'other' });

  let sent = await send(mine.id, 'From the main composer.');
  assert.deepEqual(
    contexts(sent.parts),
    [['other', null, { kind: 'text', text: 'Shared note' }]],
    'a message from no slot carries only the chip aimed at none',
  );
  for (const [session, slot, why] of [
    [theirs.id, { instance: writer.instance, id: 'chat' }, 'a conversation of another app'],
    [mine.id, { instance: writer.instance, id: 'composer' }, 'another slot of the view'],
    [mine.id, { instance: twin.instance, id: 'chat' }, 'the same slot of another view'],
  ] as const) {
    sent = await send(session, `From ${why}.`, slot);
    assert.deepEqual(contexts(sent.parts), [], `the aimed chip does not ride to ${why}`);
    assert.ok(!JSON.stringify(sent.request.messages).includes('Draft paragraph'), why);
  }
  assert.deepEqual(
    (await daemon.client.views.chips()).map((c) => c.app),
    ['writer'],
    'the aimed chip waits',
  );

  sent = await send(mine.id, 'From the slot.', { instance: writer.instance, id: 'chat' });
  assert.deepEqual(contexts(sent.parts), [
    ['writer', 'Draft', { kind: 'text', text: 'Draft paragraph' }],
  ]);
  assert.ok(
    JSON.stringify(sent.request.messages).includes('Draft paragraph'),
    'the model reads the context',
  );
  assert.deepEqual(await daemon.client.views.chips(), [], 'the message took the chip');
  for (const view of [writer, twin, other]) await daemon.client.views.release(view.instance);
});

test('a chip aimed at a slot goes when the window lets go of its view; a chip aimed at none outlives the frame', async () => {
  const writer = await hostView(daemon, 'writer');
  const other = await hostView(daemon, 'other');
  await daemon.client.views.context(writer.instance, {
    content: [{ type: 'text', text: 'Aimed' }],
    slot: 'chat',
    activation: true,
  });
  await daemon.client.views.context(other.instance, {
    content: [{ type: 'text', text: 'Loose' }],
    activation: true,
  });
  await daemon.client.views.release(writer.instance);
  await daemon.client.views.release(other.instance);
  const left = await daemon.client.views.chips();
  assert.deepEqual(
    left.map((c) => [c.app, c.block]),
    [['other', { type: 'text', text: 'Loose' }]],
  );
  await daemon.client.views.removeChip(left[0]!.id);
  assert.deepEqual(await daemon.client.views.chips(), []);
});

test('a slot that is not an id, and a message’s slot that is not { instance, id }, are refused', async () => {
  const writer = await hostView(daemon, 'writer');
  for (const slot of ['', 7]) {
    isRefusal(
      await daemon.raw('POST', '/views/context', {
        instance: writer.instance,
        content: [{ type: 'text', text: 'Nowhere' }],
        slot,
      }),
      400,
      'invalid',
      "slot is the id of one of the view's slots",
    );
  }
  const session = await daemon.client.sessions.create({ app: 'writer' });
  isRefusal(
    await daemon.raw('POST', `/sessions/${session.id}/events`, {
      type: 'user.message',
      parts: [{ kind: 'text', text: 'Hello.' }],
      slot: { instance: writer.instance },
    }),
    400,
    'invalid',
    'slot is { instance, id }',
  );
  assert.deepEqual(await daemon.client.views.chips(), []);
  await daemon.client.views.release(writer.instance);
});

// ---- Hand-offs of files and assets -----------------------------------------------

/** The person's grant that lets the giver read the shared folder. */
function giverGrant() {
  return {
    principal: { kind: 'app' as const, id: 'giver' },
    right: 'fs.read' as const,
    subject: shared,
    label: 'Giver may read the shared folder',
  };
}

/** The taker's grants to read a file. */
const takerGrants = async (): Promise<Grant[]> =>
  (await daemon.client.grants.list()).filter(
    (g) => g.principal.kind === 'app' && g.principal.id === 'taker' && g.right === 'fs.read',
  );

interface Handoff {
  target: string;
  path: string;
  caller: string;
}

const handsFile = async (): Promise<Handoff[]> =>
  JSON.parse(await readFile(join(dataRoot, 'hands.json'), 'utf8').catch(() => '[]')) as Handoff[];

/** The taker's viewer, as a window hosts it. */
const viewer = async () =>
  (await daemon.client.views.instance({ app: 'taker', view: 'viewer' })).instance;

const handedLabel = (path: string) => `Taker may read ${path}, which Giver handed it`;
const NO_LONGER = 'Giver no longer reaches this file, so Taker reads it no more';

/** The taker's backend reads a file it was handed, through the mount of
 *  that one file; the first call after a grant changed meets the backend
 *  that restarts with its new mounts. */
async function takerReads(path: string): Promise<Outcome> {
  const root = `file-${pathHash(path)}`;
  let last: Outcome = {};
  await until(`the taker's backend to mount ${path}`, async () => {
    [last] = (await steps('taker', [{ op: 'read', at: { root, path: '' } }]).catch(
      (): Outcome[] => [{ error: 'the backend restarted' }],
    )) as [Outcome];
    return !/is not a mount of this app|the backend restarted/.test(last.error ?? '');
  });
  return last;
}

test('a view hands a file of a folder the person gave its app: the other app’s view opens it read only, through a grant made once it is handed', async () => {
  const view = await hostView(daemon, 'giver');
  const checked = await view.client.opens.check({ app: 'taker', file: report });
  assert.deepEqual(
    { ...checked, file: { ...checked.file, resourceUri: '' } },
    { app: 'taker', surface: 'viewer', file: { name: 'report.txt', resourceUri: '' } },
  );
  assert.match(checked.file.resourceUri, /^hearthscale-file:\/\/./);
  assert.deepEqual(await takerGrants(), [], 'a check hands nothing');
  assert.deepEqual(await handsFile(), []);
  const instance = await viewer();
  await refused(
    daemon.client.views.read(instance, checked.file.resourceUri),
    404,
    'not-found',
    `taker has no opened file ${checked.file.resourceUri}`,
  );

  const handed: FileOpened = await view.client.opens.hand({ app: 'taker', file: report });
  assert.deepEqual(handed, checked);
  const [grant] = await takerGrants();
  assert.deepEqual(
    grant && { subject: grant.subject, label: grant.label, session: grant.session },
    { subject: report, label: handedLabel(report), session: undefined },
  );
  assert.deepEqual(await handsFile(), [{ target: 'taker', path: report, caller: 'giver' }]);

  const read = await daemon.client.views.read(instance, handed.file.resourceUri);
  const [content] = read.contents as Record<string, unknown>[];
  assert.equal(content!.text, 'Quarterly numbers');
  assert.equal(content!.mimeType, 'text/plain');
  assert.equal(
    (content!._meta as { 'openai/resource': { writable: boolean } })['openai/resource'].writable,
    false,
  );
  await refused(
    daemon.client.views.write(instance, { uri: handed.file.resourceUri, text: 'Changed' }),
    403,
    'refused',
    'another app handed this file to be read, so it is not written',
  );
  assert.equal(await readFile(report, 'utf8'), 'Quarterly numbers');
  assert.deepEqual(await takerReads(report), { ok: 'Quarterly numbers' });
});

test('each read checks that the giver still reaches the file by its real path', async () => {
  const view = await hostView(daemon, 'giver');
  const { file } = await view.client.opens.hand({ app: 'taker', file: notes });
  const instance = await viewer();
  const before = await daemon.client.views.read(instance, file.resourceUri);
  assert.equal((before.contents as Record<string, unknown>[])[0]!.text, 'Inner notes');
  assert.deepEqual(await takerReads(notes), { ok: 'Inner notes' });

  const sub = join(shared, 'sub');
  const moved = join(elsewhere, 'sub');
  await rename(sub, moved);
  await symlink(moved, sub, 'junction');
  try {
    await refused(daemon.client.views.read(instance, file.resourceUri), 403, 'refused', NO_LONGER);
    assert.deepEqual(await takerReads(notes), { error: NO_LONGER });
    assert.ok(
      (await takerGrants()).some((g) => g.subject === notes),
      'the grant stays while no grant changed',
    );
  } finally {
    await unlink(sub);
    await rename(moved, sub);
  }
  const again = await daemon.client.views.read(instance, file.resourceUri);
  assert.equal((again.contents as Record<string, unknown>[])[0]!.text, 'Inner notes');
});

test('a handed grant ends with the giver’s, in the authority log with the reason: when the person takes the folder back, and when the giver is switched off', async () => {
  const instance = await viewer();
  const view = await hostView(daemon, 'giver');
  const { file } = await view.client.opens.check({ app: 'taker', file: report });
  let mark = await authorityMark(daemon);
  const { label: _label, ...grant } = giverGrant();
  await daemon.client.grants.revoke(grant);
  await until('the handed grants to end', async () => (await takerGrants()).length === 0);
  const ended = (await authoritySince(daemon, mark)).flatMap((e) =>
    e.type === 'grant.ended' ? [[e.grant.subject, e.reason, e.by]] : [],
  );
  assert.deepEqual(
    ended.sort(),
    [
      [notes, `Giver no longer reaches ${notes}, which it handed Taker`, { kind: 'core' }],
      [report, `Giver no longer reaches ${report}, which it handed Taker`, { kind: 'core' }],
    ].sort(),
  );
  assert.deepEqual(await handsFile(), []);
  await refused(
    daemon.client.views.read(instance, file.resourceUri),
    404,
    'not-found',
    `taker has no opened file ${file.resourceUri}`,
  );

  await daemon.client.grants.add(giverGrant());
  await view.client.opens.hand({ app: 'taker', file: report });
  assert.equal((await takerGrants()).length, 1);
  mark = await authorityMark(daemon);
  await daemon.client.apps.disable('giver');
  await until('the handed grant to end', async () => (await takerGrants()).length === 0);
  const off = (await authoritySince(daemon, mark)).flatMap((e) =>
    e.type === 'grant.ended' ? [e.reason] : [],
  );
  assert.deepEqual(off, [`Giver is switched off or removed, and it handed ${report} to Taker`]);
  await daemon.client.apps.enable(await daemon.client.apps.get('giver'));
  await daemon.client.grants.add(giverGrant());
});

test('a file of the giver’s data folder and an asset it holds reach the other app as assets of its own', async () => {
  const png = [137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4];
  const [made, written, put] = await steps('giver', [
    { op: 'mkdir', at: { root: 'data', path: 'out' } },
    { op: 'writeBytes', at: { root: 'data', path: 'out/chart.png' }, bytes: png },
    { op: 'put', text: 'Memo for the taker', mediaType: 'text/plain', name: 'memo.txt' },
  ]);
  assert.deepEqual([made, written], [{ ok: null }, { ok: null }]);
  const memo = put!.ok as string;
  assert.match(memo, /^[0-9a-f]{64}$/);
  const view = await hostView(daemon, 'giver');
  const instance = await viewer();

  const chart = join(dataRoot, 'app-data', 'giver', 'out', 'chart.png');
  const chartId = createHash('sha256').update(Buffer.from(png)).digest('hex');
  const opened = await view.client.opens.hand({ app: 'taker', file: chart });
  assert.deepEqual(opened, {
    app: 'taker',
    surface: 'viewer',
    file: { name: 'chart.png', resourceUri: `hearthscale-asset://${chartId}` },
  });
  assert.ok(
    !(await takerGrants()).some((g) => g.subject === chart),
    'a file of the data folder hands no grant',
  );
  assert.deepEqual(await daemon.client.views.read(instance, opened.file.resourceUri), {
    contents: [
      {
        uri: `hearthscale-asset://${chartId}`,
        mimeType: 'image/png',
        blob: Buffer.from(png).toString('base64'),
      },
    ],
  });

  const memoOpened = await view.client.opens.hand({ app: 'taker', asset: memo });
  assert.deepEqual(memoOpened, {
    app: 'taker',
    surface: 'viewer',
    file: { name: 'memo.txt', resourceUri: `hearthscale-asset://${memo}` },
  });
  assert.deepEqual(await daemon.client.views.read(instance, memoOpened.file.resourceUri), {
    contents: [
      {
        uri: `hearthscale-asset://${memo}`,
        mimeType: 'text/plain',
        blob: Buffer.from('Memo for the taker').toString('base64'),
      },
    ],
  });
  const none = '0'.repeat(64);
  await refused(
    view.client.opens.hand({ app: 'taker', asset: none }),
    404,
    'not-found',
    `Giver holds no asset ${none}`,
  );
});

test('a hand-off is refused in words: from a window, of what the giver does not hold, to an app that opens no such file, and through a link', async () => {
  const view = await hostView(daemon, 'giver');
  await refused(
    daemon.client.opens.hand({ app: 'taker', file: report }),
    403,
    'scope',
    'a view hands a file or an asset of its own app',
  );
  for (const request of [
    { app: 'taker', file: 'report.txt' },
    { app: 'taker', file: report, asset: '0'.repeat(64) },
    { app: 'taker' },
  ]) {
    await refused(
      view.client.opens.check(request),
      400,
      'invalid',
      'a hand-off names a file by its absolute path, or an asset',
    );
  }
  await refused(
    view.client.opens.check({ app: 'taker', file: join(daemon.scratch, 'loose.txt') }),
    403,
    'refused',
    'this file is outside the folders and files the person gave Giver and the data folder of Giver',
  );
  await refused(
    view.client.opens.check({ app: 'taker', file: join(shared, 'sub') }),
    400,
    'invalid',
    'This is a folder, not a file.',
  );
  await refused(
    view.client.opens.check({ app: 'taker', file: join(shared, 'brief.pdf') }),
    404,
    'not-found',
    'Taker has no view that opens .pdf files',
  );
  await refused(
    view.client.opens.check({ app: 'taker', surface: 'nope', file: report }),
    404,
    'not-found',
    'Taker has no view "nope" that opens .txt files',
  );
  await refused(
    view.client.opens.check({ app: 'bystander', file: report }),
    404,
    'not-found',
    'Bystander has no view that opens .txt files',
  );
  await refused(
    view.client.opens.check({ app: 'ghost', file: report }),
    403,
    'refused',
    'no app "ghost"',
  );
  const bystander = await hostView(daemon, 'bystander');
  isRefusal(
    await daemon.raw('POST', bystander.path('/opens/hand'), { app: 'taker', file: report }),
    403,
    'refused',
    'the app does not name "surfaces.open" in "uses"',
  );

  const alias = join(shared, 'alias');
  await symlink(join(shared, 'sub'), alias, 'junction');
  try {
    const through = join(alias, 'notes.txt');
    const error = await refused(
      view.client.opens.check({ app: 'taker', file: through }),
      403,
      'refused',
    );
    assert.ok(
      error.message.startsWith(`${through} resolves through a link to `) &&
        error.message.endsWith(join('sub', 'notes.txt')),
      error.message,
    );
  } finally {
    await unlink(alias);
  }

  const { entries } = await runSession(daemon, model, 'giver', 'Open the report in Taker.', [
    {
      toolCalls: [
        {
          name: 'steps',
          arguments: {
            steps: [
              {
                op: 'show',
                surface: 'viewer',
                options: {
                  app: 'taker',
                  file: { root: `folder-${pathHash(shared)}`, path: 'report.txt' },
                },
              },
              {
                op: 'show',
                surface: 'viewer',
                options: {
                  app: 'taker',
                  file: { root: `folder-${pathHash(shared)}`, path: 'report.txt' },
                  asset: '0'.repeat(64),
                },
              },
              {
                op: 'show',
                surface: 'viewer',
                options: {
                  app: 'taker',
                  file: { root: `folder-${pathHash(shared)}`, path: 'report.txt' },
                  path: '/start',
                },
              },
            ],
          },
        },
      ],
    },
    { text: 'Could not.' },
  ]);
  assert.deepEqual(
    (ofType(entries, 'tool.result')[0]!.structured as { results: Outcome[] }).results,
    [
      {
        error:
          "capability.denied: a file or an asset is handed only inside a call a person's press started",
      },
      { error: 'a surface opens on a file or an asset, not both' },
      { error: 'a view opens at a path or on a file, not both' },
    ],
  );
  assert.ok(
    !(await takerGrants()).some((g) => g.subject === report),
    'no refused hand-off left a grant',
  );
});

test('hands.json keeps a handed grant across a restart, and the grant still ends with the giver’s', async () => {
  const view = await hostView(daemon, 'giver');
  const { file } = await view.client.opens.hand({ app: 'taker', file: report });
  assert.deepEqual(await handsFile(), [{ target: 'taker', path: report, caller: 'giver' }]);

  await daemon.stop({ keep: true });
  daemon = await startDaemon({ dataRoot });
  assert.deepEqual(await handsFile(), [{ target: 'taker', path: report, caller: 'giver' }]);
  const instance = await viewer();
  const read = await daemon.client.views.read(instance, file.resourceUri);
  assert.equal((read.contents as Record<string, unknown>[])[0]!.text, 'Quarterly numbers');

  const mark = await authorityMark(daemon);
  const { label: _label, ...grant } = giverGrant();
  await daemon.client.grants.revoke(grant);
  await until('the handed grant to end', async () => (await takerGrants()).length === 0);
  assert.deepEqual(
    (await authoritySince(daemon, mark)).flatMap((e) =>
      e.type === 'grant.ended' ? [e.reason] : [],
    ),
    [`Giver no longer reaches ${report}, which it handed Taker`],
  );
  assert.deepEqual(await handsFile(), []);
});
