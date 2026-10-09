/**
 * An app's sign-ins to an online service of its own, made by a dev-linked
 * app's backend through `ctx.oauth` against a mock authorization server:
 * the `app.login` card at every permission level, the loopback grant a
 * window starts and the browser finishes, the scopes the service granted,
 * the token and its refresh past half its lifetime, the sign-out that
 * revokes at the service, the device grant with its code, the client the
 * service registers for an app that names none, and the places a token
 * never reaches.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { appsService, startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { PAGE_SURFACE, linkApp, writeApp } from '../../lib/fixtures.ts';
import { DEVICE_GRANT, OAuthServer } from '../../lib/mcp.ts';
import { keychainValue, localLog, textOf, until } from '../../lib/extensions.ts';
import { openAsk } from '../../lib/consent.ts';
import { authorityMark, authoritySince } from '../../lib/attach.ts';
import { ofType, turnsDone } from '../../lib/sessions.ts';
import { hostView, isRefusal } from '../../lib/workspace.ts';
import type { Ask, PermissionLevel } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;
/** The service most sign-ins go to; its metadata names a revocation
 *  endpoint and a device authorization endpoint. */
let service: OAuthServer;
/** A second service, whose access tokens live two seconds. */
let brief: OAuthServer;

/** The client id the app `signer` names; `neighbour` names none. */
const CLIENT = 'signer-client';
/** The loopback address a window's listener takes for the browser. */
const REDIRECT = 'http://127.0.0.1:53682/callback';

const ISSUER_INPUT = {
  type: 'object',
  properties: { issuer: { type: 'string', description: 'The service.' } },
  required: ['issuer'],
};

const TOOLS = [
  {
    name: 'signin',
    title: 'Sign in',
    description: 'Signs the person in to a service.',
    input: {
      type: 'object',
      properties: {
        issuer: { type: 'string', description: 'The service.' },
        scopes: { type: 'array', items: { type: 'string' }, description: 'The scopes to ask for.' },
        grant: { type: 'string', enum: ['loopback', 'device'], description: 'How to sign in.' },
      },
      required: ['issuer'],
    },
    mutating: false,
    outbound: true,
  },
  {
    name: 'token',
    title: 'Token',
    description: 'Answers the access token for a service.',
    input: ISSUER_INPUT,
    mutating: false,
    outbound: false,
  },
  {
    name: 'whoami',
    title: 'Who am I',
    description: 'Asks the service whom the token belongs to.',
    input: ISSUER_INPUT,
    mutating: false,
    outbound: true,
  },
  {
    name: 'signout',
    title: 'Sign out',
    description: 'Signs the person out of a service.',
    input: ISSUER_INPUT,
    mutating: false,
    outbound: true,
  },
];

/** A backend whose tools call `ctx.oauth`, naming `clientId` when it is
 *  not null. */
function backend(clientId: string | null): string {
  return `'use strict';
const CLIENT_ID = ${JSON.stringify(clientId)};
let ctx;
module.exports = {
  activate(context) { ctx = context; },
  tools: {
    async signin({ issuer, scopes, grant }) {
      const signedIn = await ctx.oauth.login({
        issuer,
        ...(CLIENT_ID && { clientId: CLIENT_ID }),
        ...(scopes && { scopes }),
        ...(grant && { grant }),
      });
      return signedIn ? 'signed in' : 'not signed in';
    },
    async token({ issuer }) {
      return (await ctx.oauth.token(issuer)) ?? 'not signed in';
    },
    async whoami({ issuer }) {
      const token = await ctx.oauth.token(issuer);
      if (token === null) return 'not signed in';
      const answer = await ctx.net.fetch({
        url: issuer + '/userinfo',
        headers: { authorization: 'Bearer ' + token },
      });
      if (answer.status !== 200) return 'the service answered ' + answer.status;
      const body = new TextDecoder().decode(Uint8Array.from(atob(answer.body), (c) => c.charCodeAt(0)));
      return 'the service knows you as ' + JSON.parse(body).sub;
    },
    async signout({ issuer }) {
      return (await ctx.oauth.logout(issuer)) ?? 'signed out';
    },
  },
};
`;
}

function manifest(id: string, name: string): Record<string, unknown> {
  return {
    id,
    name,
    version: '1.0.0',
    description: 'An app that signs in to a service of its own.',
    uses: ['oauth', 'sessions'],
    surfaces: [PAGE_SURFACE],
    environment: {
      kind: 'process',
      network: [new URL(service.issuer).host, new URL(brief.issuer).host],
    },
    agent: {
      name,
      model: { kind: 'chat', tools: true },
      tools: TOOLS.map((t) => t.name),
    },
    tools: TOOLS,
    capabilities: { tools: TOOLS.map((t) => t.name) },
  };
}

before(async () => {
  service = await new OAuthServer().start();
  service.device = true;
  service.revocation = { status: 200 };
  brief = await new OAuthServer().start();
  brief.lifetime = 2;
  ({ daemon, model } = await startWithModel());
  for (const [id, name, clientId] of [
    ['signer', 'Signer', CLIENT],
    ['neighbour', 'Neighbour', null],
  ] as const) {
    await linkApp(
      daemon,
      await writeApp(daemon, manifest(id, name), {
        'backend.js': backend(clientId),
        'views/page.js': 'export {};\n',
      }),
    );
    await daemon.client.levels.set(id, 'skip');
  }
});

after(async () => {
  await daemon?.stop();
  await service?.close();
  await brief?.close();
});

// ---- Helpers ---------------------------------------------------------------

/** Calls one of an app's tools from the window, outside any conversation;
 *  answers the text of its result. */
async function call(app: string, tool: string, input: Record<string, unknown>): Promise<string> {
  return textOf((await daemon.client.capabilities.call(app, `${app}_${tool}`, input)).content);
}

/** A call that must answer without a card, which would keep it waiting. */
async function atOnce<T>(pending: Promise<T>, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      pending,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${what} is still waiting`)), 10_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** The open `app.login` card of an app that matches. */
function loginCard(app: string, match: (ask: Ask) => boolean = () => true): Promise<Ask> {
  return openAsk(
    daemon,
    (a) =>
      a.kind === 'app.login' && a.principal.kind === 'app' && a.principal.id === app && match(a),
  );
}

/** A window's part of a loopback sign-in whose card is open: its start
 *  answers the authorization address, the browser follows it to the
 *  service, and the window hands back what the browser brought. */
async function signInAtWindow(card: Ask, server: OAuthServer): Promise<URL> {
  const login = String(card.facts.login);
  const address = await daemon.client.apps.startLogin(login, REDIRECT);
  const back = await server.authorize(address);
  await daemon.client.apps.finishLogin(login, {
    code: back.searchParams.get('code')!,
    state: back.searchParams.get('state')!,
    iss: back.searchParams.get('iss')!,
  });
  return new URL(address);
}

/** Signs an app in to a service over the loopback grant, outside any
 *  conversation. */
async function signIn(app: string, server: OAuthServer, scopes: string[]): Promise<void> {
  const signing = call(app, 'signin', { issuer: server.issuer, scopes });
  await signInAtWindow(await loginCard(app), server);
  assert.equal(await signing, 'signed in');
}

/** The sign-in the apps' keychain keeps for an app and a service. */
function kept(app: string, server: OAuthServer): Record<string, unknown> | null {
  const raw = keychainValue(
    daemon,
    `app:${app}/login/${server.issuer}`,
    appsService(daemon.dataRoot),
  );
  return raw === null ? null : (JSON.parse(raw) as Record<string, unknown>);
}

/** The authority acts after a mark, of the types named, without their seq
 *  and time. */
async function actsSince(mark: number, ...types: string[]) {
  return (await authoritySince(daemon, mark))
    .filter((a) => types.includes(a.type))
    .map(({ seq: _seq, at: _at, ...act }) => act);
}

/** The services an app is signed in to, sorted. */
async function issuersOf(app: string): Promise<string[]> {
  return (await daemon.client.apps.logins(app)).map((l) => l.issuer).sort();
}

// ---- The card ----------------------------------------------------------------

test('the app.login card opens at every permission level in the conversation, naming the page the person signs in at, and Not now answers false', async () => {
  const levels: PermissionLevel[] = ['manual', 'auto', 'skip', 'bypass'];
  for (const level of levels) {
    await daemon.client.levels.set('signer', level);
    model.queue(
      {
        toolCalls: [
          { name: 'signin', arguments: { issuer: service.issuer, scopes: ['read', 'write'] } },
        ],
      },
      { text: 'You did not sign in.' },
    );
    const session = await daemon.client.sessions.create({
      app: 'signer',
      message: { parts: [{ kind: 'text', text: 'Sign me in.' }] },
    });
    if (level === 'manual') {
      const tool = await openAsk(daemon, (a) => a.kind === 'tool' && a.session === session.id);
      await daemon.client.asks.answer(tool.id, { allow: true, option: 'once' });
    }
    const card = await loginCard('signer', (a) => a.session === session.id);
    assert.deepEqual(card.chain, [{ kind: 'app', id: 'signer' }], level);
    assert.deepEqual(
      card.facts,
      {
        issuer: service.issuer,
        authorizationEndpoint: `${service.issuer}/authorize`,
        scopes: ['read', 'write'],
        login: card.facts.login,
      },
      level,
    );
    assert.equal(typeof card.facts.login, 'string', level);
    assert.deepEqual(card.options, [{ id: 'yes', label: 'Sign in' }], level);
    assert.ok(card.deadline && Date.parse(card.deadline) > Date.now(), level);

    await daemon.client.asks.answer(card.id, { allow: false });
    const entries = await turnsDone(daemon, session.id);
    assert.equal(textOf(ofType(entries, 'tool.result')[0]!.content), 'not signed in', level);
    assert.deepEqual(
      ofType(entries, 'ask.opened')
        .filter((e) => e.ask.kind === 'app.login')
        .map((e) => e.ask.id),
      [card.id],
      `the conversation logs the card at ${level}`,
    );
  }
  await daemon.client.levels.set('signer', 'skip');
  assert.deepEqual(await daemon.client.apps.logins('signer'), []);
  assert.deepEqual(service.tokenRequests, [], 'no code was redeemed');
});

// ---- The loopback grant --------------------------------------------------------

test('outside a conversation the window starts the loopback grant, the callback signs the app in, the scopes shown are the ones the service granted, and a login for a scope the sign-in asked for asks no more', async () => {
  service.grantedScope = 'read';
  const mark = await authorityMark(daemon);
  const signing = call('signer', 'signin', { issuer: service.issuer, scopes: ['read', 'write'] });
  const card = await loginCard('signer');
  assert.equal(card.session, undefined, 'the card belongs to no conversation');
  const login = String(card.facts.login);

  const address = await daemon.client.apps.startLogin(login, REDIRECT);
  assert.ok(
    !(await daemon.client.asks.list()).some((a) => a.id === card.id),
    "the window's start answers the card",
  );
  const url = new URL(address);
  assert.equal(`${url.origin}${url.pathname}`, `${service.issuer}/authorize`);
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('client_id'), CLIENT);
  assert.equal(url.searchParams.get('redirect_uri'), REDIRECT);
  assert.equal(url.searchParams.get('scope'), 'read write');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.match(url.searchParams.get('code_challenge') ?? '', /^[A-Za-z0-9_-]{43}$/);
  assert.match(url.searchParams.get('state') ?? '', /^[A-Za-z0-9_-]{16,}$/);

  const back = await service.authorize(address);
  await daemon.client.apps.finishLogin(login, {
    code: back.searchParams.get('code')!,
    state: back.searchParams.get('state')!,
    iss: back.searchParams.get('iss')!,
  });
  assert.equal(await signing, 'signed in');
  const redeemed = service.tokenRequests.at(-1)!;
  assert.equal(redeemed.grant_type, 'authorization_code');
  assert.equal(redeemed.client_id, CLIENT);
  assert.equal(redeemed.redirect_uri, REDIRECT);
  assert.match(redeemed.code_verifier ?? '', /^[A-Za-z0-9_-]{43}$/);
  assert.ok(!address.includes(redeemed.code_verifier!), 'the verifier never left the daemon');

  const [held] = await daemon.client.apps.logins('signer');
  assert.ok(held);
  assert.deepEqual(held, { issuer: service.issuer, scopes: ['read'], since: held.since });
  assert.ok(Date.parse(held.since) <= Date.now());
  const record = kept('signer', service);
  assert.ok(record, 'the tokens are kept in the keychain');
  assert.equal(record.accessToken, service.accessToken);
  assert.equal(record.refreshToken, service.refreshToken);
  assert.equal(record.expiresInMs, 3_600_000);
  assert.equal(record.clientId, CLIENT);
  assert.equal(record.tokenEndpoint, `${service.issuer}/token`);
  assert.equal(record.revocationEndpoint, `${service.issuer}/revoke`);
  assert.deepEqual(record.scopes, ['read']);

  const surface = { kind: 'surface', id: daemon.surfaceId };
  assert.deepEqual(await actsSince(mark, 'ask.answered', 'app.login'), [
    {
      by: surface,
      type: 'ask.answered',
      ask: card.id,
      kind: 'app.login',
      option: 'yes',
      allow: true,
    },
    { by: surface, type: 'app.login', app: 'signer', issuer: service.issuer },
  ]);

  assert.equal(
    await atOnce(
      call('signer', 'signin', { issuer: service.issuer, scopes: ['read'] }),
      'a login the held scopes cover',
    ),
    'signed in',
  );
  assert.equal(
    await atOnce(
      call('signer', 'signin', { issuer: service.issuer, scopes: ['read', 'write'] }),
      'a login for the scopes the held sign-in asked for',
    ),
    'signed in',
  );
  const asking = call('signer', 'signin', { issuer: service.issuer, scopes: ['read', 'admin'] });
  const again = await loginCard('signer');
  assert.deepEqual(
    again.facts.scopes,
    ['read', 'admin'],
    'a scope the held sign-in never asked for asks again',
  );
  await daemon.client.asks.answer(again.id, { allow: false });
  assert.equal(await asking, 'not signed in');
  assert.deepEqual(
    (await daemon.client.apps.logins('signer')).map((l) => l.scopes),
    [['read']],
    'the sign-in held stays',
  );
});

// ---- The token ------------------------------------------------------------------

test('token answers the access token, and one past half its lifetime is refreshed first', async () => {
  const before = service.tokenRequests.length;
  assert.equal(await call('signer', 'token', { issuer: service.issuer }), service.accessToken);
  assert.equal(
    service.tokenRequests.length,
    before,
    'a token inside half its lifetime is not refreshed',
  );

  await signIn('signer', brief, ['read']);
  const landed = Date.now();
  await new Promise((r) => setTimeout(r, landed + 1_200 - Date.now()));
  const token = await call('signer', 'token', { issuer: brief.issuer });
  assert.deepEqual(brief.refreshed, [token], 'the token answered is the one the refresh minted');
  assert.notEqual(token, brief.accessToken);
  assert.deepEqual(brief.tokenRequests.at(-1), {
    grant_type: 'refresh_token',
    refresh_token: brief.refreshToken,
    client_id: CLIENT,
  });
  assert.equal(kept('signer', brief)?.accessToken, token, 'the refreshed token is kept');
  assert.deepEqual(await issuersOf('signer'), [service.issuer, brief.issuer].sort());
});

// ---- Sign-out -----------------------------------------------------------------------

test('logout revokes the refresh token where the metadata names a revocation endpoint, forgets the tokens, and token then answers that the app is not signed in', async () => {
  const mark = await authorityMark(daemon);
  assert.equal(await call('signer', 'signout', { issuer: service.issuer }), 'signed out');
  assert.deepEqual(service.revocations, [
    { token: service.refreshToken, token_type_hint: 'refresh_token', client_id: CLIENT },
  ]);
  assert.equal(kept('signer', service), null);
  assert.equal(await call('signer', 'token', { issuer: service.issuer }), 'not signed in');
  assert.deepEqual(await issuersOf('signer'), [brief.issuer]);
  assert.deepEqual(await actsSince(mark, 'app.logout'), [
    {
      by: { kind: 'app', id: 'signer' },
      type: 'app.logout',
      app: 'signer',
      issuer: service.issuer,
    },
  ]);
});

test('a revoke the service refuses still forgets the tokens, and logout answers the words', async () => {
  await signIn('signer', service, ['read']);
  service.revocation = { status: 400, error: 'unsupported_token_type' };
  try {
    const words = await call('signer', 'signout', { issuer: service.issuer });
    assert.equal(
      words,
      `Hearthscale forgot the sign-in, but ${new URL(service.issuer).host} did not confirm that it ended the access (it answered unsupported_token_type). The service may still hold the access until it is ended on its own account page.`,
    );
    assert.equal(service.revocations.length, 2, 'the revoke was sent');
    assert.equal(kept('signer', service), null);
    assert.equal(await call('signer', 'token', { issuer: service.issuer }), 'not signed in');
    assert.deepEqual(await issuersOf('signer'), [brief.issuer]);
    assert.ok(
      (await localLog(daemon)).includes(`[app:signer] ${words}`),
      "the app's log holds the words",
    );
  } finally {
    service.revocation = { status: 200 };
  }
});

// ---- The device grant ------------------------------------------------------------------

test('the device grant: the card carries the code and the address and lasts as long as the code; Not now stops the poll, and an approval signs the app in and closes the card', async () => {
  const polls = () => service.tokenRequests.filter((r) => r.grant_type === DEVICE_GRANT).length;
  const lifetime = service.deviceLifetime * 1000;
  const asked = Date.now();
  const declining = call('signer', 'signin', {
    issuer: service.issuer,
    scopes: ['read'],
    grant: 'device',
  });
  const card = await loginCard('signer');
  const shown = Date.now();
  assert.deepEqual(card.facts, {
    issuer: service.issuer,
    scopes: ['read'],
    userCode: card.facts.userCode,
    verificationUri: `${service.issuer}/activate`,
  });
  assert.match(String(card.facts.userCode), /^[0-9A-F]{8}$/);
  assert.deepEqual(card.options, [{ id: 'yes', label: 'Done' }]);
  const deadline = Date.parse(card.deadline ?? '');
  assert.ok(
    deadline >= asked + lifetime && deadline <= shown + lifetime,
    `the card lasts as long as the code: ${card.deadline}`,
  );

  await until('the service to be polled', async () => polls() > 0);
  await daemon.client.asks.answer(card.id, { allow: false });
  assert.equal(await declining, 'not signed in');
  const stopped = polls();
  await new Promise((r) => setTimeout(r, 2_500));
  assert.equal(polls(), stopped, 'Not now stopped the poll');
  assert.ok(
    (await localLog(daemon)).includes(
      `[app:signer] the sign-in to ${service.issuer}: the device grant was stopped`,
    ),
  );
  assert.deepEqual(await issuersOf('signer'), [brief.issuer]);

  const mark = await authorityMark(daemon);
  const approving = call('signer', 'signin', {
    issuer: service.issuer,
    scopes: ['read'],
    grant: 'device',
  });
  const second = await loginCard('signer', (a) => a.id !== card.id);
  service.approve(String(second.facts.userCode));
  assert.equal(await approving, 'signed in');
  await until(
    'the card to close on its own',
    async () => !(await daemon.client.asks.list()).some((a) => a.id === second.id),
  );
  assert.deepEqual(
    await actsSince(mark, 'ask.answered', 'app.login'),
    [
      {
        by: { kind: 'app', id: 'signer' },
        type: 'app.login',
        app: 'signer',
        issuer: service.issuer,
      },
    ],
    'a grant that lands before anyone pressed Done is the app act',
  );
  assert.equal(kept('signer', service)?.clientId, CLIENT);
  assert.equal(await call('signer', 'token', { issuer: service.issuer }), service.accessToken);
});

// ---- Dynamic client registration --------------------------------------------------------

test('an app that names no client id signs in with a client the service registers under its name when the window starts the sign-in', async () => {
  const signing = call('neighbour', 'signin', { issuer: service.issuer, scopes: ['read'] });
  const card = await loginCard('neighbour');
  assert.deepEqual(service.registrations, [], 'nothing is registered before the window starts');
  const address = await signInAtWindow(card, service);
  assert.equal(await signing, 'signed in');
  assert.deepEqual(service.registrations, [
    {
      client_name: 'Neighbour',
      redirect_uris: [REDIRECT],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    },
  ]);
  assert.equal(address.searchParams.get('client_id'), service.clientId);
  assert.equal(service.tokenRequests.at(-1)?.client_id, service.clientId);
  assert.equal(kept('neighbour', service)?.clientId, service.clientId);
  assert.equal(await call('neighbour', 'token', { issuer: service.issuer }), service.accessToken);
});

// ---- Where a token never goes ------------------------------------------------------------

/** The files under a folder whose bytes hold any of the values. */
async function filesHolding(dir: string, values: string[]): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...(await filesHolding(path, values)));
    } else if (entry.isFile() && (await stat(path)).size < 8_000_000) {
      const bytes = await readFile(path);
      if (values.some((v) => bytes.includes(v))) found.push(path);
    }
  }
  return found;
}

test('a token never reaches the session log, the authority log, the local log, a page or another app', async () => {
  model.queue(
    { toolCalls: [{ name: 'signout', arguments: { issuer: service.issuer } }] },
    { toolCalls: [{ name: 'signin', arguments: { issuer: service.issuer, scopes: ['read'] } }] },
    { toolCalls: [{ name: 'whoami', arguments: { issuer: service.issuer } }] },
    { text: 'The service knows you as person.' },
  );
  const session = await daemon.client.sessions.create({
    app: 'signer',
    message: { parts: [{ kind: 'text', text: 'Sign out, sign in again, and ask who I am.' }] },
  });
  await signInAtWindow(await loginCard('signer', (a) => a.session === session.id), service);
  const entries = await turnsDone(daemon, session.id);
  assert.deepEqual(
    ofType(entries, 'tool.result').map((r) => textOf(r.content)),
    ['signed out', 'signed in', 'the service knows you as person'],
    'the turn used the token at the service',
  );

  const tokens = [
    service.accessToken,
    service.refreshToken,
    ...service.refreshed,
    brief.accessToken,
    brief.refreshToken,
    ...brief.refreshed,
  ];
  const holds = (text: string) => tokens.some((t) => text.includes(t));
  assert.equal(holds((await daemon.raw('GET', `/sessions/${session.id}/entries`)).text), false);
  assert.equal(holds(JSON.stringify(await authoritySince(daemon, 0))), false);
  assert.equal(holds(await localLog(daemon)), false);
  assert.equal(holds(daemon.output.join('')), false, "the daemon's own output");
  assert.equal(holds(JSON.stringify(model.requests)), false, 'what the model is sent');
  assert.deepEqual(
    await filesHolding(daemon.dataRoot, tokens),
    [],
    'no file of the data root holds a token',
  );

  const logins = await daemon.raw('GET', '/apps/signer/logins');
  assert.equal(logins.status, 200);
  assert.equal(holds(logins.text), false);
  assert.deepEqual(
    (logins.body as Record<string, unknown>[]).map((l) => Object.keys(l).sort()),
    [
      ['issuer', 'scopes', 'since'],
      ['issuer', 'scopes', 'since'],
    ],
  );

  const view = await hostView(daemon, 'signer');
  for (const path of ['/sessions', `/sessions/${session.id}/entries`]) {
    const read = await daemon.raw('GET', view.path(path));
    assert.equal(read.status, 200, path);
    assert.equal(holds(read.text), false, `a view reads no token at ${path}`);
  }
  isRefusal(
    await daemon.raw('GET', view.path('/apps/signer/logins')),
    404,
    'not-found',
    'a view reaches no GET /apps/signer/logins',
  );

  assert.equal(
    await call('neighbour', 'token', { issuer: brief.issuer }),
    'not signed in',
    "another app gets none of this app's tokens",
  );
  assert.equal(await call('neighbour', 'whoami', { issuer: brief.issuer }), 'not signed in');
});
