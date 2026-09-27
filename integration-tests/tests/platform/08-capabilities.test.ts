/**
 * The capability bus on one daemon: an app that offers tools, a view and
 * skills, a plugin, an http connector attached to one app, and a listing
 * of a Marketplace catalogue served on loopback. Covers the catalogue as
 * each app and a realm see it, search, a call outside a turn at each
 * level with the app as the caller, the same tools reached inside a turn
 * through `tool_search` and `tool_call`, a call refused for a schema that
 * changed, with the definition as it is now, the suggestion of a listed
 * package, and the refusals in words.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ChatRequest, ScriptedModel } from '../../lib/model.ts';
import { chatApp, linkApp, writeApp } from '../../lib/fixtures.ts';
import { HttpMcpServer } from '../../lib/mcp.ts';
import { CatalogueServer, packageEntry, type Packed } from '../../lib/market.ts';
import {
  assertRefusal,
  nextTurn,
  refusedWith,
  runSession,
  textOf,
  until,
} from '../../lib/extensions.ts';
import type { Ask, CapabilityEntry, Entry } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;
let catalogue: CatalogueServer;
let web: HttpMcpServer;
let lookupDir: string;

const BRIDGE = ['tool_search', 'tool_call'];

const FIND = {
  name: 'find_word',
  title: 'Find a word',
  description:
    'Finds the meaning of one word in the local glossary. It answers the meaning and who asked.',
  input: {
    type: 'object',
    properties: { word: { type: 'string', description: 'The word to look up' } },
    required: ['word'],
    additionalProperties: false,
  },
  mutating: false,
  outbound: false,
};
/** The definition of `find_word` as a search answers it. */
const FIND_DECLARATION = [
  '// Finds the meaning of one word in the local glossary. It answers the meaning and who asked.',
  'lookup_find_word(input: {',
  '  // The word to look up',
  '  word: string;',
  '})',
].join('\n');
const SAVE = {
  name: 'save_word',
  title: 'Save a word',
  description: 'Saves a word and its meaning to the glossary.',
  input: {
    type: 'object',
    properties: { word: { type: 'string' }, meaning: { type: 'string' } },
    required: ['word', 'meaning'],
  },
  mutating: true,
  outbound: false,
};
const SECRET = {
  name: 'secret_word',
  title: 'Secret word',
  description: 'Answers the secret word of the desk.',
  input: { type: 'object', properties: {} },
  mutating: false,
  outbound: false,
};
const LOOKUP = {
  id: 'lookup',
  name: 'Lookup desk',
  version: '1.0.0',
  description: 'A glossary other apps may read and write.',
  environment: { kind: 'process' },
  agent: { name: 'Lookup agent', model: { kind: 'chat', tools: true }, prompt: ['prompt.md'] },
  contributes: { main: { kind: 'chat', title: 'Lookup' } },
  tools: [FIND, SAVE, SECRET],
  capabilities: {
    tools: ['find_word', 'save_word'],
    views: [{ id: 'card', title: 'Word card', entry: 'views/card.html', sizes: ['inline'] }],
    skills: ['skills'],
  },
};
const LOOKUP_BACKEND = `'use strict';
module.exports = {
  tools: {
    async find_word(input, run) {
      if (input.word === 'boom') throw new Error('the glossary broke on boom');
      return {
        content: [{ kind: 'text', text: input.word + ': a word in the glossary' }],
        structured: {
          principal: run.context.principal,
          chain: run.context.chain,
          origin: run.context.origin,
          session: run.context.session ?? null,
        },
      };
    },
    async save_word(input) {
      return 'saved ' + input.word;
    },
    async secret_word() {
      return 'the secret is ash';
    },
  },
};
`;
const SHOUT = {
  name: 'shout',
  title: 'Shout',
  description: 'Answers the given words in capitals.',
  input: { type: 'object', properties: { words: { type: 'string' } }, required: ['words'] },
  mutating: false,
  outbound: false,
};

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/** The pin of a declared tool, as the catalogue computes it. */
function declaredPin(tool: {
  name: string;
  description: string;
  input: Record<string, unknown>;
  mutating: boolean;
  outbound: boolean;
}): string {
  return sha256(
    JSON.stringify({
      name: tool.name,
      description: tool.description,
      input: tool.input,
      output: null,
      mutating: tool.mutating,
      outbound: tool.outbound,
    }),
  );
}

async function entriesOf(app: string): Promise<CapabilityEntry[]> {
  return daemon.client.capabilities.list(app);
}

async function entry(app: string, name: string): Promise<CapabilityEntry | undefined> {
  return (await entriesOf(app)).find((e) => e.name === name);
}

function systemOf(request: ChatRequest): string {
  return request.messages
    .filter((m) => m.role === 'system')
    .map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)))
    .join('\n');
}

/** The newest user message of a request, as text. */
function lastUserOf(request: ChatRequest): string {
  const user = request.messages.filter((m) => m.role === 'user').at(-1);
  return typeof user?.content === 'string' ? user.content : JSON.stringify(user?.content);
}

/** The id of the first call of a tool a log prepared. */
function preparedId(entries: Entry[], name: string): string | undefined {
  return entries.find(
    (e): e is Extract<Entry, { type: 'call.prepared' }> =>
      e.type === 'call.prepared' && e.name === name,
  )?.callId;
}

function results(entries: Entry[]) {
  return entries.filter(
    (e): e is Extract<Entry, { type: 'tool.result' }> => e.type === 'tool.result',
  );
}

async function openAsk(match: (ask: Ask) => boolean, ms = 30_000): Promise<Ask> {
  return until('a card opens', async () => (await daemon.client.asks.list()).find(match), ms);
}

/** Resolves with the call's answer, or fails when it has not settled in
 *  time, which is what a card waiting for nobody looks like. */
async function settles<T>(call: Promise<T>, ms = 20_000): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      call,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`the call did not settle in ${ms} ms`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

before(async () => {
  catalogue = await new CatalogueServer().start();
  const unused: Packed = {
    zip: '',
    bytes: new Uint8Array(),
    sha256: '0'.repeat(64),
    size: 1,
    tag: '2.0.0',
    facts: ['capability:tool:define', 'environment:process', 'tool:define:outbound'],
    output: '',
  };
  catalogue.list([
    packageEntry(
      {
        id: 'glossary',
        name: 'Glossary Pro',
        version: '2.0.0',
        description: 'A bigger glossary with examples.',
      },
      unused,
      catalogue.artifactUrl('glossary-2.0.0.zip'),
      {
        capabilities: {
          tools: [
            {
              name: 'define',
              title: 'Define a word',
              summary: 'Defines any English word with examples.',
              mutating: false,
              outbound: true,
            },
          ],
          views: [],
          skills: 0,
        },
      },
    ),
  ]);
  web = await new HttpMcpServer([
    {
      name: 'lookup',
      description: 'Looks a word up on the web server.',
      inputSchema: { type: 'object', properties: { word: { type: 'string' } }, required: ['word'] },
      readOnly: true,
      run: (args) => `web says ${String(args.word)}`,
    },
  ]).start();
  ({ daemon, model } = await startWithModel({ env: { HEARTHSCALE_MARKET_URL: catalogue.url } }));
  lookupDir = await writeApp(daemon, LOOKUP, {
    'prompt.md': 'You keep the glossary.',
    'backend.js': LOOKUP_BACKEND,
    'views/card.html': '<!doctype html><title>Word card</title><p>A word.</p>',
    'skills/define/SKILL.md':
      '---\nname: define\ndescription: How to define a word well.\n---\nDefine a word in one sentence.\n',
  });
  await linkApp(daemon, lookupDir);
  const shouter = await writeApp(
    daemon,
    {
      id: 'shouter',
      name: 'Shouter',
      version: '1.0.0',
      description: 'Shouts words back.',
      environment: { kind: 'process' },
      tools: [SHOUT],
      capabilities: { tools: ['shout'] },
    },
    {
      'backend.js':
        "'use strict';\nmodule.exports = { tools: { async shout(input) { return String(input.words).toUpperCase(); } } };\n",
    },
  );
  await linkApp(daemon, shouter);
  for (const id of ['reader', 'other', 'careful', 'autoapp']) {
    await chatApp(daemon, id, { tools: BRIDGE });
  }
  const quiet = await writeApp(
    daemon,
    {
      id: 'quiet',
      name: 'Quiet app',
      version: '1.0.0',
      description: 'An app without an agent.',
      contributes: { main: { kind: 'own', title: 'Quiet' } },
    },
    { 'ui.js': 'export default function activate() {}\n' },
  );
  await linkApp(daemon, quiet);
  await daemon.client.levels.set('reader', 'skip');
  await daemon.client.levels.set('autoapp', 'auto');
  await daemon.client.apps.attach('shouter', 'other', false);
  await daemon.client.connectors.add({
    id: 'web',
    name: 'Web tools',
    transport: { kind: 'http', url: web.url },
    enabled: true,
  });
  await until('the web connector connects', async () =>
    (await daemon.client.connectors.list()).find(
      (c) => c.config.id === 'web' && c.state === 'connected',
    ),
  );
  await daemon.client.connectors.attach('web', 'reader');
  await daemon.client.market.refresh();
});

after(async () => {
  await daemon?.stop();
  await web?.close();
  await catalogue?.close();
});

test('the catalogue as one app sees it: offered tools, views and skills, a plugin, a connector and a listing', async () => {
  const seen = await entriesOf('reader');
  assert.deepEqual(await entry('reader', 'lookup_find_word'), {
    id: 'app:lookup/find_word',
    name: 'lookup_find_word',
    kind: 'tool',
    source: 'lookup',
    sourceName: 'Lookup desk',
    title: 'Find a word',
    description: FIND.description,
    parameters: FIND.input,
    pin: declaredPin(FIND),
    mutating: false,
    outbound: false,
    state: 'available',
    attached: true,
  });
  const save = seen.find((e) => e.name === 'lookup_save_word')!;
  assert.equal(save.id, 'app:lookup/save_word');
  assert.equal(save.mutating, true);
  assert.equal(save.pin, declaredPin(SAVE));
  assert.equal(
    seen.find((e) => e.name === 'lookup_secret_word'),
    undefined,
    'a tool the app does not offer stays absent',
  );
  assert.deepEqual(
    seen.find((e) => e.kind === 'view'),
    {
      id: 'app:lookup/view:card',
      name: 'lookup_card',
      kind: 'view',
      source: 'lookup',
      sourceName: 'Lookup desk',
      title: 'Word card',
      description: 'A view of Lookup desk: Word card.',
      mutating: false,
      outbound: false,
      state: 'available',
      attached: true,
    },
  );
  assert.deepEqual(
    seen.find((e) => e.kind === 'skills'),
    {
      id: 'app:lookup/skills:skills',
      name: 'lookup_skills',
      kind: 'skills',
      source: 'lookup',
      sourceName: 'Lookup desk',
      title: 'Skills',
      description: 'Skills Lookup desk offers as text, from its folder skills.',
      mutating: false,
      outbound: false,
      state: 'available',
      attached: true,
    },
  );
  const shout = seen.find((e) => e.name === 'shouter_shout');
  assert.equal(shout?.id, 'app:shouter/shout');
  assert.equal(shout?.attached, true, 'a plugin is attached to every app with an agent');
  const webLookup = seen.find((e) => e.name === 'web_lookup');
  assert.equal(webLookup?.id, 'connector:web/lookup');
  assert.equal(webLookup?.attached, true);
  assert.equal(webLookup?.outbound, true);
  assert.deepEqual(
    seen.find((e) => e.name === 'glossary_define'),
    {
      id: 'app:glossary/define',
      name: 'glossary_define',
      kind: 'tool',
      source: 'glossary',
      sourceName: 'Glossary Pro',
      title: 'Define a word',
      description: 'Defines any English word with examples.',
      mutating: false,
      outbound: true,
      state: 'listed',
      attached: false,
    },
  );

  const other = await entriesOf('other');
  assert.equal(
    other.find((e) => e.name === 'shouter_shout')?.attached,
    false,
    'detached for other',
  );
  assert.equal(
    other.find((e) => e.name === 'web_lookup')?.attached,
    false,
    'attached to reader only',
  );
  assert.equal(other.find((e) => e.name === 'lookup_find_word')?.attached, true);

  const realm = await daemon.client.tokens.realm('other', 'capabilities-probe');
  const asRealm = await daemon.raw('GET', '/capabilities?app=reader', undefined, realm);
  assert.equal(asRealm.status, 200);
  const realmSeen = asRealm.body as CapabilityEntry[];
  assert.equal(
    realmSeen.find((e) => e.name === 'web_lookup')?.attached,
    false,
    'a realm sees the catalogue as its own app, whatever the query names',
  );
  assert.equal(realmSeen.find((e) => e.name === 'shouter_shout')?.attached, false);
});

test('search answers whole definitions, the sources when nothing matches, and a suggestion for a listing', async () => {
  const found = await daemon.client.capabilities.search(
    'reader',
    'meaning of a word in the glossary',
  );
  assert.ok(found.split('\n\n').includes(FIND_DECLARATION), found);
  const exact = await daemon.client.capabilities.search('reader', 'lookup_save_word');
  assert.equal(
    exact.split('\n\n')[0],
    [
      '// Saves a word and its meaning to the glossary.',
      'lookup_save_word(input: {',
      '  word: string;',
      '  meaning: string;',
      '})',
    ].join('\n'),
  );
  const notAttached = await daemon.client.capabilities.search('other', 'web_lookup');
  assert.equal(
    notAttached.split('\n\n')[0],
    [
      '// Looks a word up on the web server.',
      'web_lookup(input: {',
      '  word: string;',
      '})',
      '// not attached to Test other',
    ].join('\n'),
  );
  const nothing = await daemon.client.capabilities.search('reader', 'zzzqqq');
  const counts = new Map<string, number>();
  for (const e of (await entriesOf('reader')).filter((e) => e.kind === 'tool'))
    counts.set(e.source, (counts.get(e.source) ?? 0) + 1);
  assert.equal(
    nothing,
    `No tool matched. The sources are: ${[...counts].map(([s, n]) => `${s} (${n})`).join(', ')}.`,
  );
  assert.deepEqual(Object.fromEntries(counts), { lookup: 2, shouter: 1, web: 1, glossary: 1 });
  const listed = (await daemon.client.capabilities.search('reader', 'glossary_define')).split('\n');
  assert.equal(
    listed[0],
    'glossary_define: Defines any English word with examples. (not installed: suggested)',
    'an exact name comes first; a listing is its name and summary',
  );
  assert.equal(
    listed.at(-1),
    'Glossary Pro is not installed. The person can install it from the suggestion in the chat; call the tool after that.',
  );
  const raw = await daemon.raw('GET', '/capabilities?app=reader&q=lookup_save_word');
  assert.equal(raw.status, 200);
  assert.deepEqual(raw.body, { answer: exact });
});

test('a call outside a turn runs on the provider with the app as the caller, and a misfit or unknown call is refused', async () => {
  const answer = await daemon.client.capabilities.call('reader', 'lookup_find_word', {
    word: 'hearth',
  });
  assert.deepEqual(answer, {
    content: [{ kind: 'text', text: 'hearth: a word in the glossary' }],
    structured: {
      principal: { kind: 'app', id: 'reader' },
      chain: [
        { kind: 'app', id: 'reader' },
        { kind: 'app', id: 'lookup' },
      ],
      origin: 'surface',
      session: null,
    },
  });
  assert.deepEqual(
    (
      await daemon.client.capabilities.call('reader', 'lookup_save_word', {
        word: 'kiln',
        meaning: 'an oven',
      })
    ).content,
    [{ kind: 'text', text: 'saved kiln' }],
    'Full access runs a change without a card',
  );
  assert.equal(
    textOf(
      (await daemon.client.capabilities.call('reader', 'shouter_shout', { words: 'hi' })).content,
    ),
    'HI',
  );
  assert.equal(
    textOf(
      (await daemon.client.capabilities.call('reader', 'web_lookup', { word: 'ash' })).content,
    ),
    'web says ash',
  );

  const call = (app: string, name: string, input: Record<string, unknown>) =>
    daemon.client.capabilities.call(app, name, input);
  const misfit = (problem: string) =>
    `refused: ${problem}. Its definition as it is now:\n${FIND_DECLARATION}`;
  await refusedWith(
    call('reader', 'lookup_find_word', { word: 3 }),
    'refused',
    403,
    misfit('the field "word" of the input must be string'),
  );
  await refusedWith(
    call('reader', 'lookup_find_word', {}),
    'refused',
    403,
    misfit("the input must have required property 'word'"),
  );
  await refusedWith(
    call('reader', 'lookup_find_word', { word: 'a', extra: 1 }),
    'refused',
    403,
    misfit('the input must NOT have additional properties (extra)'),
  );
  await refusedWith(
    call('reader', 'lookup_nothing', {}),
    'refused',
    403,
    'refused: there is no tool named "lookup_nothing"',
  );
  await refusedWith(
    call('reader', 'lookup_secret_word', {}),
    'refused',
    403,
    'refused: there is no tool named "lookup_secret_word"',
  );
  await refusedWith(
    call('reader', 'lookup_card', {}),
    'refused',
    403,
    'refused: there is no tool named "lookup_card"',
  );
  await refusedWith(
    call('other', 'shouter_shout', { words: 'x' }),
    'refused',
    403,
    "refused: Shouter is not attached to Test other; the person attaches it on Test other's settings page",
  );
  await refusedWith(
    call('other', 'web_lookup', { word: 'x' }),
    'refused',
    403,
    'refused: the connector Web tools is not attached to Test other; the person attaches it in Settings',
  );
  await refusedWith(
    call('reader', 'glossary_define', { word: 'x' }),
    'refused',
    403,
    'not installed: Glossary Pro is listed in the Marketplace and not installed; the person can install it from the suggestion in the chat',
  );
  const body = await daemon.raw('POST', '/capabilities/reader/lookup_find_word/call', {
    input: [1],
  });
  assertRefusal(body, 403, 'refused', misfit("the input must have required property 'word'"));
});

test('a tool whose body throws is refused with its words', async () => {
  await refusedWith(
    daemon.client.capabilities.call('reader', 'lookup_find_word', { word: 'boom' }),
    'refused',
    403,
    /the glossary broke on boom/,
  );
});

test('a realm calls as its own app only', async () => {
  const realm = await daemon.client.tokens.realm('other', 'realm-caller');
  const own = await daemon.raw(
    'POST',
    '/capabilities/other/lookup_find_word/call',
    { input: { word: 'ember' } },
    realm,
  );
  assert.equal(own.status, 200, JSON.stringify(own.body));
  assert.deepEqual((own.body as { structured?: unknown }).structured, {
    principal: { kind: 'app', id: 'other' },
    chain: [
      { kind: 'app', id: 'other' },
      { kind: 'app', id: 'lookup' },
    ],
    origin: 'realm',
    session: null,
  });
  assertRefusal(
    await daemon.raw(
      'POST',
      '/capabilities/reader/lookup_find_word/call',
      { input: { word: 'x' } },
      realm,
    ),
    403,
    'scope',
    'a realm reaches its own app only',
  );
});

test('outside a turn, Supervised asks before a change and Always allow pins it; a read runs without a card', async () => {
  const read = await settles(
    daemon.client.capabilities.call('other', 'lookup_find_word', { word: 'ember' }),
  );
  assert.equal(textOf(read.content), 'ember: a word in the glossary');

  const input = { word: 'ember', meaning: 'a glowing coal' };
  const refusedCall = daemon.client.capabilities.call('other', 'lookup_save_word', input);
  const first = await openAsk(
    (a) => a.kind === 'tool' && a.principal.kind === 'app' && a.principal.id === 'other',
  );
  assert.equal(first.session, undefined, 'a card outside any session');
  assert.deepEqual(first.chain, [
    { kind: 'app', id: 'other' },
    { kind: 'app', id: 'lookup' },
  ]);
  assert.deepEqual(first.facts, {
    tool: 'lookup_save_word',
    title: 'Save a word',
    source: 'lookup',
    sourceName: 'Lookup desk',
    arguments: JSON.stringify(input),
  });
  assert.deepEqual(first.options, [
    { id: 'once', label: 'Allow once' },
    {
      id: 'always',
      label: 'Always allow Save a word',
      grant: {
        principal: { kind: 'app', id: 'other' },
        right: 'capability',
        subject: 'app:lookup/save_word',
        scope: 'always',
        pin: declaredPin(SAVE),
      },
    },
  ]);
  await daemon.client.asks.answer(first.id, { allow: false });
  await refusedWith(refusedCall, 'refused', 403, 'The person did not allow this call.');

  const allowed = daemon.client.capabilities.call('other', 'lookup_save_word', input);
  const second = await openAsk((a) => a.kind === 'tool' && a.id !== first.id);
  await daemon.client.asks.answer(second.id, { allow: true, option: 'always' });
  assert.deepEqual((await allowed).content, [{ kind: 'text', text: 'saved ember' }]);
  const grant = (await daemon.client.grants.list()).find(
    (g) => g.right === 'capability' && g.subject === 'app:lookup/save_word',
  );
  assert.ok(grant, 'Always allow minted a grant');
  assert.deepEqual(grant.principal, { kind: 'app', id: 'other' });
  assert.equal(grant.pin, declaredPin(SAVE));

  const third = await settles(daemon.client.capabilities.call('other', 'lookup_save_word', input));
  assert.deepEqual(
    third.content,
    [{ kind: 'text', text: 'saved ember' }],
    'the grant runs it without a card',
  );
  assert.deepEqual(await daemon.client.asks.list(), []);
});

test('outside a turn, an app without an agent runs only reads, and Auto reviews a change', async () => {
  assert.equal(
    textOf(
      (await settles(daemon.client.capabilities.call('quiet', 'lookup_find_word', { word: 'x' })))
        .content,
    ),
    'x: a word in the glossary',
  );
  await refusedWith(
    daemon.client.capabilities.call('quiet', 'lookup_save_word', { word: 'x', meaning: 'y' }),
    'refused',
    403,
    'refused: Quiet app has no agent, so it runs only what the person granted it, and Save a word is not granted',
  );

  const input = { word: 'ash', meaning: 'what is left' };
  const before = model.requests.length;
  assert.deepEqual(
    (await settles(daemon.client.capabilities.call('autoapp', 'lookup_save_word', input))).content,
    [{ kind: 'text', text: 'saved ash' }],
  );
  const review = model.requests
    .slice(before)
    .find((r) => r.response_format?.json_schema?.name === 'verdict');
  assert.ok(review, 'Auto sent the change to the reviewer');
  assert.ok(
    JSON.stringify(review.messages).includes(
      JSON.stringify(
        `The tool "Save a word" of Lookup desk, with the arguments:\n${JSON.stringify(input)}`,
      ).slice(1, -1),
    ),
  );
  const readsBefore = model.requests.length;
  await settles(daemon.client.capabilities.call('autoapp', 'lookup_find_word', { word: 'ash' }));
  assert.equal(model.requests.length, readsBefore, 'a read is not reviewed');

  model.respond((request) =>
    request.response_format?.json_schema?.name === 'verdict'
      ? {
          text: JSON.stringify({
            risk: 'high',
            authorization: 'explicitly_no',
            reason: 'Nobody asked for this change.',
          }),
        }
      : undefined,
  );
  try {
    await refusedWith(
      daemon.client.capabilities.call('autoapp', 'lookup_save_word', input),
      'refused',
      403,
      'refused by the review: Nobody asked for this change.',
    );
  } finally {
    model.respond(null);
  }
});

test('a provider switched off is listed by its summary only and refused until it is on again', async () => {
  await daemon.client.apps.disable('lookup');
  try {
    const find = await entry('reader', 'lookup_find_word');
    assert.equal(find?.state, 'unenabled');
    assert.equal(find?.parameters, undefined, 'no schema before the enable card is answered');
    assert.equal(find?.pin, undefined);
    assert.equal(find?.description, FIND.description.slice(0, 200));
    assert.equal((await entriesOf('reader')).find((e) => e.kind === 'view')?.state, 'unenabled');
    await refusedWith(
      daemon.client.capabilities.call('reader', 'lookup_find_word', { word: 'x' }),
      'refused',
      403,
      'refused: Lookup desk is installed and not enabled',
    );
    const found = await daemon.client.capabilities.search('reader', 'lookup_find_word');
    assert.equal(
      found.split('\n')[0],
      'lookup_find_word: Finds the meaning of one word in the local glossary. (not enabled)',
    );
  } finally {
    await daemon.client.apps.enable('lookup');
  }
  assert.equal((await entry('reader', 'lookup_find_word'))?.state, 'available');
});

test('the next turn tells the model that a provider switched on can be called now', async () => {
  await daemon.client.apps.disable('lookup');
  let session = '';
  try {
    const first = await runSession(daemon, model, 'reader', 'Before the desk is on.', [
      { text: 'one' },
    ]);
    session = first.session.id;
    const system = systemOf(model.turnRequests.at(-1)!);
    assert.ok(
      system.includes(
        '- lookup_find_word: Finds the meaning of one word in the local glossary. (not enabled)',
      ),
      system,
    );
    assert.ok(
      !system.includes('lookup_find_word(input:'),
      'no definition of a provider switched off',
    );
  } finally {
    await daemon.client.apps.enable('lookup');
  }
  await nextTurn(daemon, model, session, 'After the desk is on.', [{ text: 'two' }]);
  const second = model.turnRequests.at(-1)!;
  assert.ok(
    lastUserOf(second).includes(
      'Lookup desk is now enabled: lookup_find_word(word: string), lookup_save_word(word: string, meaning: string)',
    ),
    lastUserOf(second),
  );
  assert.ok(systemOf(second).includes(FIND_DECLARATION));
});

test("a turn finds another app's tool with its definition and calls it through the bridge, and by its own name", async () => {
  const { session, entries } = await runSession(daemon, model, 'reader', 'What does hearth mean?', [
    {
      toolCalls: [
        { name: 'tool_search', arguments: { queries: ['meaning of a word in the glossary'] } },
      ],
    },
    {
      toolCalls: [
        {
          name: 'tool_call',
          arguments: { calls: [{ name: 'lookup_find_word', arguments: { word: 'hearth' } }] },
        },
      ],
    },
    { toolCalls: [{ name: 'shouter_shout', arguments: { words: 'loud' } }] },
    { text: 'Hearth is a word in the glossary.' },
  ]);
  const found = results(entries);
  const search = found.find((r) => r.callId === preparedId(entries, 'tool_search'));
  const call = found.find((r) => r.callId === preparedId(entries, 'lookup_find_word'));
  const shout = found.find((r) => r.callId === preparedId(entries, 'shouter_shout'));
  assert.equal(search?.isError, false);
  assert.ok(textOf(search!.content).includes(FIND_DECLARATION), textOf(search!.content));
  assert.ok(
    (search!.structured?.found as string[]).includes('lookup_find_word'),
    JSON.stringify(search!.structured),
  );
  assert.equal(call?.isError, false);
  assert.equal(call?.outcome, 'completed');
  assert.deepEqual(call!.content[0], { kind: 'text', text: 'hearth: a word in the glossary' });
  assert.deepEqual(call!.structured, {
    principal: { kind: 'app', id: 'reader' },
    chain: [
      { kind: 'app', id: 'reader' },
      { kind: 'app', id: 'lookup' },
    ],
    origin: 'agent',
    session: session.id,
  });
  assert.deepEqual(shout?.content, [{ kind: 'text', text: 'LOUD' }]);
  const pins = entries
    .filter((e): e is Extract<Entry, { type: 'call.prepared' }> => e.type === 'call.prepared')
    .map((p) => [p.name, p.pin]);
  assert.deepEqual(
    pins.find(([name]) => name === 'lookup_find_word'),
    ['lookup_find_word', declaredPin(FIND)],
  );
  assert.deepEqual(
    pins.find(([name]) => name === 'shouter_shout'),
    ['shouter_shout', (await entry('reader', 'shouter_shout'))!.pin],
  );
  for (const request of model.turnRequests.slice(-4)) {
    assert.deepEqual(
      (request.tools ?? []).map((t) => t.function.name).sort(),
      [...BRIDGE].sort(),
      'the tools a model is offered stay the bridge tools',
    );
  }
  const system = systemOf(model.turnRequests.at(-1)!);
  assert.ok(system.includes('Tools you call with tool_call.'), system);
  assert.ok(system.includes(FIND_DECLARATION), system);
  assert.ok(
    system.includes('- glossary_define'),
    'a listing is named among the tools not ready to call',
  );
  const harness = await daemon.client.sessions.harness(session.id);
  assert.ok(harness.deferred.found.includes('lookup_find_word'), JSON.stringify(harness.deferred));
});

test('a call that no longer fits a changed tool is refused with its definition as it is now, and the retry runs', async () => {
  const { session, entries } = await runSession(daemon, model, 'reader', 'Find a word.', [
    {
      toolCalls: [
        {
          name: 'tool_call',
          arguments: { calls: [{ name: 'lookup_find_word', arguments: { word: 'w' } }] },
        },
      ],
    },
    { text: 'found' },
  ]);
  assert.equal(results(entries).at(-1)?.isError, false);
  const original = await readFile(join(lookupDir, 'app.json'), 'utf8');
  const manifest = JSON.parse(original) as typeof LOOKUP;
  const changed = {
    ...FIND,
    input: {
      type: 'object',
      properties: {
        word: { type: 'string', description: 'The word to look up' },
        language: { type: 'string', description: 'The language of the word' },
      },
      required: ['word', 'language'],
      additionalProperties: false,
    },
  };
  manifest.tools = [changed, SAVE, SECRET];
  await writeFile(join(lookupDir, 'app.json'), JSON.stringify(manifest, null, 2));
  try {
    await until('the changed schema reaches the catalogue', async () => {
      const found = await entry('reader', 'lookup_find_word');
      return found?.state === 'available' && found.pin === declaredPin(changed) ? found : null;
    });
    const retried = await nextTurn(daemon, model, session.id, 'Call it now.', [
      {
        toolCalls: [
          {
            name: 'tool_call',
            arguments: { calls: [{ name: 'lookup_find_word', arguments: { word: 'x' } }] },
          },
        ],
      },
      {
        toolCalls: [
          {
            name: 'tool_call',
            arguments: {
              calls: [{ name: 'lookup_find_word', arguments: { word: 'y', language: 'en' } }],
            },
          },
        ],
      },
      { text: 'done' },
    ]);
    const [stale, retry] = results(retried)
      .filter((r) =>
        retried.some(
          (e) =>
            e.type === 'call.prepared' && e.callId === r.callId && e.name === 'lookup_find_word',
        ),
      )
      .slice(-2);
    assert.equal(stale?.isError, true);
    const words = textOf(stale!.content);
    assert.ok(words.startsWith('refused: '), words);
    assert.ok(
      words.endsWith(
        [
          'Its definition as it is now:',
          '// Finds the meaning of one word in the local glossary. It answers the meaning and who asked.',
          'lookup_find_word(input: {',
          '  // The word to look up',
          '  word: string;',
          '  // The language of the word',
          '  language: string;',
          '})',
        ].join('\n'),
      ),
      words,
    );
    assert.equal(retry?.isError, false);
    assert.equal(textOf(retry!.content), 'y: a word in the glossary');
    assert.ok(
      lastUserOf(model.turnRequests.at(-3)!).includes(
        'The tools you can find through the bridge changed since your previous turn.',
      ),
      lastUserOf(model.turnRequests.at(-3)!),
    );
  } finally {
    await writeFile(join(lookupDir, 'app.json'), original);
    await until(
      'the schema is back',
      async () => (await entry('reader', 'lookup_find_word'))?.pin === declaredPin(FIND),
    );
  }
});

test('an agent that finds only a listed package gets a suggestion chip, and a call on it is refused in words', async () => {
  let run: { session: { id: string }; entries: Entry[] } | undefined;
  const events = await daemon.collectEvents(async () => {
    run = await runSession(daemon, model, 'reader', 'Define serendipity.', [
      { toolCalls: [{ name: 'tool_search', arguments: { queries: ['glossary_define'] } }] },
      {
        toolCalls: [
          {
            name: 'tool_call',
            arguments: { calls: [{ name: 'glossary_define', arguments: { word: 'serendipity' } }] },
          },
        ],
      },
      { text: 'It is not installed.' },
    ]);
  });
  const { session, entries } = run!;
  const [search, call] = results(entries);
  assert.ok(
    textOf(search!.content).endsWith(
      'Glossary Pro is not installed. The person can install it from the suggestion in the chat; call the tool after that.',
    ),
  );
  assert.equal(call?.isError, true);
  assert.equal(
    textOf(call!.content),
    'not installed: Glossary Pro is listed in the Marketplace and not installed; the person can install it from the suggestion in the chat',
  );
  const suggestions = events.filter((e) => e.type === 'suggestion');
  assert.ok(suggestions.length >= 2, `suggestions: ${JSON.stringify(suggestions)}`);
  for (const s of suggestions) {
    assert.deepEqual(
      s.type === 'suggestion' && { session: s.session, entry: s.entry, name: s.name },
      { session: session.id, entry: 'glossary', name: 'Glossary Pro' },
    );
  }
  assert.deepEqual(await daemon.client.asks.list(), [], 'a suggestion is a chip, never a card');
});

test("inside a turn, Supervised asks before another app's tool changes something", async () => {
  model.queue(
    {
      toolCalls: [
        {
          name: 'tool_call',
          arguments: {
            calls: [{ name: 'lookup_save_word', arguments: { word: 'flint', meaning: 'a stone' } }],
          },
        },
      ],
    },
    { text: 'saved' },
  );
  const session = await daemon.client.sessions.create({
    app: 'careful',
    message: { parts: [{ kind: 'text', text: 'Save flint.' }] },
  });
  const ask = await openAsk((a) => a.kind === 'tool' && a.session === session.id);
  assert.deepEqual(ask.principal, { kind: 'app', id: 'careful' });
  assert.deepEqual(ask.chain, [
    { kind: 'app', id: 'careful' },
    { kind: 'app', id: 'lookup' },
  ]);
  assert.deepEqual(ask.facts, {
    tool: 'lookup_save_word',
    title: 'Save a word',
    source: 'lookup',
    sourceName: 'Lookup desk',
    arguments: JSON.stringify({ word: 'flint', meaning: 'a stone' }),
  });
  await daemon.client.asks.answer(ask.id, { allow: true, option: 'once' });
  const entries = await daemon.waitFor(session.id, (es) =>
    es.some((e) => e.type === 'turn.finished'),
  );
  const decision = entries.find((e) => e.type === 'consent.decision');
  assert.equal(decision?.type === 'consent.decision' && decision.decidedBy, 'person');
  assert.deepEqual(results(entries)[0]!.content, [{ kind: 'text', text: 'saved flint' }]);
  assert.equal(
    (await daemon.client.grants.list()).some(
      (g) => g.principal.kind === 'app' && g.principal.id === 'careful' && g.right === 'capability',
    ),
    false,
    'allow once mints no grant',
  );

  const granted = await runSession(daemon, model, 'other', 'Save flint as other.', [
    {
      toolCalls: [
        {
          name: 'tool_call',
          arguments: {
            calls: [{ name: 'lookup_save_word', arguments: { word: 'flint', meaning: 'a stone' } }],
          },
        },
      ],
    },
    { text: 'saved' },
  ]);
  const byGrant = granted.entries.find((e) => e.type === 'consent.decision');
  assert.equal(
    byGrant?.type === 'consent.decision' && byGrant.decidedBy,
    'grant',
    'the grant minted outside a turn covers the same tool inside one',
  );
});
