/**
 * The person's accounts, which Hearthscale holds and dev-linked apps reach
 * through `ctx.accounts`: a filled-in account added on a form card, its
 * password kept in the keychain and its server reached by the app; one
 * held, picked for a second app; an OAuth account of a kind a package
 * adds, signed in for each app over the loopback grant with that app's
 * scopes against a mock authorization server, its token refreshed past
 * half its lifetime; the detach that revokes at the service only once no
 * other app holds a sign-in of the account; the removal; and the places a
 * token or a password never reaches.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { appsService, startWithModel, type Daemon } from '../../lib/daemon.ts';
import { PAGE_SURFACE, linkApp, writeApp } from '../../lib/fixtures.ts';
import { OAuthServer } from '../../lib/mcp.ts';
import { keychainGone, keychainValue, localLog, textOf } from '../../lib/extensions.ts';
import { openAsk } from '../../lib/consent.ts';
import { authoritySince } from '../../lib/attach.ts';
import { hostView, isRefusal } from '../../lib/workspace.ts';
import type { AccountListing, AppAccount, Ask } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
/** The service of the OAuth kind of account, with a revocation endpoint. */
let service: OAuthServer;
/** A second service, whose access tokens live two seconds. */
let brief: OAuthServer;

/** The client id the OAuth kinds of account name. */
const CLIENT = 'accounts-client';
/** The loopback address a window's listener takes for the browser. */
const REDIRECT = 'http://127.0.0.1:53682/callback';
/** The password the person types into the form of a filled-in account. */
const PASSWORD = `pw-${Math.random().toString(36).slice(2, 12)}`;

const TOOLS = [
  {
    name: 'add',
    title: 'Add an account',
    description: 'Asks the person for an account.',
    input: {
      type: 'object',
      properties: { provider: { type: 'string', description: 'The kind of account.' } },
      required: ['provider'],
    },
    mutating: false,
    outbound: false,
  },
  {
    name: 'credential',
    title: 'Credential',
    description: 'Answers the credential of an account.',
    input: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The account.' } },
      required: ['id'],
    },
    mutating: false,
    outbound: false,
  },
  {
    name: 'reach',
    title: 'Reach',
    description: 'Fetches an address.',
    input: {
      type: 'object',
      properties: { url: { type: 'string', description: 'The address.' } },
      required: ['url'],
    },
    mutating: false,
    outbound: true,
    visibility: ['app'],
  },
];

/** A backend whose tools call `ctx.accounts` and `ctx.net`, answering a
 *  failure in words. */
const BACKEND = `'use strict';
let ctx;
const words = (work) => work.then(
  (value) => (typeof value === 'string' ? value : JSON.stringify(value)),
  (e) => 'failed: ' + e.message,
);
module.exports = {
  activate(context) { ctx = context; },
  tools: {
    add: ({ provider }) =>
      words(ctx.accounts.add(provider).then((account) => account ?? 'no account')),
    credential: ({ id }) => words(ctx.accounts.credential(id)),
    reach: ({ url }) =>
      words(ctx.net.fetch({ url }).then((answer) => 'reached ' + answer.status)),
  },
};
`;

/** A kind of account that signs in with OAuth at a mock service. */
function provider(id: string, name: string, server: OAuthServer): Record<string, unknown> {
  return {
    id,
    name,
    kind: 'oauth',
    oauth: {
      issuer: server.issuer,
      authorization: `${server.issuer}/authorize`,
      token: `${server.issuer}/token`,
      revocation: `${server.issuer}/revoke`,
      userinfo: `${server.issuer}/userinfo`,
      clientId: CLIENT,
      scopes: ['openid'],
    },
    hosts: [new URL(server.issuer).host],
  };
}

function manifest(
  id: string,
  name: string,
  accounts: Record<string, unknown>[],
  providers?: Record<string, unknown>[],
): Record<string, unknown> {
  return {
    id,
    name,
    version: '1.0.0',
    description: 'An app that uses the person’s accounts.',
    surfaces: [PAGE_SURFACE],
    environment: { kind: 'process' },
    accounts,
    ...(providers && { providers }),
    tools: TOOLS,
    capabilities: { tools: ['add', 'credential'] },
  };
}

before(async () => {
  service = await new OAuthServer().start();
  service.revocation = { status: 200 };
  brief = await new OAuthServer().start();
  brief.lifetime = 2;
  ({ daemon } = await startWithModel());
  const apps = [
    manifest(
      'mailer',
      'Mailer',
      [
        { provider: 'mailer', scopes: ['read'], purpose: 'Reads your mail.' },
        { provider: 'mailer-brief', purpose: 'Reads your brief mail.' },
        { provider: 'calendar-server', purpose: 'Reads your calendars.' },
      ],
      [provider('mailer', 'Mock Mail', service), provider('mailer-brief', 'Brief Mail', brief)],
    ),
    manifest('diary', 'Diary', [
      { provider: 'mailer', scopes: ['write'], purpose: 'Writes your diary.' },
      { provider: 'calendar-server', purpose: 'Shows your days.' },
    ]),
  ];
  for (const app of apps) {
    await linkApp(
      daemon,
      await writeApp(daemon, app, { 'backend.js': BACKEND, 'views/page.js': 'export {};\n' }),
    );
  }
});

after(async () => {
  await daemon?.stop();
  await service?.close();
  await brief?.close();
});

// ---- Helpers ---------------------------------------------------------------

/** Calls one of an app's tools from the window, outside any conversation
 *  and with no press; answers the text of its result. */
async function call(app: string, tool: string, input: Record<string, unknown>): Promise<string> {
  return textOf((await daemon.client.capabilities.call(app, `${app}_${tool}`, input)).content);
}

/** Calls one of an app's tools as a press inside its view would. */
async function press(app: string, tool: string, input: Record<string, unknown>): Promise<string> {
  const view = await hostView(daemon, app);
  return textOf(
    (await daemon.client.views.call(view.instance, tool, input, { label: 'Press' })).content,
  );
}

/** The open card of a kind raised by an app. */
function cardOf(kind: string, app: string): Promise<Ask> {
  return openAsk(
    daemon,
    (a) => a.kind === kind && a.principal.kind === 'app' && a.principal.id === app,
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

/** Adds an OAuth account to an app over the loopback grant. */
async function signIn(app: string, kind: string, server: OAuthServer): Promise<AppAccount> {
  const adding = press(app, 'add', { provider: kind });
  await signInAtWindow(await cardOf('app.login', app), server);
  return JSON.parse(await adding) as AppAccount;
}

/** The sign-in the apps' keychain keeps for an app and an account. */
function kept(app: string, account: string): Record<string, unknown> | null {
  const raw = keychainValue(daemon, `app:${app}/account:${account}`, appsService(daemon.dataRoot));
  return raw === null ? null : (JSON.parse(raw) as Record<string, unknown>);
}

/** The account of a kind as the window lists it, its apps sorted. */
async function listed(kind: string): Promise<AccountListing | undefined> {
  const listing = (await daemon.client.accounts.list()).find((a) => a.provider === kind);
  return listing && { ...listing, apps: [...listing.apps].sort() };
}

// ---- Asking ------------------------------------------------------------------

test('an account is asked for only inside a call a press started, and each kind of account an app uses or adds is a consent fact', async () => {
  assert.match(
    await call('mailer', 'add', { provider: 'calendar-server' }),
    /^failed: .*only inside a call a person's press started/,
  );
  assert.deepEqual(await daemon.client.asks.list(), [], 'no card opened');
  const record = (await daemon.client.apps.list()).find((a) => a.id === 'mailer');
  const host = new URL(service.issuer).host;
  for (const fact of [
    'account:mailer',
    'account:mailer-brief',
    'account:calendar-server',
    'provider:mailer',
    'provider:mailer-brief',
    `provider-host:mailer:${host}`,
    `provider-sign-in:mailer:${service.issuer}/authorize`,
    `provider-sign-in:mailer:${service.issuer}/token`,
    `provider-sign-in:mailer:${service.issuer}/revoke`,
    `provider-sign-in:mailer:${service.issuer}/userinfo`,
  ]) {
    assert.ok(record?.facts?.includes(fact), fact);
  }
  assert.match(
    await press('mailer', 'add', { provider: 'mail-server' }),
    /^failed: Mailer uses no accounts of mail-server/,
  );
});

// ---- A filled-in account --------------------------------------------------------

let calendar: AppAccount;

test('a filled-in account comes from a form card whose password field is written only; the form is checked, the password stays in the keychain, and the app reaches the server the account names', async () => {
  const dav = `${service.issuer}/dav/`;
  assert.match(await press('mailer', 'reach', { url: dav }), /^failed: /, 'no account, no reach');

  const adding = press('mailer', 'add', { provider: 'calendar-server' });
  const card = await cardOf('account', 'mailer');
  assert.deepEqual(card.facts, {
    title: 'Calendar server',
    purpose: 'Reads your calendars.',
    schema: {
      type: 'object',
      properties: {
        username: { type: 'string', title: 'User name', minLength: 1 },
        password: { type: 'string', title: 'Password', minLength: 1, writeOnly: true },
        url: {
          type: 'string',
          title: 'Server address',
          minLength: 1,
          format: 'uri',
          pattern: '^https?://',
          description: 'An address that starts with https://, or http:// on your network',
        },
      },
      required: ['username', 'password', 'url'],
    },
  });
  assert.deepEqual(card.options, [{ id: 'add', label: 'Add' }]);
  await assert.rejects(
    daemon.client.asks.answer(card.id, {
      allow: true,
      option: 'add',
      content: { username: 'robin', password: PASSWORD },
    }),
    'a form without a required field is refused, and the card stays',
  );
  await assert.rejects(
    daemon.client.asks.answer(card.id, {
      allow: true,
      option: 'add',
      content: { username: 'robin', password: PASSWORD, url: 'ftp://files.example.org/' },
    }),
    'an address that is not http or https is refused, and the card stays',
  );
  await daemon.client.asks.answer(card.id, {
    allow: true,
    option: 'add',
    content: { username: 'robin', password: PASSWORD, url: dav },
  });
  calendar = JSON.parse(await adding) as AppAccount;
  const host = new URL(service.issuer).host;
  assert.deepEqual(calendar, {
    id: calendar.id,
    provider: 'calendar-server',
    providerName: 'Calendar server',
    name: 'robin',
    hosts: [host],
    lapsed: false,
  });
  assert.deepEqual(await listed('calendar-server'), {
    id: calendar.id,
    provider: 'calendar-server',
    providerName: 'Calendar server',
    name: 'robin',
    apps: ['mailer'],
    lapsed: [],
    hosts: [host],
  });

  const file = await readFile(join(daemon.dataRoot, 'accounts.json'), 'utf8');
  assert.ok(file.includes(dav), 'the account keeps its fields');
  assert.ok(!file.includes(PASSWORD), 'the password is not in accounts.json');
  assert.deepEqual(JSON.parse(keychainValue(daemon, `account:${calendar.id}/secrets`) ?? '{}'), {
    password: PASSWORD,
  });

  assert.deepEqual(JSON.parse(await call('mailer', 'credential', { id: calendar.id })), {
    kind: 'fields',
    fields: { username: 'robin', url: dav, password: PASSWORD },
  });
  assert.match(await press('mailer', 'reach', { url: dav }), /^reached \d{3}$/);
  assert.match(
    await press('diary', 'reach', { url: dav }),
    /^failed: /,
    'an app the account is not attached to does not reach its server',
  );
  assert.match(
    await call('diary', 'credential', { id: calendar.id }),
    /^failed: .*not attached to this app/,
  );
});

test('a second app picks the account the person holds, offered beside a new one', async () => {
  const adding = press('diary', 'add', { provider: 'calendar-server' });
  const card = await cardOf('account', 'diary');
  assert.deepEqual(card.facts, { title: 'Calendar server', purpose: 'Shows your days.' });
  assert.deepEqual(card.options, [
    { id: `use:${calendar.id}`, label: 'Use robin' },
    { id: 'new', label: 'Add another account' },
  ]);
  await daemon.client.asks.answer(card.id, { allow: true, option: `use:${calendar.id}` });
  assert.deepEqual(JSON.parse(await adding), calendar, 'the diary sees no other app');
  assert.deepEqual((await listed('calendar-server'))?.apps, ['diary', 'mailer']);
  assert.equal(
    JSON.parse(await call('diary', 'credential', { id: calendar.id })).fields.password,
    PASSWORD,
  );
});

// ---- An OAuth account -------------------------------------------------------------

let mail: AppAccount;

test('an OAuth account of a kind a package adds signs in for each app with that app’s scopes, and the service names it', async () => {
  const adding = press('mailer', 'add', { provider: 'mailer' });
  const card = await cardOf('app.login', 'mailer');
  assert.deepEqual(card.facts.scopes, ['openid', 'read']);
  const address = await signInAtWindow(card, service);
  assert.equal(address.searchParams.get('client_id'), CLIENT);
  assert.equal(address.searchParams.get('scope'), 'openid read');
  mail = JSON.parse(await adding) as AppAccount;
  assert.deepEqual(mail, {
    id: mail.id,
    provider: 'mailer',
    providerName: 'Mock Mail',
    name: 'person',
    hosts: [new URL(service.issuer).host],
    lapsed: false,
  });
  assert.equal(kept('mailer', mail.id)?.accessToken, service.accessToken);
  assert.deepEqual(JSON.parse(await call('mailer', 'credential', { id: mail.id })), {
    kind: 'oauth',
    accessToken: service.accessToken,
  });

  const second = press('diary', 'add', { provider: 'mailer' });
  const diaryCard = await cardOf('app.login', 'diary');
  assert.deepEqual(diaryCard.facts.scopes, ['openid', 'write'], "the diary's own scopes");
  await signInAtWindow(diaryCard, service);
  assert.deepEqual(JSON.parse(await second), mail);
  assert.deepEqual((await listed('mailer'))?.apps, ['diary', 'mailer']);
  assert.ok(kept('diary', mail.id), 'the diary keeps a sign-in of its own');
  assert.equal(
    (await daemon.client.accounts.list()).filter((a) => a.provider === 'mailer').length,
    1,
    'the same account the service names is not added twice',
  );
});

test('an OAuth credential past half its lifetime is refreshed first', async () => {
  const account = await signIn('mailer', 'mailer-brief', brief);
  const landed = Date.now();
  await new Promise((r) => setTimeout(r, landed + 1_200 - Date.now()));
  const credential = JSON.parse(await call('mailer', 'credential', { id: account.id }));
  assert.deepEqual(brief.refreshed, [credential.accessToken]);
  assert.deepEqual(brief.tokenRequests.at(-1), {
    grant_type: 'refresh_token',
    refresh_token: brief.refreshToken,
    client_id: CLIENT,
  });
  assert.equal(kept('mailer', account.id)?.accessToken, credential.accessToken);
});

test('taking an OAuth account off one app ends that sign-in here alone while another app holds one, and off the last app revokes it at the service', async () => {
  const revoked = service.revocations.length;
  assert.equal(await daemon.client.accounts.detach(mail.id, 'diary'), null);
  assert.equal(service.revocations.length, revoked, 'the mailer still holds a sign-in');
  await keychainGone(daemon, `app:diary/account:${mail.id}`, appsService(daemon.dataRoot));
  assert.match(
    await call('diary', 'credential', { id: mail.id }),
    /^failed: .*not attached to this app/,
  );
  assert.deepEqual((await listed('mailer'))?.apps, ['mailer']);

  assert.equal(await daemon.client.accounts.detach(mail.id, 'mailer'), null);
  assert.deepEqual(service.revocations.slice(revoked), [
    { token: service.refreshToken, token_type_hint: 'refresh_token', client_id: CLIENT },
  ]);
  await keychainGone(daemon, `app:mailer/account:${mail.id}`, appsService(daemon.dataRoot));
  assert.deepEqual((await listed('mailer'))?.apps, []);
});

test('removing a filled-in account takes it off every app and deletes its password', async () => {
  assert.equal(await daemon.client.accounts.remove(calendar.id), null);
  assert.equal(await listed('calendar-server'), undefined);
  await keychainGone(daemon, `account:${calendar.id}/secrets`);
  assert.match(
    await call('mailer', 'credential', { id: calendar.id }),
    /^failed: .*not attached to this app/,
  );
  const file = await readFile(join(daemon.dataRoot, 'accounts.json'), 'utf8');
  assert.ok(!file.includes(calendar.id));
});

// ---- Where a token or a password never goes ------------------------------------------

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

test('a token or a password never reaches the authority log, the local log, the account list, a view or a file of the data root', async () => {
  const secrets = [
    PASSWORD,
    service.accessToken,
    service.refreshToken,
    brief.accessToken,
    brief.refreshToken,
    ...brief.refreshed,
  ];
  const holds = (text: string) => secrets.some((s) => text.includes(s));
  assert.equal(holds(JSON.stringify(await authoritySince(daemon, 0))), false);
  assert.equal(holds(await localLog(daemon)), false);
  assert.equal(holds(daemon.output.join('')), false, "the daemon's own output");
  const accounts = await daemon.raw('GET', '/accounts');
  assert.equal(accounts.status, 200);
  assert.equal(holds(accounts.text), false);
  assert.deepEqual(
    await filesHolding(daemon.dataRoot, secrets),
    [],
    'no file of the data root holds one',
  );
  const view = await hostView(daemon, 'mailer');
  isRefusal(
    await daemon.raw('GET', view.path('/accounts')),
    404,
    'not-found',
    'a view reaches no GET /accounts',
  );
});
