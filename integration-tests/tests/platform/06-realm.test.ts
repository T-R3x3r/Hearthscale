/**
 * Everything an app's code reaches. The realm documents answer before any
 * token and serve nothing outside the package; a realm token is minted for
 * one guest of one attachment and reaches its own app and the realm scope
 * only; the realm's private routes (invoke, the store, assets, events)
 * follow their rules. An app backend runs its declared tools in its own
 * fenced host, its `uses` decide the namespaces it reaches and a body's
 * flags what it may do. Views are served, hosted and called, and an app's
 * readers claim extensions for the read tool through promotion.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { platformService, startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { MANIFEST_API, chatApp, linkApp, writeApp } from '../../lib/fixtures.ts';
import { repo, requireFrom } from '../../lib/repo.ts';
import { ClientError, connect, register } from '../../../packages/client/src/index.ts';
import type { Ask, Content, Entry, PlatformEvent } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;

// ---- Helpers ---------------------------------------------------------------

const BRIDGE = ['tool_search', 'tool_call'];

/** The refusal a call answered; fails when it succeeded. */
async function refusal(call: Promise<unknown>): Promise<ClientError> {
  try {
    await call;
  } catch (e) {
    if (e instanceof ClientError) return e;
    throw e;
  }
  assert.fail('the call was not refused');
}

async function until<T>(
  probe: () => Promise<T | null | undefined | false>,
  what: string,
  ms = 30_000,
): Promise<T> {
  const end = Date.now() + ms;
  let last: unknown;
  while (Date.now() < end) {
    last = await probe();
    if (last) return last as T;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`timed out after ${ms} ms waiting for ${what}; last saw ${JSON.stringify(last)}`);
}

function ofType<T extends Entry['type']>(entries: Entry[], type: T): Extract<Entry, { type: T }>[] {
  return entries.filter((e): e is Extract<Entry, { type: T }> => e.type === type);
}

function textOf(content: Content[]): string {
  return content
    .filter((p) => p.kind === 'text')
    .map((p) => (p as { text: string }).text)
    .join('');
}

async function authorityMark(): Promise<number> {
  return (await daemon.client.authority()).at(-1)?.seq ?? 0;
}

async function actsSince(mark: number) {
  return (await daemon.client.authority(mark)).map(({ seq: _seq, at: _at, ...act }) => act);
}

/** One request with no token at all. */
async function bare(path: string, headers: Record<string, string> = {}) {
  const res = await fetch(`${daemon.url}${path}`, { headers });
  const bytes = Buffer.from(await res.arrayBuffer());
  const text = bytes.toString('utf8');
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  return { status: res.status, headers: res.headers, bytes, text, body };
}

/** One request whose body is bytes, with a token. */
async function sendBytes(
  method: string,
  path: string,
  token: string,
  bytes: Buffer,
  mediaType: string,
) {
  const res = await fetch(`${daemon.url}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': mediaType },
    body: new Uint8Array(bytes),
  });
  const text = await res.text();
  return { status: res.status, body: text ? (JSON.parse(text) as unknown) : null };
}

/** A second attachment of the daemon, registered with the bootstrap token
 *  as another window would. */
async function secondAttachment() {
  const keyring = requireFrom('apps/hearthp')('@napi-rs/keyring') as {
    Entry: new (service: string, account: string) => { getPassword(): string | null };
  };
  const bootstrap = new keyring.Entry(platformService(daemon.dataRoot), 'bootstrap').getPassword();
  assert.ok(bootstrap, 'the bootstrap token is in the keychain');
  const registered = await register(daemon.url, bootstrap, { commands: false });
  return {
    id: registered.surface.id,
    token: registered.token,
    client: connect({ url: daemon.url, token: registered.token }),
  };
}

/** Runs one turn of a session on queued replies and answers its entries. */
async function turn(session: string, text: string, turns: number): Promise<Entry[]> {
  await daemon.client.sessions.post(session, {
    type: 'user.message',
    parts: [{ kind: 'text', text }],
  });
  return daemon.waitFor(session, (es) => ofType(es, 'turn.finished').length === turns);
}

const SCOPE = { error: 'scope', message: 'this route is not open to the realm scope' };
const OWN_ONLY = { error: 'scope', message: 'a realm reaches its own app only' };

// ---- The apps every test reaches ---------------------------------------------

const PAGES_BACKEND = `'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
let ctx;
const code = (fn) => {
  try {
    fn();
    return 'allowed';
  } catch (e) {
    return e.code || e.message;
  }
};
module.exports = {
  activate(context) {
    ctx = context;
  },
  invoke: {
    async echo(params, context) {
      return { params, app: context.app, api: context.api, same: context === ctx };
    },
    async fail() {
      throw new Error('the page asked for a failure');
    },
    async nothing() {},
    async remember(params) {
      await ctx.store.set(params.key, params.value);
      return 'kept';
    },
    async recall(params) {
      return ctx.store.get(params.key);
    },
    async emit(params) {
      await ctx.events.emit({ name: 'ping', data: params, durable: false });
      return 'sent';
    },
    async asset(params) {
      const held = await ctx.assets.get(params.id);
      return { mediaType: held.mediaType, text: Buffer.from(held.bytes).toString('utf8') };
    },
    async probe(params) {
      let reach;
      try {
        const res = await fetch('http://127.0.0.1:' + params.port + '/hello');
        reach = 'status ' + res.status;
      } catch (e) {
        reach = (e.cause && e.cause.code) || e.message;
      }
      return {
        user: os.userInfo().username,
        readOutside: code(() => fs.readFileSync(params.outside, 'utf8')),
        readPackage: code(() => fs.readFileSync(path.join(__dirname, 'app.json'), 'utf8')),
        writePackage: code(() => fs.writeFileSync(path.join(__dirname, 'written.txt'), 'x')),
        writeData: code(() => fs.writeFileSync(path.join(ctx.mounts[0].path, 'probe.txt'), 'kept')),
        spawn: code(() => cp.execFileSync(process.execPath, ['-e', '0'])),
        daemonEnv: ['HEARTHSCALE_DATA_ROOT', 'HEARTHSCALE_API', 'HEARTHSCALE_MARKET_URL'].filter(
          (key) => process.env[key] !== undefined,
        ),
        appId: process.env.HEARTHSCALE_APP_ID,
        reach,
      };
    },
  },
};
`;

const PAGE = 'export default function activate(client) { client.view(() => () => {}); }\n';
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><rect width="2" height="2"/></svg>';

let pagesDir = '';

before(async () => {
  ({ daemon, model } = await startWithModel());
  const outside = join(daemon.scratch, 'outside');
  await mkdir(outside, { recursive: true });
  await writeFile(join(outside, 'secret.txt'), 'a file beside the package');
  pagesDir = await writeApp(
    daemon,
    {
      id: 'pages',
      name: 'Pages',
      version: '1.0.0',
      description: 'An app with a page of its own and a backend.',
      icon: 'icon.svg',
      environment: { kind: 'process' },
      contributes: { main: { kind: 'own', title: 'Pages' } },
    },
    {
      'backend.js': PAGES_BACKEND,
      'ui.js': PAGE,
      'ui.css': '.pages { color: var(--text); }\n',
      'icon.svg': SVG,
      'assets/picture.svg': SVG.replace('<rect', '<circle'),
      'assets/ui/button.svg': SVG.replace('rect', 'path'),
      'prompt/notes.md': 'Not a served file.',
      'views/hidden.js': 'export {};',
    },
  );
  await symlink(outside, join(pagesDir, 'assets', 'outside'), 'junction');
  await linkApp(daemon, pagesDir);
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'shy',
        name: 'Shy',
        version: '1.0.0',
        description: 'A page with no backend.',
        contributes: { main: { kind: 'own', title: 'Shy' } },
      },
      { 'ui.js': PAGE },
    ),
  );
});

after(async () => {
  await daemon?.stop();
});

// ---- The documents a realm loads -----------------------------------------------

test('the realm page answers before any token, with its policy and the boot script it names by hash', async () => {
  const page = await bare('/realm/pages');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type') ?? '', /^text\/html/);
  const boot = /<script type="module">([\s\S]*)<\/script><\/body><\/html>$/.exec(page.text)?.[1];
  assert.ok(boot, 'the page carries its boot script inline');
  const hash = createHash('sha256').update(boot).digest('base64');
  const csp = [
    "default-src 'none'",
    `script-src 'self' 'sha256-${hash}'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-src 'none'",
  ].join('; ');
  assert.ok(
    page.text.includes(`<meta http-equiv="Content-Security-Policy" content="${csp}">`),
    'the policy runs exactly the inline boot script and this daemon',
  );
  assert.ok(page.text.includes('<html class="hs-shell hs-realm">'));
  assert.ok(page.text.includes('<title>Pages</title>'));
  assert.ok(page.text.includes('<link rel="stylesheet" href="/ui/ui.css">'));
  assert.ok(
    page.text.includes('<style>@import url("/apps/pages/ui/ui.css") layer(hs.base);</style>'),
  );
  assert.ok(boot.includes("await import('/apps/pages/ui/ui.js')"));
  assert.ok(boot.includes('bridge.ready()'));

  const shy = await bare('/realm/shy', { authorization: 'Bearer not-a-token' });
  assert.equal(shy.status, 200, 'a token that names nothing does not matter to a realm document');
  assert.ok(!shy.text.includes('@import'), 'a package with no ui.css imports none');

  await chatApp(daemon, 'pageless');
  assert.deepEqual((await bare('/realm/pageless')).body, {
    error: 'not-found',
    message: 'this app has no page',
  });
  for (const id of ['nobody-here', 'Pages', 'pa_ges']) {
    const missing = await bare(`/realm/${id}`);
    assert.equal(missing.status, 404, id);
    assert.deepEqual(missing.body, { error: 'not-found', message: 'no such app' }, id);
  }

  const behind = await bare('/apps/pages');
  assert.equal(behind.status, 401, "the app's record is behind the token");
  assert.deepEqual(behind.body, {
    error: 'unauthorized',
    message: 'no live attachment holds this token',
  });

  const foreign = await new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port: daemon.port,
        path: '/realm/pages',
        headers: { host: 'evil.example' },
      },
      (res) => {
        let body = '';
        res.on('data', (c: Buffer) => (body += c.toString('utf8')));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
      },
    );
    req.on('error', reject);
    req.end();
  });
  assert.equal(foreign.status, 403);
  assert.deepEqual(JSON.parse(foreign.body), {
    error: 'refused',
    message: 'the daemon does not answer to the host evil.example',
  });
});

test("an app's fixed files are served before any token, and nothing outside them", async () => {
  const script = await bare('/apps/pages/ui/ui.js');
  assert.equal(script.status, 200);
  assert.equal(script.headers.get('content-type'), 'text/javascript');
  assert.equal(script.text, PAGE);
  const etag = script.headers.get('etag');
  assert.equal(
    etag,
    `"${createHash('sha256').update(PAGE).digest('hex').slice(0, 32)}"`,
    'the etag is the hash of the bytes',
  );
  const again = await bare('/apps/pages/ui/ui.js', { 'if-none-match': etag! });
  assert.equal(again.status, 304);
  assert.equal(again.bytes.length, 0);

  const served: [string, string, string][] = [
    ['ui.css', 'text/css', '.pages { color: var(--text); }\n'],
    ['icon.svg', 'image/svg+xml', SVG],
    ['assets/picture.svg', 'image/svg+xml', SVG.replace('<rect', '<circle')],
  ];
  for (const [name, type, body] of served) {
    const file = await bare(`/apps/pages/ui/${name}`);
    assert.equal(file.status, 200, name);
    assert.equal(file.headers.get('content-type'), type, name);
    assert.equal(file.text, body, name);
  }

  assert.equal(
    readFileSync(join(pagesDir, 'assets', 'outside', 'secret.txt'), 'utf8'),
    'a file beside the package',
    'the link under assets reaches outside the package on disk',
  );
  const refused = [
    'app.json',
    'backend.js',
    'prompt/notes.md',
    'views/hidden.js',
    'icon.png',
    'assets',
    'assets/outside/secret.txt',
    '..%2F..%2Fplatform%2Fapps.json',
    'assets%2F..%2Fapp.json',
    'assets/..%5Capp.json',
    'assets/%2E%2E/app.json',
    'assets%2F..%2F..%2Foutside%2Fsecret.txt',
  ];
  for (const name of refused) {
    const file = await bare(`/apps/pages/ui/${name}`);
    assert.equal(file.status, 404, name);
    assert.deepEqual(file.body, { error: 'not-found', message: 'no such file' }, name);
  }
  for (const path of ['/apps/nobody-here/ui/ui.js', '/apps/Pages/ui/ui.js']) {
    assert.deepEqual((await bare(path)).body, { error: 'not-found', message: 'no such app' }, path);
  }
});

test('a file in a folder named ui under assets is served like any other asset', async () => {
  const file = await bare('/apps/pages/ui/assets/ui/button.svg');
  assert.equal(file.status, 200, 'the manifest admits every path under assets/');
  assert.equal(file.text, SVG.replace('rect', 'path'));
});

test("the design system's build is served to every realm, and nothing else of the daemon", async () => {
  const uiDir = join(repo, 'apps', 'hearthp', 'dist', 'ui');
  const sheet = await bare('/ui/ui.css');
  assert.equal(sheet.status, 200);
  assert.equal(sheet.headers.get('content-type'), 'text/css');
  assert.equal(sheet.headers.get('cache-control'), 'no-cache');
  assert.deepEqual(sheet.bytes, readFileSync(join(uiDir, 'ui.css')));
  assert.equal(
    (await bare('/ui/ui.css', { 'if-none-match': sheet.headers.get('etag')! })).status,
    304,
  );

  const chat = await bare('/ui/realm/chat.js');
  assert.equal(chat.status, 200);
  assert.equal(chat.headers.get('content-type'), 'text/javascript');
  assert.deepEqual(chat.bytes, readFileSync(join(uiDir, 'realm', 'chat.js')));
  const font = await bare('/ui/fonts/InterVariable.woff2');
  assert.equal(font.status, 200);
  assert.equal(font.headers.get('content-type'), 'font/woff2');
  const sdk = await bare('/ui/mcp-apps.js');
  assert.equal(sdk.status, 200);
  assert.equal(sdk.headers.get('content-type'), 'text/javascript');
  assert.deepEqual(sdk.bytes, readFileSync(join(uiDir, 'mcp-apps.js')));

  for (const name of [
    'Button.js',
    'chat.js',
    '..%2Fhearthp.mjs',
    '..%2Fhost%2Fapp-host.cjs',
    '..%2F..%2F..%2F..%2Fpackages%2Fui%2Fsrc%2Ftheme.css',
    'realm%2F..%2F..%2Fui%2Fui.css',
  ]) {
    const file = await bare(`/ui/${name}`);
    assert.equal(file.status, 404, name);
    assert.deepEqual(file.body, { error: 'not-found', message: 'no such file' }, name);
  }
});

// ---- Realm tokens -----------------------------------------------------------------

test('a realm token is minted for a runnable app and ends with its attachment or its app', async () => {
  const mark = await authorityMark();
  const token = await daemon.client.tokens.realm('pages', 'guest-1');
  assert.match(token, /^[0-9a-f]{64}$/);
  assert.notEqual(token, daemon.token);
  assert.deepEqual(await actsSince(mark), [
    {
      by: { kind: 'surface', id: daemon.surfaceId },
      type: 'token.minted',
      kind: 'realm',
      app: 'pages',
    },
  ]);
  const hello = await daemon.raw('GET', '/hello', undefined, token);
  assert.equal(hello.status, 200);
  assert.equal(
    (hello.body as { seq?: unknown }).seq,
    undefined,
    'a realm is not an attached window',
  );

  const missingApp = await daemon.raw('POST', '/tokens', { instance: 'guest-1' });
  assert.deepEqual(
    [missingApp.status, missingApp.body],
    [400, { error: 'invalid', message: 'app is required' }],
  );
  const missingInstance = await daemon.raw('POST', '/tokens', { app: 'pages' });
  assert.deepEqual(
    [missingInstance.status, missingInstance.body],
    [400, { error: 'invalid', message: 'instance is required' }],
  );
  const unknown = await refusal(daemon.client.tokens.realm('nobody-here', 'guest-1'));
  assert.equal(unknown.status, 403);
  assert.equal(unknown.message, 'no app "nobody-here"');
  const byRealm = await daemon.raw('POST', '/tokens', { app: 'pages', instance: 'x' }, token);
  assert.deepEqual([byRealm.status, byRealm.body], [403, SCOPE]);

  const second = await secondAttachment();
  const theirs = await second.client.tokens.realm('pages', 'guest-2');
  assert.equal((await daemon.raw('GET', '/apps/pages', undefined, theirs)).status, 200);
  await second.client.detach(second.id);
  const ended = await daemon.raw('GET', '/apps/pages', undefined, theirs);
  assert.deepEqual(
    [ended.status, ended.body],
    [401, { error: 'unauthorized', message: 'no live attachment holds this token' }],
  );
  assert.equal(
    (await daemon.raw('GET', '/apps/pages', undefined, token)).status,
    200,
    "another attachment's detach leaves this one's realm alone",
  );

  const shyToken = await daemon.client.tokens.realm('shy', 'guest-3');
  await daemon.client.apps.disable('shy');
  const disabled = await daemon.raw('GET', '/apps/shy', undefined, shyToken);
  assert.equal(disabled.status, 401, "a disabled app's realm tokens end");
  const refused = await refusal(daemon.client.tokens.realm('shy', 'guest-3'));
  assert.equal(refused.status, 403);
  assert.equal(refused.message, 'Shy is switched off');
  await daemon.client.apps.enable('shy');
  assert.equal(
    (await daemon.raw('GET', '/apps/shy', undefined, shyToken)).status,
    401,
    'enabling again does not bring an ended token back',
  );
});

test('a realm token reaches its own app and the realm routes, and every surface route refuses it', async () => {
  const token = await daemon.client.tokens.realm('pages', 'guest-scope');
  const own = await daemon.raw('GET', '/apps', undefined, token);
  assert.equal(own.status, 200);
  assert.deepEqual(
    (own.body as { id: string }[]).map((r) => r.id),
    ['pages'],
    'a realm lists its own app alone',
  );
  assert.deepEqual(
    (await daemon.raw('GET', '/apps/pages', undefined, token)).body,
    await daemon.client.apps.get('pages'),
  );
  assert.equal((await daemon.raw('GET', '/apps/pages/environment', undefined, token)).status, 200);
  for (const [method, path, body] of [
    ['GET', '/apps/shy'],
    ['GET', '/apps/shy/environment'],
    ['POST', '/apps/shy/invoke', { method: 'echo' }],
    ['GET', '/apps/shy/store/key'],
    ['PUT', '/apps/shy/store/key', { value: 1 }],
    ['POST', '/sessions', { app: 'shy' }],
  ] as [string, string, unknown?][]) {
    const answer = await daemon.raw(method, path, body, token);
    assert.deepEqual([answer.status, answer.body], [403, OWN_ONLY], `${method} ${path}`);
  }

  await chatApp(daemon, 'chatter');
  await daemon.client.sessions.create({ app: 'chatter' });
  assert.deepEqual((await daemon.raw('GET', '/sessions', undefined, token)).body, []);
  assert.deepEqual(
    (await daemon.raw('GET', '/sessions?app=chatter', undefined, token)).body,
    [],
    'a realm cannot widen the session list by a query',
  );
  await daemon.client.grants.add({
    principal: { kind: 'app', id: 'chatter' },
    right: 'net.host',
    subject: 'example.org',
    label: 'Chatter may reach example.org',
  });
  assert.deepEqual((await daemon.raw('GET', '/grants', undefined, token)).body, []);

  const surfaceOnly: [string, string, unknown?][] = [
    ['GET', '/apps/leftover'],
    ['POST', '/apps/pages/enable'],
    ['POST', '/apps/pages/disable'],
    ['POST', '/apps/pages/revoke'],
    ['PATCH', '/apps/pages/attach', { app: 'chatter', attached: false }],
    ['DELETE', '/apps/pages'],
    ['DELETE', '/apps/leftover/pages'],
    ['POST', '/apps/dev', { path: pagesDir }],
    ['POST', '/tokens', { app: 'pages', instance: 'x' }],
    ['GET', '/readers'],
    ['POST', '/readers/promote', { app: 'pages', extension: '.txt' }],
    ['GET', '/authority'],
    ['GET', '/asks'],
    [
      'POST',
      '/grants',
      { principal: { kind: 'app', id: 'pages' }, right: 'net.host', subject: 'a.b' },
    ],
    ['GET', '/levels'],
    ['PUT', '/levels', { app: 'pages', level: 'skip' }],
    ['POST', '/views/instances', { app: 'pages', view: 'v', session: 's', call: 'c' }],
    ['GET', '/views/pages/v'],
    ['POST', '/views/calls', { instance: 'x', name: 'y' }],
    ['GET', '/connectors'],
    ['GET', '/market'],
    ['GET', '/memory'],
    ['GET', '/models/providers'],
    ['POST', '/shutdown'],
  ];
  for (const [method, path, body] of surfaceOnly) {
    const answer = await daemon.raw(method, path, body, token);
    assert.deepEqual([answer.status, answer.body], [403, SCOPE], `${method} ${path}`);
  }
  assert.equal((await daemon.client.apps.get('pages')).state, 'enabled');

  const surfaceWords = { error: 'scope', message: 'this route is not open to the surface scope' };
  for (const [method, path, body] of [
    ['POST', '/apps/pages/invoke', { method: 'echo' }],
    ['GET', '/apps/pages/store/key'],
    ['PUT', '/apps/pages/store/key', { value: 1 }],
    ['POST', '/assets/0000/release'],
  ] as [string, string, unknown?][]) {
    const answer = await daemon.raw(method, path, body);
    assert.deepEqual([answer.status, answer.body], [403, surfaceWords], `${method} ${path}`);
  }
});

// ---- The realm's private routes --------------------------------------------------

test("the realm calls its own backend's invoke handlers, which run with the app's context", async () => {
  const token = await daemon.client.tokens.realm('pages', 'guest-invoke');
  const echoed = await daemon.raw(
    'POST',
    '/apps/pages/invoke',
    { method: 'echo', params: { words: ['a', 'b'], n: 2 } },
    token,
  );
  assert.equal(echoed.status, 200);
  assert.deepEqual(echoed.body, {
    value: {
      params: { words: ['a', 'b'], n: 2 },
      app: { id: 'pages', version: '1.0.0' },
      api: MANIFEST_API,
      same: true,
    },
  });
  assert.ok(
    (await daemon.client.apps.environment('pages')).host,
    'the first call started the host',
  );

  assert.deepEqual(
    (await daemon.raw('POST', '/apps/pages/invoke', { method: 'nothing' }, token)).body,
    { value: null },
  );
  const failed = await daemon.raw('POST', '/apps/pages/invoke', { method: 'fail' }, token);
  assert.deepEqual(
    [failed.status, failed.body],
    [403, { error: 'refused', message: 'the page asked for a failure' }],
  );
  const unknown = await daemon.raw('POST', '/apps/pages/invoke', { method: 'launch' }, token);
  assert.deepEqual(
    [unknown.status, unknown.body],
    [403, { error: 'refused', message: 'no invoke method "launch"' }],
  );
  const missing = await daemon.raw('POST', '/apps/pages/invoke', { params: {} }, token);
  assert.deepEqual(
    [missing.status, missing.body],
    [400, { error: 'invalid', message: 'method is required' }],
  );
});

test("the realm's store is the backend's store, kept in the app's data folder", async () => {
  const token = await daemon.client.tokens.realm('pages', 'guest-store');
  const store = (key: string) => `/apps/pages/store/${key}`;
  assert.deepEqual((await daemon.raw('GET', store('never.set'), undefined, token)).body, {
    value: null,
  });
  const put = await daemon.raw(
    'PUT',
    store('theme:choice'),
    { value: { dark: true, size: 3 } },
    token,
  );
  assert.deepEqual([put.status, put.body], [200, { stored: true }]);
  assert.deepEqual((await daemon.raw('GET', store('theme:choice'), undefined, token)).body, {
    value: { dark: true, size: 3 },
  });
  assert.deepEqual(
    (
      await daemon.raw(
        'POST',
        '/apps/pages/invoke',
        { method: 'recall', params: { key: 'theme:choice' } },
        token,
      )
    ).body,
    { value: { dark: true, size: 3 } },
    'the backend reads what the page stored',
  );
  await daemon.raw(
    'POST',
    '/apps/pages/invoke',
    { method: 'remember', params: { key: 'from-backend', value: [1, 2, 3] } },
    token,
  );
  assert.deepEqual((await daemon.raw('GET', store('from-backend'), undefined, token)).body, {
    value: [1, 2, 3],
  });
  const onDisk = JSON.parse(
    await readFile(join(daemon.dataRoot, 'app-data', 'pages', 'store.json'), 'utf8'),
  ) as Record<string, unknown>;
  assert.deepEqual(onDisk['theme:choice'], { dark: true, size: 3 });
  assert.deepEqual(onDisk['from-backend'], [1, 2, 3]);

  const cleared = await daemon.raw('PUT', store('theme:choice'), {}, token);
  assert.equal(cleared.status, 200);
  assert.deepEqual((await daemon.raw('GET', store('theme:choice'), undefined, token)).body, {
    value: null,
  });

  const invalid = { error: 'invalid', message: 'the key is one to 128 plain characters' };
  for (const key of ['two%20words', 'x'.repeat(129), 'caf%C3%A9']) {
    const got = await daemon.raw('GET', store(key), undefined, token);
    assert.deepEqual([got.status, got.body], [400, invalid], key);
    const set = await daemon.raw('PUT', store(key), { value: 1 }, token);
    assert.deepEqual([set.status, set.body], [400, invalid], key);
  }
  assert.equal((await daemon.raw('GET', store('x'.repeat(128)), undefined, token)).status, 200);
});

test('a page with no backend keeps values in the store too', async () => {
  const token = await daemon.client.tokens.realm('shy', 'guest-shy');
  const put = await daemon.raw('PUT', '/apps/shy/store/scroll', { value: 120 }, token);
  assert.deepEqual([put.status, put.body], [200, { stored: true }]);
  assert.deepEqual((await daemon.raw('GET', '/apps/shy/store/scroll', undefined, token)).body, {
    value: 120,
  });
});

test("a realm uploads, reads and releases its app's own assets", async () => {
  const token = await daemon.client.tokens.realm('pages', 'guest-assets');
  const bytes = Buffer.from('a note the page kept');
  const uploaded = await sendBytes('POST', '/assets?name=note.txt', token, bytes, 'text/plain');
  assert.equal(uploaded.status, 201);
  const asset = uploaded.body as {
    id: string;
    bytes: number;
    mediaType: string;
    references: unknown;
  };
  assert.equal(asset.id, createHash('sha256').update(bytes).digest('hex'));
  assert.equal(asset.bytes, bytes.length);
  assert.equal(asset.mediaType, 'text/plain');
  assert.deepEqual(asset.references, [{ owner: { kind: 'app', id: 'pages' }, name: 'note.txt' }]);

  const read = await fetch(`${daemon.url}/assets/${asset.id}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(read.status, 200);
  assert.equal(await read.text(), 'a note the page kept');
  assert.deepEqual(
    (
      await daemon.raw(
        'POST',
        '/apps/pages/invoke',
        { method: 'asset', params: { id: asset.id } },
        token,
      )
    ).body,
    { value: { mediaType: 'text/plain', text: 'a note the page kept' } },
    'the backend reads what its page uploaded',
  );
  const other = await daemon.client.tokens.realm('shy', 'guest-other');
  const foreign = await daemon.raw('GET', `/assets/${asset.id}`, undefined, other);
  assert.deepEqual(
    [foreign.status, foreign.body],
    [404, { error: 'not-found', message: 'no such asset' }],
  );
  const noSession = await sendBytes('POST', '/assets', daemon.token, bytes, 'text/plain');
  assert.deepEqual(
    [noSession.status, noSession.body],
    [400, { error: 'invalid', message: 'session is required' }],
  );
  const empty = await sendBytes('POST', '/assets', token, Buffer.alloc(0), 'text/plain');
  assert.deepEqual(
    [empty.status, empty.body],
    [400, { error: 'invalid', message: 'the upload is empty' }],
  );

  const released = await daemon.raw('POST', `/assets/${asset.id}/release`, undefined, token);
  assert.deepEqual([released.status, released.body], [200, { released: true }]);
  const gone = await daemon.raw('GET', `/assets/${asset.id}`, undefined, token);
  assert.equal(gone.status, 404, 'the bytes go with the last reference');
});

test("a realm's event stream carries its own app's events and nothing of other apps", async () => {
  const token = await daemon.client.tokens.realm('pages', 'guest-events');
  const realm = connect({ url: daemon.url, token });
  const controller = new AbortController();
  const heard: PlatformEvent[] = [];
  const reading = (async () => {
    try {
      for await (const event of realm.events(0, controller.signal)) heard.push(event);
    } catch {
      // Aborted.
    }
  })();
  await new Promise((r) => setTimeout(r, 300));
  const chatter = await daemon.client.sessions.create({ app: 'chatter' });
  let surface: PlatformEvent[] = [];
  try {
    surface = await daemon.collectEvents(async () => {
      const sent = await daemon.raw(
        'POST',
        '/apps/pages/invoke',
        { method: 'emit', params: { n: 1 } },
        token,
      );
      assert.deepEqual(sent.body, { value: 'sent' });
      await daemon.client.sessions.patch(chatter.id, { title: 'Renamed elsewhere' });
      await daemon.client.apps.disable('shy');
      await daemon.client.apps.enable('shy');
    });
    await until(
      async () => heard.some((e) => e.type === 'app.event'),
      'the app event in the realm',
    );
  } finally {
    controller.abort();
    await reading;
  }
  const ping = { type: 'app.event', app: 'pages', name: 'ping', data: { n: 1 } };
  assert.ok(
    surface.some((e) => JSON.stringify(e) === JSON.stringify(ping)),
    'a window hears it',
  );
  assert.deepEqual(
    heard.filter((e) => e.type === 'app.event'),
    [ping],
  );
  assert.ok(
    surface.some((e) => e.type === 'app.changed' && e.id === 'shy'),
    "a window hears the other app's changes",
  );
  assert.deepEqual(
    heard.filter(
      (e) =>
        (e.type === 'app.changed' && e.id !== 'pages') ||
        ((e.type === 'session.changed' || e.type === 'entry') &&
          (e.type === 'entry' ? e.entry.session : e.session) === chatter.id),
    ),
    [],
    "a realm hears nothing of another app's sessions and changes",
  );
});

// ---- An app backend ---------------------------------------------------------------

const GREET_TOOL = {
  name: 'greet',
  title: 'Greet',
  description: 'Composes a greeting for a name.',
  input: {
    type: 'object',
    properties: { name: { type: 'string', description: 'The name to greet.' } },
    required: ['name'],
  },
  mutating: false,
  outbound: false,
};

test("an app's declared tool runs in its own host, and its result lands in the log and reaches the model", async () => {
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'greeter',
        name: 'Greeter',
        version: '1.0.0',
        description: 'An app with one tool of its own.',
        environment: { kind: 'process' },
        agent: { name: 'Greeter', model: { kind: 'chat', tools: true }, tools: ['greet'] },
        tools: [GREET_TOOL],
        contributes: { main: { kind: 'chat', title: 'Greeter' } },
      },
      {
        'backend.js': `'use strict';
module.exports = {
  tools: {
    greet(input, run) {
      run.progress('Composing a greeting for ' + input.name);
      return 'Hello, ' + input.name + '!';
    },
  },
};
`,
      },
    ),
  );
  const session = await daemon.client.sessions.create({ app: 'greeter' });
  const asked = model.turnRequests.length;
  model.queue(
    { toolCalls: [{ name: 'greet', arguments: { name: 'Morgan' } }] },
    { text: 'Greeted.' },
  );
  let entries: Entry[] = [];
  const events = await daemon.collectEvents(async () => {
    entries = await turn(session.id, 'Greet Morgan.', 1);
  });

  const first = model.turnRequests[asked]!;
  assert.deepEqual(first.tools, [
    {
      type: 'function',
      function: {
        name: 'greet',
        description: GREET_TOOL.description,
        parameters: GREET_TOOL.input,
      },
    },
  ]);
  const prepared = ofType(entries, 'call.prepared');
  assert.equal(prepared.length, 1);
  assert.equal(prepared[0]!.name, 'greet');
  assert.equal(prepared[0]!.arguments, '{"name":"Morgan"}');
  assert.deepEqual(prepared[0]!.context.principal, { kind: 'app', id: 'greeter' });
  assert.deepEqual(prepared[0]!.context.chain, [{ kind: 'app', id: 'greeter' }]);
  assert.equal(prepared[0]!.context.origin, 'agent');
  assert.equal(
    ofType(entries, 'consent.decision').length,
    0,
    'a tool that only reads runs silently',
  );
  const dispatched = ofType(entries, 'call.dispatched')[0]!;
  assert.equal(dispatched.callId, prepared[0]!.callId);
  const env = await daemon.client.apps.environment('greeter');
  assert.ok(env.host);
  assert.deepEqual(dispatched.executor, {
    principal: { kind: 'app', id: 'greeter' },
    instance: `${env.host.pid}:${env.host.since}`,
  });
  const result = ofType(entries, 'tool.result')[0]!;
  assert.equal(result.callId, prepared[0]!.callId);
  assert.deepEqual(result.content, [{ kind: 'text', text: 'Hello, Morgan!' }]);
  assert.equal(result.isError, false);
  assert.equal(result.outcome, 'completed');
  assert.equal(ofType(entries, 'turn.finished')[0]!.stopReason, 'end_turn');

  const followUp = model.turnRequests[asked + 1]!;
  const toolMessage = followUp.messages.find((m) => m.role === 'tool');
  assert.deepEqual(
    { content: toolMessage?.content, id: toolMessage?.tool_call_id },
    { content: 'Hello, Morgan!', id: prepared[0]!.callId },
    'the model reads the result on its next request',
  );
  assert.ok(
    events.some(
      (e) =>
        e.type === 'run.output' &&
        e.session === session.id &&
        e.callId === prepared[0]!.callId &&
        e.output === 'Composing a greeting for Morgan',
    ),
    'the body reports its progress on the call',
  );
});

test('the backend is fenced: its files, its programs, its network and its environment', async () => {
  const token = await daemon.client.tokens.realm('pages', 'guest-fence');
  const env = await daemon.client.apps.environment('pages');
  const probed = await daemon.raw(
    'POST',
    '/apps/pages/invoke',
    {
      method: 'probe',
      params: { port: daemon.port, outside: join(daemon.scratch, 'outside', 'secret.txt') },
    },
    token,
  );
  assert.equal(probed.status, 200);
  const report = (probed.body as { value: Record<string, unknown> }).value;
  assert.equal(report.readOutside, 'ERR_ACCESS_DENIED', 'a file outside the mounts is refused');
  assert.equal(report.readPackage, 'allowed', 'the package reads');
  assert.equal(report.writePackage, 'ERR_ACCESS_DENIED', 'the package is read-only');
  assert.equal(report.writeData, 'allowed', 'the data mount is writable');
  assert.equal(report.spawn, 'ERR_ACCESS_DENIED', 'a backend starts no program of its own');
  assert.deepEqual(report.daemonEnv, [], "the daemon's own variables stay with the daemon");
  assert.equal(report.appId, 'pages');
  assert.equal(
    await readFile(join(daemon.dataRoot, 'app-data', 'pages', 'probe.txt'), 'utf8'),
    'kept',
  );
  assert.equal(existsSync(join(pagesDir, 'written.txt')), false);
  if (env.enforces.network) {
    assert.notEqual(report.reach, 'status 200', 'a fenced backend cannot reach the daemon');
    assert.notEqual(
      report.user,
      userInfo().username,
      'the fence runs the backend as its own account',
    );
  }
});

test('a declared tool with no body, or a body with no declaration, fails the activation in words', async () => {
  const tool = (name: string) => ({
    ...GREET_TOOL,
    name,
    title: name,
    description: `The tool ${name}.`,
  });
  const cases = [
    {
      id: 'lopsided',
      name: 'Lopsided',
      declared: ['wave', 'bow'],
      exported: ['wave', 'nod'],
      words:
        'Lopsided did not start: the manifest declares the tool "bow" and backend.js exports no body for it',
    },
    {
      id: 'overeager',
      name: 'Overeager',
      declared: ['wave'],
      exported: ['wave', 'nod'],
      words:
        'Overeager did not start: backend.js exports the tool "nod", which the manifest does not declare',
    },
  ];
  for (const c of cases) {
    await linkApp(
      daemon,
      await writeApp(
        daemon,
        {
          id: c.id,
          name: c.name,
          version: '1.0.0',
          description: 'A backend that does not match its manifest.',
          environment: { kind: 'process' },
          agent: { name: c.name, model: { kind: 'chat', tools: true }, tools: ['wave'] },
          tools: c.declared.map(tool),
          contributes: { main: { kind: 'chat', title: c.name } },
        },
        {
          'backend.js': `module.exports = { tools: { ${c.exported.map((n) => `${n}() { return '${n}'; }`).join(', ')} } };\n`,
        },
      ),
    );
    const session = await daemon.client.sessions.create({ app: c.id });
    model.queue({ toolCalls: [{ name: 'wave', arguments: { name: 'Morgan' } }] }, { text: 'No.' });
    const entries = await turn(session.id, 'Wave.', 1);
    const result = ofType(entries, 'tool.result')[0]!;
    assert.equal(result.isError, true, c.id);
    assert.equal(result.outcome, 'failed', c.id);
    assert.equal(textOf(result.content), c.words, c.id);
    assert.equal(ofType(entries, 'call.dispatched').length, 0, c.id);
    assert.equal((await daemon.client.apps.environment(c.id)).host, undefined, c.id);
  }
});

test('uses decides the namespaces a backend reaches, and a tool body is held to its declared flags', async () => {
  const quiet = { input: { type: 'object', properties: {} }, outbound: false };
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'narrow',
        name: 'Narrow',
        version: '1.0.0',
        description: 'A backend that reaches for more than it declared.',
        environment: { kind: 'process' },
        uses: ['sessions', 'roots'],
        agent: { name: 'Narrow', model: { kind: 'chat', tools: true }, tools: ['look', 'change'] },
        tools: [
          { ...quiet, name: 'look', title: 'Look', description: 'Reads only.', mutating: false },
          {
            ...quiet,
            name: 'change',
            title: 'Change',
            description: 'Changes a file.',
            mutating: true,
          },
        ],
        contributes: { main: { kind: 'chat', title: 'Narrow' } },
      },
      {
        'backend.js': `'use strict';
let ctx;
const attempt = async (fn) => {
  try {
    return { ok: (await fn()) ?? null };
  } catch (e) {
    return { error: e.message };
  }
};
module.exports = {
  activate(context) {
    ctx = context;
  },
  tools: {
    async look() {
      const namespaces = {};
      for (const name of ['secrets', 'notify', 'exec', 'capabilities', 'surface', 'readers', 'net', 'projects', 'sessions', 'fs', 'roots']) {
        namespaces[name] = typeof ctx[name];
      }
      return {
        namespaces,
        list: await attempt(() => ctx.sessions.list()),
        create: await attempt(() => ctx.sessions.create({ title: 'From a reading tool' })),
        write: await attempt(() => ctx.fs.write({ root: 'data', path: 'note.txt' }, 'from look')),
        ask: await attempt(() => ctx.ask({ kind: 'confirm', text: 'Go on?' })),
        leave: await attempt(() => ctx.fs.read({ root: 'data', path: '../escape.txt' })),
        foreign: await attempt(() => ctx.fs.read({ root: 'folder-00000000', path: 'x.txt' })),
      };
    },
    async change() {
      return {
        write: await attempt(() => ctx.fs.write({ root: 'data', path: 'note.txt' }, 'from change')),
        read: await attempt(() => ctx.fs.read({ root: 'data', path: 'note.txt' })),
        list: await attempt(() => ctx.fs.list({ root: 'data', path: '' })),
        elsewhere: await attempt(() => ctx.sessions.create({ app: 'chatter' })),
      };
    },
  },
};
`,
      },
    ),
  );
  await daemon.client.levels.set('narrow', 'skip');
  const session = await daemon.client.sessions.create({ app: 'narrow' });
  model.queue(
    { toolCalls: [{ name: 'look', arguments: {} }] },
    { toolCalls: [{ name: 'change', arguments: {} }] },
    { text: 'Done.' },
  );
  const entries = await turn(session.id, 'Look, then change.', 1);
  const [look, change] = ofType(entries, 'tool.result');
  assert.ok(look && change);
  assert.equal(look.isError, false);
  const { list, ...seen } = look.structured!;
  assert.deepEqual(seen, {
    namespaces: {
      secrets: 'undefined',
      notify: 'undefined',
      exec: 'undefined',
      capabilities: 'undefined',
      surface: 'undefined',
      readers: 'undefined',
      net: 'undefined',
      projects: 'undefined',
      sessions: 'object',
      fs: 'object',
      roots: 'object',
    },
    create: { error: 'capability.denied: this tool is not declared mutating' },
    write: { error: 'capability.denied: this tool is not declared mutating' },
    ask: { error: 'capability.denied: the manifest declares no ask "confirm"' },
    leave: { error: '"../escape.txt" leaves the mount' },
    foreign: { error: '"folder-00000000" is not a mount of this app' },
  });
  assert.deepEqual(
    (list as { ok: { id: string; app: string }[] }).ok.map((s) => [s.id, s.app]),
    [[session.id, 'narrow']],
    "a backend with sessions lists its app's conversations",
  );
  assert.deepEqual(change.structured, {
    write: { ok: null },
    read: { ok: 'from change' },
    list: { ok: { dirs: [], files: ['note.txt'] } },
    elsewhere: { error: 'capability.denied: the manifest does not use "sessions.create"' },
  });
  assert.equal(
    await readFile(join(daemon.dataRoot, 'app-data', 'narrow', 'note.txt'), 'utf8'),
    'from change',
  );
  assert.equal(
    (await daemon.client.sessions.list({ app: 'narrow' })).length,
    1,
    'the refused creates made no session',
  );
});

// ---- Views ---------------------------------------------------------------------------

const VIEW_ENTRY = `import { App, PostMessageTransport } from '@modelcontextprotocol/ext-apps';
const app = new App({ name: 'hits', version: '1.0.0' }, {});
const closing = '</script>';
await app.connect(new PostMessageTransport(window.parent, window.parent));
`;

async function linkViewer(): Promise<void> {
  const search = {
    name: 'search',
    title: 'Search messages',
    description: 'Finds messages that match words.',
    input: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    mutating: false,
    outbound: false,
    view: 'hits',
  };
  const send = {
    name: 'send',
    title: 'Send a reply',
    description: 'Sends a reply to a message.',
    input: {
      type: 'object',
      properties: { to: { type: 'string' }, text: { type: 'string' } },
      required: ['to', 'text'],
    },
    mutating: true,
    outbound: false,
  };
  const secret = {
    name: 'secret',
    title: 'Secret',
    description: 'Kept to the plugin itself.',
    input: { type: 'object', properties: {} },
    mutating: false,
    outbound: false,
  };
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'viewer',
        name: 'Viewer',
        version: '1.0.0',
        description: 'Messages with a view of their own.',
        environment: { kind: 'process' },
        tools: [search, send, secret],
        capabilities: {
          tools: ['search', 'send'],
          views: [
            { id: 'hits', title: 'Hits', entry: 'views/hits.js', sizes: ['inline', 'panel'] },
            { id: 'list', title: 'List', entry: 'views/list.js', sizes: ['inline'] },
          ],
        },
      },
      {
        'views/hits.js': VIEW_ENTRY,
        'views/list.js': VIEW_ENTRY,
        'backend.js': `'use strict';
let ctx;
module.exports = {
  activate(context) {
    ctx = context;
  },
  tools: {
    async search(input) {
      const asset = await ctx.assets.put('hit list for ' + input.query, 'text/plain', 'hits.txt');
      return {
        content: [{ kind: 'asset', asset, mediaType: 'text/plain', name: 'hits.txt' }],
        structured: { hits: ['first ' + input.query, 'second ' + input.query] },
        view: 'hits',
      };
    },
    send(input) {
      return 'Sent "' + input.text + '" to ' + input.to + '.';
    },
    secret() {
      return 'hidden';
    },
  },
};
`,
      },
    ),
  );
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'inbox',
        name: 'Inbox',
        version: '1.0.0',
        description: 'An app whose agent calls the viewer through the bridge.',
        agent: { name: 'Inbox', model: { kind: 'chat', tools: true }, tools: BRIDGE },
        contributes: { main: { kind: 'chat', title: 'Inbox' } },
      },
      {},
    ),
  );
}

/** A session of the inbox whose turn called the viewer's search. */
async function searched(): Promise<{
  session: string;
  result: Extract<Entry, { type: 'tool.result' }>;
}> {
  const session = await daemon.client.sessions.create({ app: 'inbox' });
  model.queue(
    {
      toolCalls: [
        {
          name: 'tool_call',
          arguments: { calls: [{ name: 'viewer_search', arguments: { query: 'thanks' } }] },
        },
      ],
    },
    { text: 'Two messages match.' },
  );
  const entries = await turn(session.id, 'Find the thank-you messages.', 1);
  const result = ofType(entries, 'tool.result')[0];
  assert.ok(result, 'the turn called the search');
  return { session: session.id, result };
}

test("a view's resource is its entry in a document that reaches the daemon and nothing else", async () => {
  await linkViewer();
  const res = await fetch(`${daemon.url}/views/viewer/hits`, {
    headers: { authorization: `Bearer ${daemon.token}` },
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'text/html;profile=mcp-app');
  const html = await res.text();
  assert.equal(html, await daemon.client.views.resource('viewer', 'hits'));
  const origin = daemon.url;
  const csp = [
    "default-src 'none'",
    `script-src 'unsafe-inline' ${origin}`,
    `style-src 'unsafe-inline' ${origin}`,
    `img-src ${origin} data: blob:`,
    `font-src ${origin} data:`,
    "connect-src 'none'",
    "frame-src 'none'",
  ].join('; ');
  assert.ok(html.includes(`<meta http-equiv="Content-Security-Policy" content="${csp}">`));
  assert.ok(html.includes('<html class="hs-shell hs-view">'));
  assert.ok(html.includes('<title>Viewer: Hits</title>'));
  assert.ok(html.includes(`<link rel="stylesheet" href="${origin}/ui/ui.css">`));
  assert.ok(
    html.includes(
      `<script type="importmap">${JSON.stringify({ imports: { '@modelcontextprotocol/ext-apps': `${origin}/ui/mcp-apps.js` } })}</script>`,
    ),
  );
  assert.ok(
    html.includes(
      `<script type="module">${VIEW_ENTRY.replace('</script>', '<\\/script>')}</script>`,
    ),
    'the entry is inlined, and a closing tag inside it cannot end the script',
  );

  const undeclared = await refusal(daemon.client.views.resource('viewer', 'nope'));
  assert.deepEqual(
    [undeclared.status, undeclared.code, undeclared.message],
    [404, 'not-found', 'viewer declares no view nope'],
  );
  const gone = await writeApp(
    daemon,
    {
      id: 'viewer-gone',
      name: 'Viewer gone',
      version: '1.0.0',
      description: 'A view whose entry is not in the folder.',
      environment: { kind: 'process' },
      capabilities: {
        views: [{ id: 'gone', title: 'Gone', entry: 'views/gone.js', sizes: ['inline'] }],
      },
    },
    {},
  );
  const noFile = await refusal(daemon.client.apps.dev(gone));
  assert.deepEqual(
    [noFile.status, noFile.code, noFile.message],
    [403, 'refused', 'view "gone" names views/gone.js, which is not in the package'],
    'a view whose entry is missing is refused at the link',
  );
  const noApp = await refusal(daemon.client.views.resource('nobody-here', 'hits'));
  assert.equal(noApp.status, 404);
});

test('a window hosts a view for one tool result, and the view calls only what its app offers', async () => {
  const { session, result } = await searched();
  assert.deepEqual(result.view, { app: 'viewer', id: 'hits' });
  assert.equal(result.isError, false);
  const assetPart = result.content.find((p) => p.kind === 'asset') as
    { kind: 'asset'; asset: string } | undefined;
  assert.ok(assetPart, 'the asset the search answered is in the result');

  const mark = await authorityMark();
  const hosted = await daemon.client.views.instance({
    app: 'viewer',
    view: 'hits',
    session,
    call: result.callId,
  });
  assert.match(hosted.instance, /^[0-9a-f]{32}$/);
  assert.deepEqual(hosted.sizes, ['inline', 'panel']);
  assert.equal(hosted.title, 'Hits');
  assert.deepEqual(await actsSince(mark), [
    {
      by: { kind: 'surface', id: daemon.surfaceId },
      type: 'token.minted',
      kind: 'view',
      app: 'viewer',
    },
  ]);

  const asset = await daemon.client.views.asset(hosted.instance, assetPart.asset);
  assert.deepEqual(asset, {
    mediaType: 'text/plain',
    blob: Buffer.from('hit list for thanks').toString('base64'),
  });
  const other = await daemon.client.sessions.create({ app: 'inbox' });
  const elsewhere = await daemon.client.assets.upload(
    other.id,
    'other.txt',
    'text/plain',
    new TextEncoder().encode('in another conversation'),
  );
  const unreferenced = await refusal(daemon.client.views.asset(hosted.instance, elsewhere.id));
  assert.deepEqual(
    [unreferenced.status, unreferenced.message],
    [404, 'the session references no such asset'],
  );

  const called = await daemon.client.views.call(hosted.instance, 'search', { query: 'more' }, null);
  assert.equal(called.isError, false);
  assert.deepEqual(called.structured, { hits: ['first more', 'second more'] });
  const viewCalls = async () =>
    ofType(await daemon.client.sessions.entries(session), 'call.prepared').filter(
      (p) => p.under === result.callId,
    );
  const [viewCall] = await viewCalls();
  assert.ok(viewCall, 'the call is recorded under the result the view renders');
  assert.deepEqual(
    [viewCall.name, viewCall.arguments, viewCall.context.origin],
    ['viewer_search', '{"query":"more"}', 'view'],
  );
  assert.deepEqual(viewCall.context.chain, [
    { kind: 'app', id: 'inbox' },
    { kind: 'view', id: 'viewer', host: 'inbox' },
    { kind: 'app', id: 'viewer' },
  ]);
  const answered = ofType(await daemon.client.sessions.entries(session), 'tool.result').find(
    (r) => r.callId === viewCall.callId,
  )!;
  assert.deepEqual(
    [answered.under, answered.content, answered.isError],
    [result.callId, called.content, false],
  );

  const unclicked = await refusal(
    daemon.client.views.call(hosted.instance, 'send', { to: 'Morgan', text: 'Thanks!' }, null),
  );
  assert.deepEqual(
    [unclicked.status, unclicked.code, unclicked.message],
    [403, 'refused', 'send changes something or reaches out; it runs on a click inside the view'],
  );
  const kept = await refusal(daemon.client.views.call(hosted.instance, 'secret', {}, null));
  assert.deepEqual([kept.status, kept.message], [404, 'viewer offers no tool secret']);
  const foreign = await refusal(daemon.client.views.call(hosted.instance, 'look', {}, null));
  assert.deepEqual([foreign.status, foreign.message], [404, 'viewer offers no tool look']);
  const nameless = await daemon.raw('POST', '/views/calls', { instance: hosted.instance });
  assert.deepEqual(
    [nameless.status, nameless.body],
    [400, { error: 'invalid', message: 'name is required' }],
  );
  const unknown = await refusal(daemon.client.views.call('0'.repeat(32), 'search', {}, null));
  assert.deepEqual([unknown.status, unknown.message], [404, 'this window hosts no such view']);

  const second = await secondAttachment();
  try {
    const theirs = await refusal(
      second.client.views.call(hosted.instance, 'search', { query: 'x' }, null),
    );
    assert.deepEqual(
      [theirs.status, theirs.message],
      [404, 'this window hosts no such view'],
      'an instance answers only the window that minted it',
    );
    const theirAsset = await refusal(second.client.views.asset(hosted.instance, assetPart.asset));
    assert.equal(theirAsset.status, 404);
  } finally {
    await second.client.detach(second.id);
  }
  assert.equal((await viewCalls()).length, 1, 'the refused calls are not logged');
});

test('a click inside a view that changes something asks at Supervised, naming the tool and quoting the label', async () => {
  const { session, result } = await searched();
  const hosted = await daemon.client.views.instance({
    app: 'viewer',
    view: 'hits',
    session,
    call: result.callId,
  });
  assert.equal((await daemon.client.levels.get()).global, 'manual');

  const clicking = daemon.client.views.call(
    hosted.instance,
    'send',
    { to: 'Morgan', text: 'Thanks!' },
    { label: '  Send thanks  ' },
  );
  const card = await until<Ask>(
    async () => (await daemon.client.asks.list()).find((a) => a.kind === 'tool' && !a.session),
    'the card over the click',
  );
  assert.deepEqual(card.principal, { kind: 'app', id: 'inbox' });
  assert.deepEqual(card.chain, [
    { kind: 'app', id: 'inbox' },
    { kind: 'view', id: 'viewer', host: 'inbox' },
    { kind: 'app', id: 'viewer' },
  ]);
  assert.deepEqual(card.facts, {
    tool: 'viewer_send',
    title: 'Send a reply',
    source: 'viewer',
    sourceName: 'Viewer',
    arguments: '{"to":"Morgan","text":"Thanks!"}',
    label: 'Send thanks',
  });
  assert.deepEqual(
    card.options.map((o) => [o.id, o.label, o.grant?.right, o.grant?.subject, o.grant?.scope]),
    [
      ['once', 'Allow once', undefined, undefined, undefined],
      ['always', 'Always allow Send a reply', 'capability', 'app:viewer/send', 'always'],
    ],
  );
  await daemon.client.asks.answer(card.id, { allow: true, option: 'once' });
  const sent = await clicking;
  assert.deepEqual(sent, {
    content: [{ kind: 'text', text: 'Sent "Thanks!" to Morgan.' }],
    isError: false,
  });

  const declining = daemon.client.views.call(
    hosted.instance,
    'send',
    { to: 'Morgan', text: 'Again' },
    { label: 'Send again' },
  );
  const second = await until<Ask>(
    async () => (await daemon.client.asks.list()).find((a) => a.kind === 'tool' && !a.session),
    'the second card',
  );
  await daemon.client.asks.answer(second.id, { allow: false });
  assert.deepEqual(await declining, {
    content: [{ kind: 'text', text: 'The person did not allow this call.' }],
    isError: true,
  });
  const log = await daemon.client.sessions.entries(session);
  const underResult = new Set(
    ofType(log, 'call.prepared')
      .filter((p) => p.under === result.callId && p.name === 'viewer_send')
      .map((p) => p.callId),
  );
  assert.deepEqual(
    ofType(log, 'tool.result')
      .filter((r) => underResult.has(r.callId))
      .map((r) => r.isError),
    [false, true],
  );

  await daemon.client.levels.set('inbox', 'skip');
  try {
    const full = await daemon.client.views.call(
      hosted.instance,
      'send',
      { to: 'Sam', text: 'Hi' },
      { label: 'Send' },
    );
    assert.deepEqual(full.content, [{ kind: 'text', text: 'Sent "Hi" to Sam.' }]);
    assert.deepEqual(
      (await daemon.client.asks.list()).filter((a) => a.kind === 'tool'),
      [],
      'Full access asks nothing',
    );
  } finally {
    await daemon.client.levels.set('inbox', null);
  }
});

test('a view instance is refused for a result that does not render it', async () => {
  const { session, result } = await searched();
  const bad: [Record<string, unknown>, number, string][] = [
    [{ view: 'hits', session, call: result.callId }, 400, 'app and view name the view'],
    [
      { app: 'viewer', view: 'hits', call: result.callId },
      400,
      'session and call name the tool result the view renders',
    ],
    [
      { app: 'viewer', view: 'nope', session, call: result.callId },
      404,
      'viewer declares no view nope',
    ],
    [
      {
        app: 'viewer',
        view: 'hits',
        session: '00000000-0000-7000-8000-000000000000',
        call: result.callId,
      },
      404,
      'no such session',
    ],
    [
      { app: 'viewer', view: 'hits', session, call: 'not-a-call' },
      403,
      'the session holds no result that renders this view',
    ],
    [
      { app: 'viewer', view: 'list', session, call: result.callId },
      403,
      'the session holds no result that renders this view',
    ],
  ];
  for (const [body, status, message] of bad) {
    const answer = await daemon.raw('POST', '/views/instances', body);
    assert.equal(answer.status, status, message);
    assert.equal((answer.body as { message: string }).message, message);
  }
});

test("a view instance ends with its app's disable", async () => {
  const { session, result } = await searched();
  const hosted = await daemon.client.views.instance({
    app: 'viewer',
    view: 'hits',
    session,
    call: result.callId,
  });
  await daemon.client.apps.disable('viewer');
  try {
    const ended = await refusal(
      daemon.client.views.call(hosted.instance, 'search', { query: 'x' }, null),
    );
    assert.deepEqual([ended.status, ended.message], [404, 'this window hosts no such view']);
  } finally {
    await daemon.client.apps.enable('viewer');
  }
});

test("an app's own tool renders through the view it names in its own conversation", async () => {
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'gallery',
        name: 'Gallery',
        version: '1.0.0',
        description: 'An app whose own tool has a view.',
        environment: { kind: 'process' },
        agent: { name: 'Gallery', model: { kind: 'chat', tools: true }, tools: ['show'] },
        tools: [
          {
            name: 'show',
            title: 'Show',
            description: 'Shows the pictures.',
            input: { type: 'object', properties: {} },
            mutating: false,
            outbound: false,
            view: 'grid',
          },
        ],
        capabilities: {
          views: [{ id: 'grid', title: 'Grid', entry: 'views/grid.js', sizes: ['inline'] }],
        },
        contributes: { main: { kind: 'chat', title: 'Gallery' } },
      },
      {
        'views/grid.js': 'export {};\n',
        'backend.js': `module.exports = { tools: { show() { return { content: [], structured: { pictures: 3 }, view: 'grid' }; } } };\n`,
      },
    ),
  );
  const session = await daemon.client.sessions.create({ app: 'gallery' });
  model.queue({ toolCalls: [{ name: 'show', arguments: {} }] }, { text: 'Shown.' });
  const entries = await turn(session.id, 'Show the pictures.', 1);
  const result = ofType(entries, 'tool.result')[0]!;
  assert.deepEqual(result.structured, { pictures: 3 });
  assert.deepEqual(result.view, { app: 'gallery', id: 'grid' });
});

// ---- Readers ------------------------------------------------------------------------

test('an app reads the formats it claims for every app once the person promotes it', async () => {
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'notes-reader',
        name: 'Notes reader',
        version: '1.0.0',
        description: 'Reads note files for the read tool.',
        environment: { kind: 'process' },
        uses: ['readers'],
        contributes: {
          formats: [
            { id: 'note', extensions: ['.note', '.pdf'] },
            { id: 'bad', extensions: ['.bad'] },
            { id: 'idle', extensions: ['.idle'] },
          ],
        },
      },
      {
        'backend.js': `'use strict';
module.exports = {
  activate(ctx) {
    ctx.readers.register('note', (bytes, name) => 'NOTE ' + name + ': ' + Buffer.from(bytes).toString('utf8').toUpperCase());
    ctx.readers.register('bad', () => { throw new Error('cannot read this'); });
  },
};
`,
      },
    ),
  );
  await chatApp(daemon, 'reading', { tools: ['read'], roots: ['workspace'] });
  const workspace = join(daemon.dataRoot, 'workspace', 'reading');
  await writeFile(join(workspace, 'week.note'), 'buy milk\n');
  await writeFile(join(workspace, 'broken.bad'), 'anything\n');
  await writeFile(join(workspace, 'quiet.idle'), 'still here\n');

  const claims = (await daemon.client.readers.list()).filter((c) => c.app === 'notes-reader');
  assert.deepEqual(claims, [
    { app: 'notes-reader', format: 'note', extension: '.note', promoted: false, live: false },
    { app: 'notes-reader', format: 'bad', extension: '.bad', promoted: false, live: false },
    { app: 'notes-reader', format: 'idle', extension: '.idle', promoted: false, live: false },
  ]);

  const session = await daemon.client.sessions.create({ app: 'reading' });
  let turns = 0;
  const read = async (path: string) => {
    model.queue(
      { toolCalls: [{ name: 'read', arguments: { root: 'workspace', path } }] },
      { text: 'Read.' },
    );
    turns += 1;
    const entries = await turn(session.id, `Read ${path}.`, turns);
    return ofType(entries, 'tool.result').at(-1)!;
  };
  assert.equal(textOf((await read('week.note')).content), '1|buy milk', 'no reader serves it yet');
  assert.equal((await daemon.client.apps.environment('notes-reader')).host, undefined);

  const mark = await authorityMark();
  const promoted = await daemon.collectEvents(async () => {
    await daemon.client.readers.promote('notes-reader', '.NOTE');
  });
  assert.ok(promoted.some((e) => e.type === 'reader.changed'));
  assert.ok(promoted.some((e) => e.type === 'grant.changed'));
  const acts = await actsSince(mark);
  assert.equal(acts.length, 1);
  assert.equal(acts[0]!.type, 'grant.added');
  const { createdAt: _at, ...grant } = (acts[0] as { grant: { createdAt: string } }).grant;
  assert.deepEqual(grant, {
    principal: { kind: 'app', id: 'notes-reader' },
    right: 'reader',
    subject: '.note',
    label: 'Notes reader reads .note files for every app',
  });

  let converted: Extract<Entry, { type: 'tool.result' }> | undefined;
  const registered = await daemon.collectEvents(async () => {
    converted = await read('week.note');
  });
  assert.ok(converted);
  assert.equal(converted.isError, false);
  assert.equal(textOf(converted.content), '1|NOTE week.note: BUY MILK');
  assert.ok(
    registered.some((e) => e.type === 'reader.changed'),
    'the backend registering its reader tells the windows',
  );
  const live = (await daemon.client.readers.list()).filter((c) => c.app === 'notes-reader');
  assert.deepEqual(
    live.map((c) => [c.extension, c.promoted, c.live]),
    [
      ['.note', true, true],
      ['.bad', false, true],
      ['.idle', false, false],
    ],
  );

  await daemon.client.readers.promote('notes-reader', '.bad');
  await daemon.client.readers.promote('notes-reader', '.idle');
  const failed = await read('broken.bad');
  assert.equal(failed.isError, true);
  assert.equal(
    textOf(failed.content),
    'the reader for .bad (Notes reader) failed: cannot read this',
  );
  const idle = await read('quiet.idle');
  assert.equal(idle.isError, true);
  assert.equal(textOf(idle.content), 'the reader for .idle (Notes reader) is not available');

  const demoted = await daemon.collectEvents(async () => {
    await daemon.client.readers.demote('notes-reader', '.note');
  });
  assert.ok(demoted.some((e) => e.type === 'reader.changed'));
  assert.equal(
    (await daemon.client.readers.list()).find((c) => c.extension === '.note')?.promoted,
    false,
  );
  assert.equal(
    textOf((await read('week.note')).content),
    '1|buy milk',
    'demoted, it serves no one',
  );

  const refusals: [Record<string, unknown>, string][] = [
    [{ app: 'notes-reader', extension: '.pdf' }, 'notes-reader claims no reader for .pdf'],
    [{ app: 'notes-reader', extension: '.txt' }, 'notes-reader claims no reader for .txt'],
    [{ app: 'notes-reader', extension: 'note' }, 'extension is required, with its dot'],
    [{ extension: '.note' }, 'app is required'],
  ];
  for (const [body, message] of refusals) {
    const answer = await daemon.raw('POST', '/readers/promote', body);
    assert.deepEqual([answer.status, answer.body], [400, { error: 'invalid', message }], message);
  }

  await daemon.client.apps.disable('notes-reader');
  assert.deepEqual(
    (await daemon.client.readers.list()).filter((c) => c.app === 'notes-reader'),
    [],
    "a disabled app's claims are not listed",
  );
  await daemon.client.apps.enable('notes-reader');
});

// ---- The host's lifetime ---------------------------------------------------------------

test('a live realm keeps its host up past the idle minute, and a host with none stops', async () => {
  const held = 'pages';
  const token = await daemon.client.tokens.realm(held, 'guest-held');
  await daemon.raw('POST', `/apps/${held}/invoke`, { method: 'nothing' }, token);
  const heldHost = (await daemon.client.apps.environment(held)).host;
  assert.ok(heldHost);
  await daemon.client.capabilities.call('inbox', 'viewer_search', { query: 'idle' });
  const looseHost = (await daemon.client.apps.environment('viewer')).host;
  assert.ok(looseHost, 'the viewer runs');

  await until(
    async () => (await daemon.client.apps.environment('viewer')).host === undefined,
    'the idle host with no realm to stop',
    90_000,
  );
  const still = (await daemon.client.apps.environment(held)).host;
  assert.deepEqual(still, heldHost, 'the host a realm holds stays up');
  assert.equal((await daemon.raw('GET', `/apps/${held}`, undefined, token)).status, 200);
});
