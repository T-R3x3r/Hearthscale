/**
 * The attachment layer: `/hello` before a token, with a nonce and with an
 * attachment token; the loopback Host check and CORS; registering with the
 * bootstrap token; unknown, ended and detached tokens; the grace an
 * attachment lives on without its stream; the authority log; the event
 * stream with its replay, resync, text deltas and realm filter; surface
 * commands and their executor; the notices kept for the next window; and
 * `POST /shutdown`.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { chatApp, linkApp, writeApp } from '../../lib/fixtures.ts';
import {
  attach,
  authorityFile,
  bootstrapOf,
  discoveryFile,
  exited,
  logLines,
  openStream,
  until,
  withHost,
  type Attachment,
} from '../../lib/attach.ts';
import {
  PLATFORM_API,
  type AttachedHello,
  type AuthorityEntry,
  type Entry,
  type PlatformEvent,
  type SurfaceCommand,
} from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;
/** Every attachment a test registered, so the window tests can end them. */
const mine: Attachment[] = [];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UNAUTHORIZED = { error: 'unauthorized', message: 'no live attachment holds this token' };

async function register(commands: boolean): Promise<Attachment> {
  const attachment = await attach(daemon.url, daemon.dataRoot, commands);
  mine.push(attachment);
  return attachment;
}

async function helloWith(
  token?: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(`${daemon.url}/hello`, {
    ...(token && { headers: { authorization: `Bearer ${token}` } }),
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

async function attachedHello(token: string): Promise<AttachedHello> {
  const answer = await helloWith(token);
  assert.equal(answer.status, 200);
  return answer.body as unknown as AttachedHello;
}

function text(entry: Entry | undefined): string {
  assert.ok(entry && entry.type === 'agent.message', 'an agent message');
  return entry.parts
    .filter((p) => p.kind === 'text')
    .map((p) => (p as { text: string }).text)
    .join('');
}

const isEntry = (e: PlatformEvent): e is Extract<PlatformEvent, { type: 'entry' }> =>
  e.type === 'entry';
const isDelta = (e: PlatformEvent): e is Extract<PlatformEvent, { type: 'text.delta' }> =>
  e.type === 'text.delta';
const isCommand = (e: PlatformEvent): e is Extract<PlatformEvent, { type: 'surface.command' }> =>
  e.type === 'surface.command';
const isNotify = (e: PlatformEvent): e is Extract<PlatformEvent, { type: 'notify' }> =>
  e.type === 'notify';

/** The authority entries appended after a sequence number. */
async function authorityAfter(seq: number): Promise<AuthorityEntry[]> {
  return daemon.client.authority(seq);
}

async function lastAuthoritySeq(): Promise<number> {
  return authorityFile(daemon.dataRoot).at(-1)?.seq ?? 0;
}

/** Waits for a session's turn to end, read through one attachment. */
async function finished(
  client: Attachment['client'],
  session: string,
  turns = 1,
): Promise<Entry[]> {
  return until(
    () => client.sessions.entries(session),
    (es) => es.filter((e) => e.type === 'turn.finished').length >= turns,
    `turn ${turns} of ${session} finishing`,
    60_000,
  );
}

const SURFACER = {
  id: 'surfacer',
  name: 'Surfacer',
  version: '1.0.0',
  description: 'Drives the tab of its conversation and posts notices.',
  environment: { kind: 'process' },
  uses: ['surface', 'notifications'],
  tools: [
    {
      name: 'show_tab',
      title: 'Show the tab',
      description: 'Shows the conversation tab.',
      input: { type: 'object', properties: { note: { type: 'string' } } },
      mutating: false,
      outbound: false,
    },
    {
      name: 'ping',
      title: 'Ping',
      description: 'Posts a notice.',
      input: { type: 'object', properties: { body: { type: 'string' } } },
      mutating: false,
      outbound: false,
    },
  ],
  agent: {
    name: 'Surfacer agent',
    model: { kind: 'chat', tools: true },
    prompt: ['prompt.md'],
    tools: ['show_tab', 'ping'],
  },
  contributes: { main: { kind: 'chat', title: 'Surfacer' } },
};

const SURFACER_BACKEND = `let ctx;
module.exports = {
  activate(context) {
    ctx = context;
  },
  tools: {
    async show_tab(input) {
      const answer = await ctx.surface.command('show', { note: input.note ?? null });
      return JSON.stringify(answer);
    },
    async ping(input, run) {
      await ctx.notify({ title: 'Ping', body: String(input.body), session: run.context.session });
      return 'pinged';
    },
  },
};
`;

before(async () => {
  ({ daemon, model } = await startWithModel());
  await chatApp(daemon, 'alpha');
  await chatApp(daemon, 'beta');
  await chatApp(daemon, 'writer', { tools: ['write'], roots: ['workspace'] });
  const dir = await writeApp(daemon, SURFACER, {
    'prompt.md': 'You drive the tab.',
    'backend.js': SURFACER_BACKEND,
  });
  const surfacer = await linkApp(daemon, dir);
  assert.equal(surfacer.state, 'enabled');
  assert.equal(surfacer.available, true, surfacer.reason);
  await daemon.client.levels.set('surfacer', 'skip');
});

after(async () => {
  await daemon?.stop();
});

test('/hello before any token answers the api and the instance only', async () => {
  const plain = await helloWith();
  assert.equal(plain.status, 200);
  assert.deepEqual(Object.keys(plain.body).sort(), ['api', 'instanceId']);
  assert.equal(plain.body.api, PLATFORM_API);
  assert.match(String(plain.body.instanceId), UUID);
  for (const token of [randomBytes(32).toString('hex'), bootstrapOf(daemon.dataRoot)]) {
    const answer = await helloWith(token);
    assert.equal(answer.status, 200, 'a token that names no attachment is not refused here');
    assert.deepEqual(answer.body, plain.body, 'and it adds nothing');
  }
});

test('/hello with a nonce proves the bootstrap token', async () => {
  const bootstrap = bootstrapOf(daemon.dataRoot);
  const nonces = [randomBytes(16).toString('hex'), randomBytes(16).toString('hex')];
  const proofs: string[] = [];
  for (const nonce of nonces) {
    const res = await fetch(`${daemon.url}/hello?nonce=${nonce}`);
    const body = (await res.json()) as Record<string, unknown>;
    assert.deepEqual(Object.keys(body).sort(), ['api', 'instanceId', 'proof']);
    assert.equal(body.proof, createHmac('sha256', bootstrap).update(nonce).digest('hex'));
    assert.notEqual(
      body.proof,
      createHmac('sha256', randomBytes(32).toString('hex')).update(nonce).digest('hex'),
    );
    proofs.push(String(body.proof));
  }
  assert.notEqual(proofs[0], proofs[1], 'each nonce has its own proof');
  const withToken = await fetch(`${daemon.url}/hello?nonce=${nonces[0]}`, {
    headers: { authorization: `Bearer ${daemon.token}` },
  });
  const attached = (await withToken.json()) as AttachedHello;
  assert.equal(attached.proof, proofs[0], 'the proof rides beside the attached view');
  assert.equal(typeof attached.seq, 'number');
});

test('/hello with an attachment token adds the attached view', async () => {
  const hello = await attachedHello(daemon.token);
  assert.deepEqual(Object.keys(hello).sort(), [
    'api',
    'attachments',
    'environments',
    'instanceId',
    'running',
    'sandbox',
    'seq',
  ]);
  assert.equal(hello.api, PLATFORM_API);
  assert.ok(Number.isInteger(hello.seq) && hello.seq >= 0);
  assert.deepEqual(
    hello.attachments.find((a) => a.id === daemon.surfaceId),
    { id: daemon.surfaceId, commands: true },
    'the harness window is listed with commands',
  );
  assert.deepEqual(hello.running, []);
  assert.equal(hello.sandbox.enforced, true, hello.sandbox.status);
  assert.deepEqual(hello.sandbox.tries, { keychain: 'blocked', port: 'blocked', node: 'ran' });
  assert.equal(hello.environments.length, 1);
  assert.equal(hello.environments[0]!.kind, 'process');
  const enforces = hello.environments[0]!.enforces;
  for (const key of ['files', 'network', 'listen', 'children'] as const) {
    assert.equal(typeof enforces[key], 'boolean', key);
  }
  const environment = await daemon.client.apps.environment('surfacer');
  assert.deepEqual(environment.enforces, enforces, 'the same enforcement an app reads');

  // `seq` is the last sequence number handed out: a new entry takes the next.
  const session = await daemon.client.sessions.create({ app: 'alpha', title: 'Seq probe' });
  const entries = await daemon.client.sessions.entries(session.id);
  const seq = (await attachedHello(daemon.token)).seq;
  assert.equal(seq, Math.max(...entries.map((e) => e.seq)));
  await daemon.client.sessions.delete(session.id);
});

test('a request under a Host that is not loopback is refused before anything else', async () => {
  for (const host of ['evil.example', `evil.example:${daemon.port}`, 'localhost.evil.example']) {
    for (const path of ['/hello', '/levels', '/surfaces']) {
      const answer = await withHost(
        daemon.port,
        path === '/surfaces' ? 'POST' : 'GET',
        path,
        host,
        {
          authorization: `Bearer ${path === '/surfaces' ? bootstrapOf(daemon.dataRoot) : daemon.token}`,
        },
      );
      assert.equal(answer.status, 403, `${host} ${path}`);
      assert.deepEqual(answer.body, {
        error: 'refused',
        message: `the daemon does not answer to the host ${host}`,
      });
    }
  }
  for (const host of [
    `127.0.0.1:${daemon.port}`,
    `localhost:${daemon.port}`,
    `[::1]:${daemon.port}`,
    'localhost',
  ]) {
    const answer = await withHost(daemon.port, 'GET', '/levels', host, {
      authorization: `Bearer ${daemon.token}`,
    });
    assert.equal(answer.status, 200, host);
  }
});

test('CORS is answered before the token is checked', async () => {
  const preflight = await withHost(
    daemon.port,
    'OPTIONS',
    '/sessions',
    `127.0.0.1:${daemon.port}`,
    {
      origin: 'http://page.localhost',
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'authorization, content-type',
    },
  );
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers['access-control-allow-origin'], '*');
  assert.equal(preflight.headers['access-control-allow-headers'], 'authorization,content-type');
  const refused = await withHost(daemon.port, 'GET', '/levels', `127.0.0.1:${daemon.port}`, {
    origin: 'http://page.localhost',
  });
  assert.equal(refused.status, 401);
  assert.equal(refused.headers['access-control-allow-origin'], '*');
  assert.deepEqual(refused.body, UNAUTHORIZED);
});

test('registering an attachment takes the bootstrap token and a boolean commands', async () => {
  const post = (token: string | null, body: string | undefined) =>
    fetch(`${daemon.url}/surfaces`, {
      method: 'POST',
      headers: {
        ...(token && { authorization: `Bearer ${token}` }),
        'content-type': 'application/json',
      },
      ...(body !== undefined && { body }),
    }).then(async (res) => ({ status: res.status, body: await res.json() }));
  const needsBootstrap = {
    error: 'unauthorized',
    message: 'registering an attachment needs the bootstrap token',
  };
  const before = await lastAuthoritySeq();
  for (const token of [null, daemon.token, randomBytes(32).toString('hex')]) {
    assert.deepEqual(await post(token, '{"commands":true}'), { status: 401, body: needsBootstrap });
  }
  const bootstrap = bootstrapOf(daemon.dataRoot);
  const invalid = { error: 'invalid', message: 'commands is true or false' };
  for (const body of ['{}', '{"commands":"true"}', '{"commands":1}', 'not json', undefined]) {
    assert.deepEqual(await post(bootstrap, body), { status: 400, body: invalid }, String(body));
  }
  assert.deepEqual(await authorityAfter(before), [], 'a refused registration records nothing');

  const a = await post(bootstrap, '{"commands":false}');
  const b = await post(bootstrap, '{"commands":true}');
  assert.equal(a.status, 201);
  assert.equal(b.status, 201);
  for (const answer of [a, b]) {
    assert.deepEqual(Object.keys(answer.body).sort(), ['surface', 'token']);
    assert.deepEqual(Object.keys(answer.body.surface).sort(), ['commands', 'id']);
    assert.match(answer.body.surface.id, UUID);
    assert.match(answer.body.token, /^[0-9a-f]{64}$/);
  }
  assert.equal(a.body.surface.commands, false);
  assert.equal(b.body.surface.commands, true);
  assert.notEqual(a.body.surface.id, b.body.surface.id);
  assert.notEqual(a.body.token, b.body.token);
  const listed = (await attachedHello(a.body.token)).attachments;
  assert.deepEqual(
    listed.filter((x) => x.id === a.body.surface.id || x.id === b.body.surface.id),
    [a.body.surface, b.body.surface],
  );
  const acts = await authorityAfter(before);
  assert.deepEqual(
    acts.map(({ type, by, ...rest }) => ({ type, by, id: (rest as { id: string }).id })),
    [
      {
        type: 'surface.registered',
        by: { kind: 'surface', id: a.body.surface.id },
        id: a.body.surface.id,
      },
      {
        type: 'surface.registered',
        by: { kind: 'surface', id: b.body.surface.id },
        id: b.body.surface.id,
      },
    ],
  );
  assert.deepEqual(
    acts.map((e) => (e as { commands?: boolean }).commands),
    [false, true],
  );
  for (const answer of [a, b]) {
    const detached = await daemon.raw(
      'DELETE',
      `/surfaces/${answer.body.surface.id}`,
      undefined,
      answer.body.token,
    );
    assert.equal(detached.status, 200);
  }
});

test('a missing, unknown or bootstrap token is refused on every route', async () => {
  const routes: [string, string, unknown?][] = [
    ['GET', '/levels'],
    ['GET', '/authority'],
    ['GET', '/events'],
    ['GET', '/sessions'],
    ['GET', '/apps'],
    ['GET', '/asks'],
    ['POST', '/tokens', { app: 'alpha', instance: 'x' }],
    ['POST', '/shutdown'],
    ['DELETE', `/surfaces/${daemon.surfaceId}`],
    ['POST', '/surfaces/commands/any', { result: 1 }],
    ['GET', '/no-such-route'],
  ];
  const bogus = randomBytes(32).toString('hex');
  for (const [method, path, body] of routes) {
    const none = await fetch(`${daemon.url}${path}`, { method });
    assert.equal(none.status, 401, `${method} ${path} without a token`);
    assert.deepEqual(await none.json(), UNAUTHORIZED);
    for (const token of [bogus, bogus, bootstrapOf(daemon.dataRoot)]) {
      const answer = await daemon.raw(method, path, body, token);
      assert.equal(answer.status, 401, `${method} ${path}`);
      assert.deepEqual(answer.body, UNAUTHORIZED);
    }
  }
  assert.equal((await attachedHello(daemon.token)).api, PLATFORM_API, 'the daemon still runs');
  const lines = logLines(daemon.dataRoot).filter((l) => l.includes(bogus.slice(0, 8)));
  assert.equal(lines.length, 1, 'one log line per refused token');
  assert.match(
    lines[0]!,
    new RegExp(
      `WARN  \\[auth\\] unauthorized: token ${bogus.slice(0, 8)}… names no live attachment$`,
    ),
  );
  assert.ok(
    logLines(daemon.dataRoot).every((l) => !l.includes(bogus.slice(8, 20))),
    'the log never holds the whole token',
  );
});

test('an attachment detaches itself and nobody else', async () => {
  const a = await register(false);
  const b = await register(false);
  const before = await lastAuthoritySeq();
  for (const target of [b.id, daemon.surfaceId, 'not-an-attachment']) {
    const refused = await daemon.raw('DELETE', `/surfaces/${target}`, undefined, a.token);
    assert.equal(refused.status, 403, target);
    assert.deepEqual(refused.body, {
      error: 'scope',
      message: 'an attachment detaches only itself',
    });
  }
  assert.equal((await attachedHello(b.token)).api, PLATFORM_API, 'b is still live');
  const done = await daemon.raw('DELETE', `/surfaces/${b.id}`, undefined, b.token);
  assert.deepEqual(done, { status: 200, body: { detached: true }, text: '{"detached":true}' });
  for (const [method, path] of [
    ['GET', '/levels'],
    ['GET', '/hello'],
    ['DELETE', `/surfaces/${b.id}`],
    ['GET', '/events'],
  ] as const) {
    const answer = await daemon.raw(method, path, undefined, b.token);
    if (path === '/hello') {
      assert.deepEqual(Object.keys(answer.body as object).sort(), ['api', 'instanceId']);
    } else {
      assert.equal(answer.status, 401, `${method} ${path} with the detached token`);
      assert.deepEqual(answer.body, UNAUTHORIZED);
    }
  }
  const listed = (await attachedHello(a.token)).attachments.map((x) => x.id);
  assert.ok(!listed.includes(b.id));
  assert.ok(listed.includes(a.id));
  const acts = await until(
    () => authorityAfter(before),
    (es) => es.length >= 1,
    'the detach being recorded',
  );
  assert.deepEqual(
    acts.map(({ seq: _s, at: _a, ...rest }) => rest),
    [{ by: { kind: 'core' }, type: 'surface.detached', id: b.id, reason: 'detached' }],
  );
  await a.client.detach(a.id);
});

test("an ended attachment's open stream carries nothing more", async () => {
  const window = await register(true);
  const stream = await openStream(daemon.url, window.token);
  await window.client.levels.set('alpha', 'auto');
  await stream.waitFor((e) => e.type === 'level.changed', 'level.changed while attached');
  await window.client.detach(window.id);
  const seen = stream.events.length;
  await daemon.client.levels.set('alpha', null);
  await daemon.client.sessions.create({ app: 'alpha', title: 'After the detach' });
  await new Promise((r) => setTimeout(r, 800));
  assert.deepEqual(
    stream.events.slice(seen),
    [],
    'a detached window receives no frame of what happens after',
  );
  await stream.close();
});

test("a realm's open stream carries nothing more once its app is disabled", async () => {
  const window = await register(true);
  const realm = await window.client.tokens.realm('beta', 'guest-beta');
  const stream = await openStream(daemon.url, realm);
  try {
    await daemon.client.apps.disable('beta');
    await until(
      () => daemon.raw('GET', '/apps', undefined, realm),
      (a) => a.status === 401,
      'the realm token ending with its app',
    );
    await daemon.client.apps.enable('beta');
    const seen = stream.events.length;
    model.queue({ text: 'Beta again.' });
    const session = await daemon.client.sessions.create({
      app: 'beta',
      message: { parts: [{ kind: 'text', text: 'Speak once more.' }] },
    });
    await finished(daemon.client, session.id);
    await new Promise((r) => setTimeout(r, 500));
    assert.deepEqual(
      stream.events.slice(seen).filter((e) => e.type !== 'app.changed'),
      [],
      "an ended realm receives none of its app's conversation",
    );
  } finally {
    await stream.close();
    await window.client.detach(window.id);
  }
});

test('an attachment lives while its stream is open, and for the grace after', async () => {
  const before = await lastAuthoritySeq();
  const silent = await register(false);
  const holder = await register(false);
  let stream = await openStream(daemon.url, holder.token);
  const started = Date.now();
  await until(
    () => daemon.raw('GET', '/levels', undefined, silent.token),
    (a) => a.status === 401,
    'the attachment with no stream ending',
    20_000,
  );
  const lived = Date.now() - started;
  assert.ok(lived >= 9_000, `ended after the grace, not at once (${lived} ms)`);
  assert.equal(
    (await daemon.raw('GET', '/levels', undefined, holder.token)).status,
    200,
    'the attachment holding a stream is live past the grace',
  );

  // A dropped stream reopened inside the grace keeps the attachment.
  await stream.close();
  await new Promise((r) => setTimeout(r, 2_000));
  stream = await openStream(daemon.url, holder.token);
  const reopened = Date.now();
  await new Promise((r) => setTimeout(r, 10_500));
  const hello = await attachedHello(holder.token);
  assert.ok(
    hello.attachments.some((a) => a.id === holder.id),
    'same id after the reopen',
  );
  assert.ok(Date.now() - reopened >= 10_000);

  await stream.close();
  const closed = Date.now();
  await until(
    () => daemon.raw('GET', '/levels', undefined, holder.token),
    (a) => a.status === 401,
    'the attachment ending after its stream closed',
    20_000,
  );
  assert.ok(Date.now() - closed >= 9_000, 'the grace ran after the stream closed');
  const detached = (await authorityAfter(before)).filter(
    (e) => e.type === 'surface.detached' && (e.id === silent.id || e.id === holder.id),
  );
  assert.deepEqual(
    detached.map((e) => ({
      by: e.by,
      id: (e as { id: string }).id,
      reason: (e as { reason: string }).reason,
    })),
    [
      { by: { kind: 'core' }, id: silent.id, reason: 'closed' },
      { by: { kind: 'core' }, id: holder.id, reason: 'closed' },
    ],
  );
});

test('the authority log answers after a cursor, 500 at a time, as the file holds it', async () => {
  const file = authorityFile(daemon.dataRoot);
  assert.deepEqual(
    file.map((e) => e.seq),
    file.map((_, i) => i + 1),
    'the sequence starts at 1 and has no gap',
  );
  const { at: _at, ...first } = file[0]!;
  assert.deepEqual(first, {
    seq: 1,
    by: { kind: 'core' },
    type: 'token.minted',
    kind: 'bootstrap',
  });
  assert.deepEqual(file[1]!.type, 'surface.registered');
  assert.deepEqual(file[1]!.by, { kind: 'surface', id: daemon.surfaceId });
  assert.ok(file.every((e) => !Number.isNaN(Date.parse(e.at))));
  assert.deepEqual(await daemon.client.authority(0), file.slice(0, 500));
  assert.deepEqual(await daemon.client.authority(3), file.slice(3, 503));
  assert.deepEqual((await daemon.raw('GET', '/authority?after=abc')).body, file.slice(0, 500));
  assert.deepEqual(await daemon.client.authority(file.length + 10), []);

  // Each act announces its number on the stream.
  const stream = await openStream(daemon.url, daemon.token);
  const bootstrap = bootstrapOf(daemon.dataRoot);
  const pairs = 260;
  for (let i = 0; i < pairs; i++) {
    const res = await fetch(`${daemon.url}/surfaces`, {
      method: 'POST',
      headers: { authorization: `Bearer ${bootstrap}`, 'content-type': 'application/json' },
      body: '{"commands":false}',
    });
    const { surface, token } = (await res.json()) as { surface: { id: string }; token: string };
    assert.equal(
      (await daemon.raw('DELETE', `/surfaces/${surface.id}`, undefined, token)).status,
      200,
    );
  }
  const total = file.length + pairs * 2;
  await stream.waitFor(
    (e) => e.type === 'authority.appended' && e.seq === total,
    `authority.appended ${total}`,
  );
  const announced = stream.events.flatMap((e) => (e.type === 'authority.appended' ? [e.seq] : []));
  assert.deepEqual(
    announced,
    Array.from({ length: pairs * 2 }, (_, i) => file.length + i + 1),
    'one frame per act, in order',
  );
  await stream.close();
  const page = await daemon.client.authority(0);
  assert.equal(page.length, 500, 'one answer holds at most 500 acts');
  assert.deepEqual(
    page.map((e) => e.seq),
    Array.from({ length: 500 }, (_, i) => i + 1),
  );
  const rest = await daemon.client.authority(500);
  assert.deepEqual(rest, authorityFile(daemon.dataRoot).slice(500));
  assert.equal(rest.at(-1)!.seq, total);
});

test('the event stream replays from after and then follows live', async () => {
  const start = (await attachedHello(daemon.token)).seq;
  model.queue({ text: 'The replayed answer.' });
  const session = await daemon.client.sessions.create({
    app: 'alpha',
    message: { parts: [{ kind: 'text', text: 'Replay this.' }] },
  });
  const entries = await daemon.waitFor(session.id, (es) =>
    es.some((e) => e.type === 'session.title'),
  );
  const expected = entries.filter((e) => e.seq > start);
  assert.ok(expected.length >= 6, 'the turn wrote its entries');

  const stream = await openStream(daemon.url, daemon.token, start);
  const last = expected.at(-1)!.seq;
  await stream.waitFor((e) => isEntry(e) && e.entry.seq === last, `the entry ${last}`);
  const replayed = stream.events.filter(isEntry).map((e) => e.entry);
  assert.deepEqual(
    replayed,
    expected,
    'every entry after the cursor, in order, as the log holds it',
  );

  const renamed = await daemon.client.sessions.patch(session.id, { title: 'Renamed live' });
  assert.equal(renamed.title, 'Renamed live');
  const live = await stream.waitFor(
    (e) => isEntry(e) && e.entry.type === 'session.title' && e.entry.title === 'Renamed live',
    'the live title entry',
  );
  assert.ok(isEntry(live) && live.entry.seq > last);
  await new Promise((r) => setTimeout(r, 300));
  const seqs = stream.events.filter(isEntry).map((e) => e.entry.seq);
  assert.deepEqual(seqs, [...new Set(seqs)], 'no entry arrives twice');
  assert.equal(stream.endedByDaemon(), false, 'the stream stays open after the replay');
  await stream.close();

  // From the current seq, or with no cursor, nothing is replayed.
  for (const cursor of [(await attachedHello(daemon.token)).seq, undefined, 'abc']) {
    const fresh = await openStream(daemon.url, daemon.token, cursor);
    await new Promise((r) => setTimeout(r, 400));
    assert.deepEqual(fresh.events.filter(isEntry), [], `nothing replayed for ${String(cursor)}`);
    await fresh.close();
  }
});

test('a cursor beyond the current seq answers resync and ends the stream', async () => {
  const seq = (await attachedHello(daemon.token)).seq;
  for (const cursor of [seq + 1, seq + 100_000]) {
    const stream = await openStream(daemon.url, daemon.token, cursor);
    await Promise.race([
      stream.ended,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('the stream stayed open')), 10_000),
      ),
    ]);
    assert.deepEqual(stream.events, [{ type: 'resync' }]);
    assert.equal(stream.endedByDaemon(), true);
  }
});

test('the text deltas of one part arrive whole, in order, beside the entries', async () => {
  const stream = await openStream(daemon.url, daemon.token);
  const reasoning = 'First I weigh the question, then I answer it plainly.';
  const answer =
    'The answer arrives in many small pieces, and every piece reaches the window in the order the model sent it, with nothing lost and nothing doubled.';
  model.queue({ reasoning, text: answer, chunkDelayMs: 15, delayMs: 800 });
  const session = await daemon.client.sessions.create({ app: 'alpha' });
  await daemon.client.sessions.post(session.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Stream it.' }],
  });
  const running = await until(
    () => attachedHello(daemon.token),
    (h) => h.running.includes(session.id),
    'the session being listed as running',
  );
  assert.deepEqual(running.running, [session.id]);
  await stream.waitFor(
    (e) => isEntry(e) && e.entry.session === session.id && e.entry.type === 'turn.finished',
    'turn.finished',
    60_000,
  );
  await until(
    () => attachedHello(daemon.token),
    (h) => h.running.length === 0,
    'the turn leaving running',
  );
  const mineOnly = stream.events.filter(
    (e) =>
      (isEntry(e) && e.entry.session === session.id) || (isDelta(e) && e.session === session.id),
  );
  const deltas = mineOnly.filter(isDelta);
  const started = mineOnly.find((e) => isEntry(e) && e.entry.type === 'turn.started');
  assert.ok(started && isEntry(started) && started.entry.type === 'turn.started');
  const turn = started.entry.turn;
  assert.ok(deltas.length > 0);
  assert.ok(
    deltas.every((d) => d.turn === turn),
    'every delta names the turn',
  );
  const parts = new Set(deltas.map((d) => d.partId));
  assert.equal(parts.size, 1, 'one model round streams one part');
  assert.equal(
    deltas
      .filter((d) => d.reasoning)
      .map((d) => d.delta)
      .join(''),
    reasoning,
  );
  assert.equal(
    deltas
      .filter((d) => !d.reasoning)
      .map((d) => d.delta)
      .join(''),
    answer,
  );
  assert.ok(
    deltas.every((d) => d.reasoning === undefined || d.reasoning === true),
    'the reasoning flag is true or absent',
  );
  const firstText = deltas.findIndex((d) => !d.reasoning);
  assert.ok(
    deltas.slice(firstText).every((d) => !d.reasoning),
    'the reasoning streams first, then the text',
  );
  const order = mineOnly.map((e) => (isEntry(e) ? e.entry.type : 'delta'));
  assert.ok(order.indexOf('turn.started') < order.indexOf('delta'), 'turn.started comes first');
  assert.ok(order.lastIndexOf('delta') < order.indexOf('agent.message'), 'the message after');
  const entries = await daemon.client.sessions.entries(session.id);
  assert.equal(text(entries.find((e) => e.type === 'agent.message')), answer);
  const snapshots = entries.filter((e) => e.type === 'agent.part');
  assert.ok(snapshots.length > 0);
  assert.ok(
    snapshots.every((e) => e.type === 'agent.part' && e.partId === [...parts][0]),
    'the snapshots name the part the deltas stream',
  );
  await stream.close();
});

test("a realm token's stream carries its own app's events and nothing else", async () => {
  const window = await register(true);
  const windowStream = await openStream(daemon.url, window.token);
  const before = await lastAuthoritySeq();
  const refusedMint = await daemon.raw(
    'POST',
    '/tokens',
    { app: 'no-such-app', instance: 'g' },
    window.token,
  );
  assert.deepEqual(refusedMint.body, { error: 'refused', message: 'no app "no-such-app"' });
  assert.deepEqual((await daemon.raw('POST', '/tokens', { app: 'alpha' }, window.token)).body, {
    error: 'invalid',
    message: 'instance is required',
  });
  const realm = await window.client.tokens.realm('alpha', 'guest-alpha');
  assert.match(realm, /^[0-9a-f]{64}$/);
  const minted = await authorityAfter(before);
  assert.deepEqual(
    minted.map(({ seq: _s, at: _a, ...rest }) => rest),
    [{ by: { kind: 'surface', id: window.id }, type: 'token.minted', kind: 'realm', app: 'alpha' }],
  );

  const hello = await helloWith(realm);
  assert.deepEqual(
    Object.keys(hello.body).sort(),
    ['api', 'instanceId'],
    'a realm is not a window',
  );
  for (const [method, path, body] of [
    ['GET', '/authority'],
    ['POST', '/shutdown'],
    ['DELETE', `/surfaces/${window.id}`],
    ['POST', '/tokens', { app: 'alpha', instance: 'other' }],
    ['POST', '/surfaces/commands/any', {}],
    ['GET', '/levels'],
  ] as [string, string, unknown?][]) {
    const answer = await daemon.raw(method, path, body, realm);
    assert.equal(answer.status, 403, `${method} ${path}`);
    assert.deepEqual(answer.body, {
      error: 'scope',
      message: 'this route is not open to the realm scope',
    });
  }
  assert.equal((await attachedHello(window.token)).api, PLATFORM_API, 'the window is untouched');

  const seqAtOpen = (await attachedHello(window.token)).seq;
  const realmStream = await openStream(daemon.url, realm, 0);
  const alphaSession = await daemon.client.sessions.create({ app: 'alpha', title: 'Alpha talk' });
  const betaSession = await daemon.client.sessions.create({ app: 'beta', title: 'Beta talk' });
  model.queue({ text: 'Beta answers first.' }, { text: 'Alpha answers second.' });
  await daemon.client.sessions.post(betaSession.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Beta, speak.' }],
  });
  await finished(daemon.client, betaSession.id);
  await daemon.client.sessions.post(alphaSession.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Alpha, speak.' }],
  });
  await finished(daemon.client, alphaSession.id);
  await daemon.client.levels.set('beta', 'auto');
  await daemon.client.grants.add({
    principal: { kind: 'app', id: 'beta' },
    right: 'net.host',
    subject: 'example.org',
  });
  await daemon.client.apps.disable('beta');
  await daemon.client.apps.enable('beta');
  await windowStream.waitFor(
    (e) => e.type === 'app.changed' && e.id === 'beta' && e.state === 'enabled',
    'beta enabled again',
  );
  await realmStream.waitFor((e) => e.type === 'grant.changed', 'grant.changed');
  await realmStream.waitFor(
    (e) => isEntry(e) && e.entry.session === alphaSession.id && e.entry.type === 'turn.finished',
    "alpha's turn.finished",
  );
  await new Promise((r) => setTimeout(r, 500));

  const summary = (e: PlatformEvent) =>
    isEntry(e) ? e.entry.session : 'session' in e ? String(e.session) : null;
  for (const event of realmStream.events) {
    if (isEntry(event) || isDelta(event) || event.type === 'session.changed') {
      assert.equal(summary(event), alphaSession.id, `a realm of alpha saw ${event.type} of beta`);
    }
    if (event.type === 'app.changed') assert.equal(event.id, 'alpha');
  }
  const realmTypes = new Set(realmStream.events.map((e) => e.type));
  for (const type of ['level.changed', 'authority.appended', 'surface.command']) {
    assert.ok(!realmTypes.has(type as PlatformEvent['type']), `the realm saw ${type}`);
  }
  assert.ok(realmTypes.has('text.delta'), 'the realm saw its own deltas');
  const realmEntries = realmStream.events.filter(isEntry).map((e) => e.entry);
  assert.ok(
    realmEntries.every((e) => e.seq > seqAtOpen),
    'a realm stream replays nothing, whatever its cursor',
  );
  assert.ok(realmEntries.some((e) => e.type === 'user.message'));
  const windowTypes = new Set(windowStream.events.map((e) => e.type));
  for (const type of ['level.changed', 'authority.appended', 'grant.changed', 'app.changed']) {
    assert.ok(windowTypes.has(type as PlatformEvent['type']), `the window saw ${type}`);
  }
  assert.ok(
    windowStream.events.some((e) => isEntry(e) && e.entry.session === betaSession.id),
    "the window saw beta's entries",
  );

  // A realm reads its own app and no other.
  assert.equal(
    (await daemon.raw('GET', `/sessions/${alphaSession.id}`, undefined, realm)).status,
    200,
  );
  const other = await daemon.raw('GET', `/sessions/${betaSession.id}`, undefined, realm);
  assert.deepEqual(other.body, { error: 'scope', message: 'a realm reaches its own app only' });

  // The realm ends with its window.
  await window.client.detach(window.id);
  const afterDetach = await daemon.raw('GET', '/apps', undefined, realm);
  assert.equal(afterDetach.status, 401);
  assert.deepEqual(afterDetach.body, UNAUTHORIZED);
  await windowStream.close();
  await realmStream.close();
});

test("a surface command goes to the session's executor, and only it answers", async () => {
  const executor = await register(true);
  const bystander = await register(true);
  const executorStream = await openStream(daemon.url, executor.token);
  const bystanderStream = await openStream(daemon.url, bystander.token);
  const realm = await executor.client.tokens.realm('surfacer', 'guest-surfacer');
  const realmStream = await openStream(daemon.url, realm);
  const session = await executor.client.sessions.create({ app: 'surfacer' });
  model.queue(
    { toolCalls: [{ name: 'show_tab', arguments: { note: 'first' } }] },
    { toolCalls: [{ name: 'show_tab', arguments: { note: 'second' } }] },
    { text: 'Both shown.' },
  );
  await executor.client.sessions.post(session.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Show the tab twice.' }],
  });
  const first = (await executorStream.waitFor(isCommand, 'the first command', 60_000)) as Extract<
    PlatformEvent,
    { type: 'surface.command' }
  >;
  const entries = await executor.client.sessions.entries(session.id);
  const prepared = entries.filter((e) => e.type === 'call.prepared');
  assert.equal(prepared.length, 1);
  assert.equal(first.to, executor.id);
  assert.match(first.command.id, UUID);
  const expected: SurfaceCommand = {
    id: first.command.id,
    session: session.id,
    app: 'surfacer',
    callId: prepared[0]!.type === 'call.prepared' ? prepared[0]!.callId : '',
    op: 'show',
    args: { note: 'first' },
  };
  assert.deepEqual(first.command, expected);
  assert.equal((await executor.client.sessions.get(session.id)).status, 'running');

  const bystanderAnswer = await daemon.raw(
    'POST',
    `/surfaces/commands/${first.command.id}`,
    { title: 'Hijacked' },
    bystander.token,
  );
  assert.equal(bystanderAnswer.status, 403);
  assert.deepEqual(bystanderAnswer.body, {
    error: 'scope',
    message: 'the command went to another window',
  });
  const harnessAnswer = await daemon.raw('POST', `/surfaces/commands/${first.command.id}`, {
    title: 'Hijacked',
  });
  assert.equal(harnessAnswer.status, 403, 'the harness window cannot answer either');
  const realmAnswer = await daemon.raw('POST', `/surfaces/commands/${first.command.id}`, {}, realm);
  assert.equal(realmAnswer.status, 403);
  const unknown = await daemon.raw(
    'POST',
    `/surfaces/commands/${randomBytes(8).toString('hex')}`,
    { title: 'x' },
    executor.token,
  );
  assert.equal(unknown.status, 404);
  assert.deepEqual(unknown.body, { error: 'not-found', message: 'no such command is open' });

  const answered = await daemon.raw(
    'POST',
    `/surfaces/commands/${first.command.id}`,
    { url: 'https://example.org/', title: 'Example', result: { shown: true }, asset: 7, bogus: 1 },
    executor.token,
  );
  assert.deepEqual(answered.body, { answered: true });
  const again = await daemon.raw(
    'POST',
    `/surfaces/commands/${first.command.id}`,
    { title: 'Twice' },
    executor.token,
  );
  assert.equal(again.status, 404, 'a command is answered once');

  const second = (await executorStream.waitFor(
    (e) => isCommand(e) && e.command.id !== first.command.id,
    'the second command',
    60_000,
  )) as Extract<PlatformEvent, { type: 'surface.command' }>;
  assert.deepEqual(second.command.args, { note: 'second' });
  await executor.client.answerCommand(second.command.id, { error: 'the tab would not show' });
  const done = await finished(executor.client, session.id);
  const results = done.filter((e) => e.type === 'tool.result');
  assert.equal(results.length, 2);
  const [okResult, errorResult] = results;
  assert.ok(okResult?.type === 'tool.result' && errorResult?.type === 'tool.result');
  assert.equal(okResult.isError, false);
  assert.equal(okResult.outcome, 'completed');
  assert.deepEqual(okResult.content, [
    {
      kind: 'text',
      text: JSON.stringify({
        url: 'https://example.org/',
        title: 'Example',
        result: { shown: true },
      }),
    },
  ]);
  assert.equal(errorResult.isError, true);
  assert.match(JSON.stringify(errorResult.content), /the tab would not show/);
  const finishedEntry = done.find((e) => e.type === 'turn.finished');
  assert.equal(finishedEntry?.type === 'turn.finished' && finishedEntry.stopReason, 'end_turn');

  assert.equal(bystanderStream.events.filter(isCommand).length, 0, 'the bystander saw no command');
  assert.equal(realmStream.events.filter(isCommand).length, 0, 'the realm saw no command');
  assert.equal(executorStream.events.filter(isCommand).length, 2);
  for (const stream of [executorStream, bystanderStream, realmStream]) await stream.close();
  await executor.client.detach(executor.id);
  await bystander.client.detach(bystander.id);
});

test('a command waits for a window, and the window that reads the session runs it', async () => {
  const script = await register(false);
  const scriptStream = await openStream(daemon.url, script.token);
  const session = await script.client.sessions.create({ app: 'surfacer' });
  model.queue(
    { toolCalls: [{ name: 'show_tab', arguments: { note: 'waiting' } }] },
    { text: 'Shown after the wait.' },
  );
  await script.client.sessions.post(session.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Show it when a window comes.' }],
  });
  await until(
    () => script.client.sessions.get(session.id),
    (s) => s.status === 'requires_action',
    'the session waiting for a window',
    60_000,
  );
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(scriptStream.events.filter(isCommand).length, 0, 'a script gets no command');
  assert.ok(
    logLines(daemon.dataRoot).some((l) =>
      l.endsWith(
        `[app:surfacer] a show command waits for a window to read session ${session.id.slice(0, 8)}`,
      ),
    ),
  );

  const window = await register(true);
  const windowStream = await openStream(daemon.url, window.token);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(
    windowStream.events.filter(isCommand).length,
    0,
    'attaching alone does not claim it',
  );
  await window.client.sessions.entries(session.id);
  const command = (await windowStream.waitFor(isCommand, 'the waiting command')) as Extract<
    PlatformEvent,
    { type: 'surface.command' }
  >;
  assert.equal(command.to, window.id);
  assert.deepEqual(command.command.args, { note: 'waiting' });
  assert.equal((await script.client.sessions.get(session.id)).status, 'running');
  await window.client.answerCommand(command.command.id, { url: 'about:blank', title: 'Blank' });
  const entries = await finished(script.client, session.id);
  const result = entries.find((e) => e.type === 'tool.result');
  assert.ok(result?.type === 'tool.result');
  assert.deepEqual(result.content, [
    { kind: 'text', text: JSON.stringify({ url: 'about:blank', title: 'Blank' }) },
  ]);
  await scriptStream.close();
  await windowStream.close();
  await window.client.detach(window.id);
  await script.client.detach(script.id);
});

test('a command whose window detaches settles unknown and ends the turn interrupted', async () => {
  const window = await register(true);
  const windowStream = await openStream(daemon.url, window.token);
  const session = await window.client.sessions.create({ app: 'surfacer' });
  model.queue({ toolCalls: [{ name: 'show_tab', arguments: { note: 'lost' } }] });
  await window.client.sessions.post(session.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Show it, then close.' }],
  });
  const command = (await windowStream.waitFor(isCommand, 'the command', 60_000)) as Extract<
    PlatformEvent,
    { type: 'surface.command' }
  >;
  const requests = model.turnRequests.length;
  await window.client.detach(window.id);
  const entries = await finished(daemon.client, session.id);
  const result = entries.find((e) => e.type === 'tool.result');
  assert.ok(result?.type === 'tool.result');
  assert.equal(result.callId, command.command.callId);
  assert.equal(result.isError, true);
  assert.equal(result.outcome, 'unknown');
  assert.deepEqual(result.content, [
    {
      kind: 'text',
      text: 'Interrupted; outcome unknown: the window running this call closed before it answered.',
    },
  ]);
  const end = entries.find((e) => e.type === 'turn.finished');
  assert.equal(end?.type === 'turn.finished' && end.stopReason, 'interrupted');
  assert.equal(model.turnRequests.length, requests, 'the model is not asked again');
  const late = await daemon.raw('POST', `/surfaces/commands/${command.command.id}`, {
    title: 'late',
  });
  assert.equal(late.status, 404, 'the settled command is no longer open');
  await windowStream.close();
});

test('a notice posted while no window is attached waits for the next window', async () => {
  // Every window ends first: the harness's and the ones the tests made.
  await daemon.client.detach(daemon.surfaceId);
  for (const attachment of mine) await attachment.client.detach(attachment.id).catch(() => {});
  const script = await register(false);
  const scriptStream = await openStream(daemon.url, script.token);
  await until(
    () => attachedHello(script.token),
    (h) => h.attachments.every((a) => !a.commands),
    'no window being attached',
  );

  const session = await script.client.sessions.create({ app: 'surfacer', title: 'Pinged' });
  model.queue(
    { toolCalls: [{ name: 'ping', arguments: { body: 'kept for later' } }] },
    { text: 'Pinged.' },
  );
  await script.client.sessions.post(session.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Ping me.' }],
  });
  await finished(script.client, session.id);
  const notice = {
    type: 'notify',
    app: 'surfacer',
    title: 'Ping',
    body: 'kept for later',
    session: session.id,
  };
  assert.deepEqual(
    scriptStream.events.filter(isNotify),
    [notice],
    'a stream open at the time carries it live',
  );

  const window = await register(true);
  const windowStream = await openStream(daemon.url, window.token);
  await windowStream.waitFor(isNotify, 'the kept notice');
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(windowStream.events.filter(isNotify), [notice], 'delivered once, as posted');

  const later = await register(true);
  const laterStream = await openStream(daemon.url, later.token);
  await new Promise((r) => setTimeout(r, 500));
  assert.deepEqual(
    laterStream.events.filter(isNotify),
    [],
    'the next window does not get it again',
  );

  // A notice posted while a window is attached reaches it and is not kept.
  model.queue(
    { toolCalls: [{ name: 'ping', arguments: { body: 'live' } }] },
    { text: 'Pinged live.' },
  );
  await script.client.sessions.post(session.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Ping me again.' }],
  });
  await windowStream.waitFor((e) => isNotify(e) && e.body === 'live', 'the live notice');
  await finished(script.client, session.id, 2);
  await windowStream.close();
  await laterStream.close();
  await window.client.detach(window.id);
  await later.client.detach(later.id);
  const third = await register(true);
  const thirdStream = await openStream(daemon.url, third.token);
  await new Promise((r) => setTimeout(r, 500));
  assert.deepEqual(thirdStream.events.filter(isNotify), [], 'a notice a window saw is not kept');
  await thirdStream.close();
  await third.client.detach(third.id);
  await scriptStream.close();
  await script.client.detach(script.id);
});

test('a card raised while no window is attached parks and leaves a notice', async () => {
  const script = await register(false);
  const scriptStream = await openStream(daemon.url, script.token);
  await until(
    () => attachedHello(script.token),
    (h) => h.attachments.every((a) => !a.commands),
    'no window being attached',
  );

  const target = join(daemon.scratch, 'outside', 'parked.txt');
  const session = await script.client.sessions.create({ app: 'writer', title: 'Parked card' });
  model.queue(
    {
      toolCalls: [
        { name: 'write', arguments: { root: 'workspace', path: target, content: 'parked' } },
      ],
    },
    { text: 'Written.' },
  );
  await script.client.sessions.post(session.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Write the file.' }],
  });
  const parked = await until(
    () => script.client.asks.list(),
    (list) => list.some((a) => a.session === session.id),
    'the card opening',
    60_000,
  );
  const card = parked.find((a) => a.session === session.id)!;
  assert.equal(card.kind, 'root');
  assert.equal(card.deadline, undefined, 'a parked card has no deadline');
  const notice = {
    type: 'notify',
    app: 'writer',
    title: 'Waiting for your answer',
    body: 'Parked card needs a permission before it can go on.',
    session: session.id,
  };
  await scriptStream.waitFor(isNotify, 'the notice on the open stream');
  assert.deepEqual(scriptStream.events.filter(isNotify), [notice]);

  const window = await register(true);
  const windowStream = await openStream(daemon.url, window.token);
  await windowStream.waitFor(isNotify, 'the kept notice');
  assert.deepEqual(windowStream.events.filter(isNotify), [notice]);
  await window.client.asks.answer(card.id, { allow: true, option: 'once' });
  const entries = await finished(script.client, session.id);
  const closed = entries.find((e) => e.type === 'ask.closed');
  assert.ok(closed?.type === 'ask.closed');
  assert.deepEqual(closed.answeredBy, { kind: 'surface', id: window.id });
  assert.equal(readFileSync(target, 'utf8'), 'parked');
  await windowStream.close();
  await scriptStream.close();
  await script.client.detach(script.id);
});

test('POST /shutdown closes the daemon and removes its discovery file', async () => {
  const window = await register(true);
  const stream = await openStream(daemon.url, window.token);
  const discovery = discoveryFile(daemon.dataRoot);
  assert.ok(discovery, 'the discovery file is there while the daemon runs');
  assert.equal(discovery.parsed.pid, daemon.process.pid);
  const live = (await attachedHello(window.token)).attachments.map((a) => a.id);
  const answer = await daemon.raw('POST', '/shutdown', undefined, window.token);
  assert.deepEqual(answer.body, { closing: true });
  assert.equal(await exited(daemon.process), 0);
  await Promise.race([
    stream.ended,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('the close left a stream open')), 10_000),
    ),
  ]);
  assert.equal(existsSync(join(daemon.dataRoot, 'hearthp.json')), false);
  await assert.rejects(fetch(`${daemon.url}/hello`), 'nothing listens on the port');
  const tail = authorityFile(daemon.dataRoot).filter((e) => e.type === 'surface.detached');
  for (const id of live) {
    assert.ok(
      tail.some((e) => e.type === 'surface.detached' && e.id === id && e.reason === 'restart'),
      `the attachment ${id} ended with the restart`,
    );
  }
  const closing = logLines(daemon.dataRoot);
  for (const step of [
    'closing',
    'closed the attachments',
    'closed the discovery file',
    'closed the listener',
  ]) {
    assert.ok(
      closing.some((l) => l.endsWith(`[boot] ${step}`)),
      `the log says "${step}"`,
    );
  }
});
