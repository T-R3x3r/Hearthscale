/**
 * Everything an app's code reaches. An app's pictures and the design
 * system's build answer before any token and serve nothing outside them; a
 * view a window hosts reaches its own app's routes only, and its store is
 * the backend's. An app backend runs its declared tools in its own fenced
 * host, its `uses` decide the namespaces it reaches and a body's flags what
 * it may do, and a host with no call stops. Views are served, hosted and
 * called, and read the bytes of their assets and of their app's data
 * folder by address; an app's readers claim extensions for the read tool
 * through promotion.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { PAGE_SURFACE, chatApp, linkApp, writeApp } from '../../lib/fixtures.ts';
import { platformProgram } from '../../lib/repo.ts';
import { attach, authorityMark, authoritySince, openStream } from '../../lib/attach.ts';
import { BRIDGE, until } from '../../lib/extensions.ts';
import { contentOf, ofType, unfenced } from '../../lib/sessions.ts';
import { hostView } from '../../lib/workspace.ts';
import { ClientError } from '../../../packages/client/src/index.ts';
import type { Ask, Content, Entry } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;

// ---- Helpers ---------------------------------------------------------------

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

function textOf(content: Content[]): string {
  return content
    .filter((p) => p.kind === 'text')
    .map((p) => (p as { text: string }).text)
    .join('');
}

async function actsSince(mark: number) {
  return (await authoritySince(daemon, mark)).map(({ seq: _seq, at: _at, ...act }) => act);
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

/** Runs one turn of a session on queued replies and answers its entries. */
async function turn(session: string, text: string, turns: number): Promise<Entry[]> {
  await daemon.client.sessions.post(session, {
    type: 'user.message',
    parts: [{ kind: 'text', text }],
  });
  return daemon.waitFor(session, (es) => ofType(es, 'turn.finished').length === turns);
}

const OWN_ONLY = { error: 'scope', message: 'a view reaches its own app only' };

// ---- The apps every test reaches ---------------------------------------------

const PAGES_BACKEND = `'use strict';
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
  tools: {
    async recall(params) {
      return { value: (await ctx.store.get(params.key)) ?? null };
    },
    async probe(params) {
      let reach;
      try {
        const res = await fetch('http://127.0.0.1:' + params.port + '/hello');
        reach = 'status ' + res.status;
      } catch (e) {
        reach = (e.cause && e.cause.code) || e.message;
      }
      let node;
      try {
        node = {
          fs: require('node:fs'),
          os: require('node:os'),
          path: require('node:path'),
          cp: require('node:child_process'),
        };
      } catch (e) {
        return { builtins: e.message, process: typeof process, reach };
      }
      const { fs, os, path, cp } = node;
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

/** The tools of the pages app: one reads its store, one probes its
 *  fence. */
const PAGES_TOOLS = [
  {
    name: 'recall',
    title: 'Recall',
    description: 'Reads one value of the store.',
    input: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'] },
    mutating: false,
    outbound: false,
  },
  {
    name: 'probe',
    title: 'Probe',
    description: 'Tries what the fence allows.',
    input: {
      type: 'object',
      properties: { port: { type: 'number' }, outside: { type: 'string' } },
      required: ['port', 'outside'],
    },
    mutating: false,
    outbound: false,
  },
];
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
      description: 'An app with a view of its own and a backend.',
      icon: 'icon.svg',
      environment: { kind: 'process' },
      uses: ['store', 'sessions', 'roots'],
      surfaces: [PAGE_SURFACE],
      tools: PAGES_TOOLS,
      capabilities: { tools: ['recall', 'probe'] },
    },
    {
      'backend.js': PAGES_BACKEND,
      'views/page.js': 'export {};\n',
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
        description: 'A view with no backend.',
        environment: { kind: 'process' },
        uses: ['store'],
        surfaces: [PAGE_SURFACE],
      },
      { 'views/page.js': 'export {};\n' },
    ),
  );
});

after(async () => {
  await daemon?.stop();
});

// ---- The files served before any token -----------------------------------------

test("an app's pictures are served before any token, and nothing outside them", async () => {
  const icon = await bare('/apps/pages/ui/icon.svg');
  assert.equal(icon.status, 200);
  assert.equal(icon.headers.get('content-type'), 'image/svg+xml');
  assert.equal(icon.text, SVG);
  const modified = icon.headers.get('last-modified');
  assert.ok(modified, 'the file says when it last changed');
  const again = await bare('/apps/pages/ui/icon.svg', { 'if-modified-since': modified });
  assert.equal(again.status, 304);
  assert.equal(again.bytes.length, 0);
  const part = await bare('/apps/pages/ui/icon.svg', { range: 'bytes=0-3' });
  assert.equal(part.status, 206, 'a range of the file');
  assert.equal(part.text, SVG.slice(0, 4));

  const behind = await bare('/apps/pages');
  assert.equal(behind.status, 401, "the app's record is behind the token");

  const served: [string, string, string][] = [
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
    'views/page.js',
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
  for (const path of ['/apps/nobody-here/ui/icon.svg', '/apps/Pages/ui/icon.svg']) {
    assert.deepEqual((await bare(path)).body, { error: 'not-found', message: 'no such app' }, path);
  }
});

test('a file in a folder named ui under assets is served like any other asset', async () => {
  const file = await bare('/apps/pages/ui/assets/ui/button.svg');
  assert.equal(file.status, 200, 'the manifest admits every path under assets/');
  assert.equal(file.text, SVG.replace('rect', 'path'));
});

test("the design system's build is served to every view, and nothing else of the daemon", async () => {
  const uiDir = join(dirname(platformProgram()), 'ui');
  const sheet = await bare('/ui/ui.css');
  assert.equal(sheet.status, 200);
  assert.equal(sheet.headers.get('content-type'), 'text/css');
  assert.equal(sheet.headers.get('cache-control'), 'no-cache');
  assert.deepEqual(sheet.bytes, readFileSync(join(uiDir, 'ui.css')));
  assert.equal(
    (await bare('/ui/ui.css', { 'if-none-match': sheet.headers.get('etag')! })).status,
    304,
  );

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
    'realm/chat.js',
    `..%2F${basename(platformProgram())}`,
    `..%2F${basename(platformProgram()).replace('hearthp', 'hearthscale-jshost')}`,
    '..%2F..%2F..%2F..%2Fpackages%2Fui%2Fsrc%2Ftheme.css',
    'fonts%2F..%2F..%2Fui%2Fui.css',
  ]) {
    const file = await bare(`/ui/${name}`);
    assert.equal(file.status, 404, name);
    assert.deepEqual(file.body, { error: 'not-found', message: 'no such file' }, name);
  }
});

// ---- A view's reach ----------------------------------------------------------------

test("a view reaches its own app's routes, and every other route refuses it", async () => {
  const view = await hostView(daemon, 'pages');
  assert.equal((await daemon.raw('GET', view.path('/apps/pages/environment'))).status, 200);
  for (const [method, path, body] of [
    ['GET', '/apps/shy/environment'],
    ['GET', '/apps/shy/store/key'],
    ['PUT', '/apps/shy/store/key', { value: 1 }],
    ['POST', '/sessions', { app: 'shy' }],
  ] as [string, string, unknown?][]) {
    const answer = await daemon.raw(method, view.path(path), body);
    assert.deepEqual([answer.status, answer.body], [403, OWN_ONLY], `${method} ${path}`);
  }

  await chatApp(daemon, 'chatter');
  await daemon.client.sessions.create({ app: 'chatter' });
  assert.deepEqual((await daemon.raw('GET', view.path('/sessions'))).body, []);
  assert.deepEqual(
    (await daemon.raw('GET', view.path('/sessions?app=chatter'))).body,
    [],
    'a view cannot widen the session list by a query',
  );

  const surfaceOnly: [string, string, unknown?][] = [
    ['GET', '/apps'],
    ['GET', '/apps/pages'],
    ['GET', '/apps/leftover'],
    ['POST', '/apps/pages/enable'],
    ['POST', '/apps/pages/disable'],
    ['POST', '/apps/pages/revoke'],
    ['PATCH', '/apps/pages/attach', { app: 'chatter', attached: false }],
    ['DELETE', '/apps/pages'],
    ['DELETE', '/apps/leftover/pages'],
    ['POST', '/apps/dev', { path: pagesDir }],
    ['GET', '/readers'],
    ['POST', '/readers/promote', { app: 'pages', extension: '.txt' }],
    ['GET', '/authority'],
    ['GET', '/asks'],
    ['GET', '/grants'],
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
    ['GET', '/events'],
    ['POST', '/assets'],
    ['POST', '/shutdown'],
  ];
  for (const [method, path, body] of surfaceOnly) {
    const answer = await daemon.raw(method, view.path(path), body);
    assert.deepEqual(
      [answer.status, answer.body],
      [404, { error: 'not-found', message: `a view reaches no ${method} ${path}` }],
      `${method} ${path}`,
    );
  }
  assert.equal((await daemon.client.apps.get('pages')).state, 'enabled');

  const surfaceWords = { error: 'scope', message: 'this route is not open to the surface scope' };
  for (const [method, path, body] of [
    ['GET', '/apps/pages/store/key'],
    ['PUT', '/apps/pages/store/key', { value: 1 }],
  ] as [string, string, unknown?][]) {
    const answer = await daemon.raw(method, path, body);
    assert.deepEqual([answer.status, answer.body], [403, surfaceWords], `${method} ${path}`);
  }
});

// ---- A view's store ----------------------------------------------------------------

test("a view's store is the backend's store, kept in the app's data folder", async () => {
  const view = await hostView(daemon, 'pages');
  const store = (key: string) => view.path(`/apps/pages/store/${key}`);
  assert.deepEqual((await daemon.raw('GET', store('never.set'))).body, { value: null });
  const put = await daemon.raw('PUT', store('theme:choice'), { value: { dark: true, size: 3 } });
  assert.deepEqual([put.status, put.body], [200, { stored: true }]);
  assert.deepEqual((await daemon.raw('GET', store('theme:choice'))).body, {
    value: { dark: true, size: 3 },
  });
  const recalled = await daemon.client.capabilities.call('pages', 'pages_recall', {
    key: 'theme:choice',
  });
  assert.deepEqual(
    recalled.structured,
    { value: { dark: true, size: 3 } },
    'the backend reads what the view stored',
  );
  const onDisk = JSON.parse(
    await readFile(join(daemon.dataRoot, 'app-data', 'pages', 'store.json'), 'utf8'),
  ) as Record<string, unknown>;
  assert.deepEqual(onDisk['theme:choice'], { dark: true, size: 3 });

  const cleared = await daemon.raw('PUT', store('theme:choice'), {});
  assert.equal(cleared.status, 200);
  assert.deepEqual((await daemon.raw('GET', store('theme:choice'))).body, { value: null });

  const invalid = { error: 'invalid', message: 'the key is one to 128 plain characters' };
  for (const key of ['two%20words', 'x'.repeat(129), 'caf%C3%A9']) {
    const got = await daemon.raw('GET', store(key));
    assert.deepEqual([got.status, got.body], [400, invalid], key);
    const set = await daemon.raw('PUT', store(key), { value: 1 });
    assert.deepEqual([set.status, set.body], [400, invalid], key);
  }
  assert.equal((await daemon.raw('GET', store('x'.repeat(128)))).status, 200);
});

test('a view of an app with no backend keeps values in the store too', async () => {
  const view = await hostView(daemon, 'shy');
  const put = await daemon.raw('PUT', view.path('/apps/shy/store/scroll'), { value: 120 });
  assert.deepEqual([put.status, put.body], [200, { stored: true }]);
  assert.deepEqual((await daemon.raw('GET', view.path('/apps/shy/store/scroll'))).body, {
    value: 120,
  });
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
    { content: toolMessage && unfenced(contentOf(toolMessage)), id: toolMessage?.tool_call_id },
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
  const probed = await daemon.client.capabilities.call('pages', 'pages_probe', {
    port: daemon.port,
    outside: join(daemon.scratch, 'outside', 'secret.txt'),
  });
  const env = await daemon.client.apps.environment('pages');
  const report = probed.structured as Record<string, unknown>;
  if ('builtins' in report) {
    // A backend in an isolate loads no Node built-in and has no process:
    // it reaches files, programs and the network only through its ctx.
    assert.equal(
      report.builtins,
      'backend.js requires "node:fs", which a backend cannot load: hearthscale pack bundles what it imports',
    );
    assert.equal(report.process, 'undefined', "the daemon's own variables stay with the daemon");
    assert.notEqual(report.reach, 'status 200', 'a fenced backend cannot reach the daemon');
    return;
  }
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

test('every namespace is on ctx, one the manifest does not open refuses each call in words that name the entry, and a tool body is held to its declared flags', async () => {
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
      for (const name of ['secrets', 'notify', 'exec', 'capabilities', 'surface', 'readers', 'net', 'projects', 'sessions', 'fs', 'roots', 'db', 'events', 'models', 'jobs', 'capture', 'alarms', 'triggers', 'skills', 'accounts']) {
        namespaces[name] = typeof ctx[name];
      }
      const hook = (fn) => {
        try {
          fn();
          return { ok: null };
        } catch (e) {
          return { error: e.message };
        }
      };
      const refused = {
        secrets: await attempt(() => ctx.secrets.get('key')),
        notify: await attempt(() => ctx.notify({ title: 'Hi', body: 'There' })),
        db: await attempt(() => ctx.db.query('SELECT 1')),
        emit: await attempt(() => ctx.events.emit({ name: 'moved', data: null })),
        publish: await attempt(() => ctx.events.publish('moved', null)),
        models: await attempt(() => ctx.models.list()),
        complete: await attempt(async () => {
          for await (const _ of ctx.models.complete({ messages: [] })) break;
        }),
        jobs: await attempt(() => ctx.jobs.get('job')),
        jobsOn: hook(() => ctx.jobs.on('progress', () => {})),
        capture: await attempt(() => ctx.capture.devices('microphone')),
        captureOn: hook(() => ctx.capture.on('chunk', () => {})),
        alarms: await attempt(() => ctx.alarms.list()),
        triggers: hook(() => ctx.triggers.on('wake', () => {})),
        watch: await attempt(() => ctx.triggers.watch('wake', { root: 'data' })),
        hotkeys: await attempt(() => ctx.triggers.hotkeys.list()),
        accounts: await attempt(() => ctx.accounts.list()),
        fetch: await attempt(() => ctx.net.fetch({ url: 'https://example.com/' })),
        listen: await attempt(() => ctx.net.listen(4100, () => {})),
        readers: hook(() => ctx.readers.register('notes', () => '')),
      };
      return {
        namespaces,
        refused,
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
      secrets: 'object',
      notify: 'function',
      exec: 'object',
      capabilities: 'object',
      surface: 'object',
      readers: 'object',
      net: 'object',
      projects: 'object',
      sessions: 'object',
      fs: 'object',
      roots: 'object',
      db: 'object',
      events: 'object',
      models: 'object',
      jobs: 'object',
      capture: 'object',
      alarms: 'object',
      triggers: 'object',
      skills: 'object',
      accounts: 'object',
    },
    refused: {
      secrets: { error: 'capability.denied: the manifest does not use "secrets"' },
      notify: { error: 'capability.denied: the manifest does not use "notifications"' },
      db: { error: 'capability.denied: the manifest does not use "db"' },
      emit: { error: 'capability.denied: the manifest does not use "events"' },
      publish: {
        error: 'capability.denied: the manifest offers no event in "capabilities.events"',
      },
      models: { error: 'capability.denied: the manifest does not use "models"' },
      complete: { error: 'capability.denied: the manifest does not use "models"' },
      jobs: { error: 'capability.denied: the manifest does not use "jobs"' },
      jobsOn: { error: 'capability.denied: the manifest does not use "jobs"' },
      capture: { error: 'capability.denied: the manifest does not use "capture.microphone"' },
      captureOn: { error: 'capability.denied: the manifest does not use a "capture.*" entry' },
      alarms: { error: 'capability.denied: the manifest declares no time trigger' },
      triggers: { error: 'capability.denied: the manifest declares no trigger' },
      watch: { error: 'capability.denied: the manifest declares no folder trigger' },
      hotkeys: { error: 'capability.denied: the manifest declares no hotkey trigger' },
      accounts: { error: 'capability.denied: the manifest uses no accounts' },
      fetch: {
        error:
          'capability.denied: the manifest declares no host in "environment.network", no port in "environment.listen" and no "accounts", and does not use "net.ask"',
      },
      listen: {
        error: 'capability.denied: the manifest declares no port in "environment.listen"',
      },
      readers: { error: 'capability.denied: the manifest does not use "readers"' },
    },
    create: { error: 'capability.denied: this tool is not declared mutating' },
    write: { ok: null },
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
    description: 'Not offered to other apps.',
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
        capabilities: { tools: ['search', 'send'] },
        surfaces: [
          {
            id: 'hits',
            kind: 'view',
            title: 'Hits',
            entry: 'views/hits.js',
            placements: ['inline', 'modal'],
          },
          {
            id: 'list',
            kind: 'view',
            title: 'List',
            entry: 'views/list.js',
            placements: ['modal'],
          },
        ],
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

test("a view's resource is its entry in a document, and its policy reaches no host its app does not declare", async () => {
  await linkViewer();
  const res = await fetch(`${daemon.url}/views/viewer/hits`, {
    headers: { authorization: `Bearer ${daemon.token}` },
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'text/html;profile=mcp-app');
  const html = await res.text();
  assert.equal(html, await daemon.client.views.resource('viewer', 'hits'));
  const origin = daemon.url;
  assert.ok(
    !html.includes('Content-Security-Policy'),
    'the host frames the document under a policy header, not one the document carries',
  );
  assert.deepEqual(
    (await daemon.raw('GET', '/views/policy/viewer/hits')).body,
    { connectDomains: [], resourceDomains: [], frameDomains: [], permissions: [] },
    'an app that declares no host reaches none',
  );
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
    [404, 'not-found', 'Viewer declares no view nope'],
  );
  const gone = await writeApp(
    daemon,
    {
      id: 'viewer-gone',
      name: 'Viewer gone',
      version: '1.0.0',
      description: 'A view whose entry is not in the folder.',
      environment: { kind: 'process' },
      surfaces: [
        { id: 'gone', kind: 'view', title: 'Gone', entry: 'views/gone.js', placements: ['modal'] },
      ],
    },
    {},
  );
  const noFile = await refusal(daemon.client.apps.dev(gone));
  assert.deepEqual(
    [noFile.status, noFile.code, noFile.message],
    [403, 'refused', 'surface "gone" names views/gone.js, which is not in the package'],
    'a view whose entry is missing is refused at the link',
  );
  const noApp = await refusal(daemon.client.views.resource('nobody-here', 'hits'));
  assert.equal(noApp.status, 404);
});

test("a window hosts a view for one tool result, and the view calls only its own app's tools", async () => {
  const { session, result } = await searched();
  assert.deepEqual(result.view, { app: 'viewer', id: 'hits' });
  assert.equal(result.isError, false);
  const assetPart = result.content.find((p) => p.kind === 'asset') as
    { kind: 'asset'; asset: string } | undefined;
  assert.ok(assetPart, 'the asset the search answered is in the result');

  const mark = await authorityMark(daemon);
  const hosted = await daemon.client.views.instance({
    app: 'viewer',
    view: 'hits',
    session,
    call: result.callId,
  });
  assert.match(hosted.instance, /^[0-9a-f]{32}$/);
  assert.deepEqual(hosted.sizes, ['inline', 'fullscreen']);
  assert.equal(hosted.title, 'Hits');
  assert.deepEqual(await actsSince(mark), [
    {
      by: { kind: 'surface', id: daemon.surfaceId },
      type: 'token.minted',
      kind: 'view',
      app: 'viewer',
    },
  ]);

  const assetUri = `hearthscale-asset://${assetPart.asset}`;
  const asset = await daemon.client.views.read(hosted.instance, assetUri);
  assert.deepEqual(asset, {
    contents: [
      {
        uri: assetUri,
        mimeType: 'text/plain',
        blob: Buffer.from('hit list for thanks').toString('base64'),
      },
    ],
  });
  const other = await daemon.client.sessions.create({ app: 'inbox' });
  const elsewhere = await daemon.client.assets.upload(
    other.id,
    'other.txt',
    'text/plain',
    new TextEncoder().encode('in another conversation'),
  );
  const unreferenced = await refusal(
    daemon.client.views.read(hosted.instance, `hearthscale-asset://${elsewhere.id}`),
  );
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
  const kept = await daemon.client.views.call(hosted.instance, 'secret', {}, null);
  assert.deepEqual(
    [kept.isError, kept.content],
    [false, [{ kind: 'text', text: 'hidden' }]],
    "a declared tool with no visibility is the views' to call, offered or not",
  );
  const foreign = await refusal(daemon.client.views.call(hosted.instance, 'look', {}, null));
  assert.deepEqual([foreign.status, foreign.message], [404, 'viewer offers no tool look']);
  const nameless = await daemon.raw('POST', '/views/calls', { instance: hosted.instance });
  assert.deepEqual(
    [nameless.status, nameless.body],
    [400, { error: 'invalid', message: 'name is required' }],
  );
  const unknown = await refusal(daemon.client.views.call('0'.repeat(32), 'search', {}, null));
  assert.deepEqual([unknown.status, unknown.message], [404, 'this window hosts no such view']);

  const second = await attach(daemon.url, daemon.dataRoot, false);
  try {
    const theirs = await refusal(
      second.client.views.call(hosted.instance, 'search', { query: 'x' }, null),
    );
    assert.deepEqual(
      [theirs.status, theirs.message],
      [404, 'this window hosts no such view'],
      'an instance answers only the window that minted it',
    );
    const theirAsset = await refusal(second.client.views.read(hosted.instance, assetUri));
    assert.equal(theirAsset.status, 404);
  } finally {
    await second.client.detach(second.id);
  }
  assert.deepEqual(
    (await viewCalls()).map((c) => c.name),
    ['viewer_search', 'viewer_secret'],
    'the calls that ran are logged, and the refused ones are not',
  );
});

test('a view reads the bytes of its conversation’s assets at the address its host names, whole or by one range and before any token, while it is hosted, and no other conversation’s', async () => {
  const { session, result } = await searched();
  const assetPart = result.content.find((p) => p.kind === 'asset') as
    { kind: 'asset'; asset: string } | undefined;
  assert.ok(assetPart, 'the asset the search answered is in the result');
  const hosted = await daemon.client.views.instance({
    app: 'viewer',
    view: 'hits',
    session,
    call: result.callId,
  });
  assert.equal(hosted.assetBytes, `${daemon.url}/apps/viewer/views/${hosted.instance}/assets/`);
  const said = 'hit list for thanks';
  const whole = await fetch(`${hosted.assetBytes}${assetPart.asset}`);
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('content-type'), 'text/plain');
  assert.equal(whole.headers.get('accept-ranges'), 'bytes');
  assert.equal(await whole.text(), said);
  const part = await fetch(`${hosted.assetBytes}${assetPart.asset}`, {
    headers: { range: 'bytes=4-7' },
  });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), `bytes 4-7/${said.length}`);
  assert.equal(await part.text(), said.slice(4, 8));

  const other = await daemon.client.sessions.create({ app: 'inbox' });
  const elsewhere = await daemon.client.assets.upload(
    other.id,
    'other.txt',
    'text/plain',
    new TextEncoder().encode('in another conversation'),
  );
  const theirs = await fetch(`${hosted.assetBytes}${elsewhere.id}`);
  assert.equal(theirs.status, 404);
  assert.deepEqual(await theirs.json(), {
    error: 'not-found',
    message: 'the session references no such asset',
  });
  const otherApp = await fetch(
    `${daemon.url}/apps/inbox/views/${hosted.instance}/assets/${assetPart.asset}`,
  );
  assert.equal(otherApp.status, 404, 'the instance answers only under its own app');
  assert.deepEqual(await otherApp.json(), { error: 'not-found', message: 'no such view' });

  await daemon.client.views.release(hosted.instance);
  const released = await fetch(`${hosted.assetBytes}${assetPart.asset}`);
  assert.equal(released.status, 404, 'the address answers only while the view is hosted');
  await released.body?.cancel();
});

test('a view reads the files of its app’s data folder at the address its host names, whole or by one range and before any token, and nothing outside the folder; the backend imports one as an asset with no roots', async () => {
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'keeper',
        name: 'Keeper',
        version: '1.0.0',
        description: 'Keeps recordings in its data folder.',
        environment: { kind: 'process' },
        surfaces: [PAGE_SURFACE],
        tools: [
          {
            name: 'keep',
            title: 'Keep',
            description: 'Imports a file of the data folder as an asset.',
            input: { type: 'object', properties: { path: { type: 'string' } } },
            mutating: false,
            outbound: false,
          },
        ],
        capabilities: { tools: ['keep'] },
      },
      {
        'views/page.js': 'export {};\n',
        'backend.js': `'use strict';
let ctx;
module.exports = {
  activate(context) {
    ctx = context;
  },
  tools: {
    async keep(input) {
      return { asset: await ctx.assets.import({ root: 'data', path: input.path }, 'audio/wav') };
    },
  },
};
`,
      },
    ),
  );
  const folder = join(daemon.dataRoot, 'app-data', 'keeper');
  const recording = Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 7) % 256));
  await mkdir(join(folder, 'recordings'), { recursive: true });
  await writeFile(join(folder, 'recordings', 'meeting one.wav'), recording);
  const outside = join(daemon.scratch, 'beside-keeper');
  await mkdir(outside, { recursive: true });
  await writeFile(join(outside, 'secret.wav'), 'not the app’s');
  await symlink(outside, join(folder, 'elsewhere'), 'junction');

  const hosted = await daemon.client.views.instance({ app: 'keeper', view: 'page', input: {} });
  assert.equal(hosted.dataBytes, `${daemon.url}/apps/keeper/views/${hosted.instance}/data/`);
  const at = (path: string, headers: Record<string, string> = {}) =>
    fetch(`${hosted.dataBytes}${path}`, { headers });

  const whole = await at('recordings/meeting%20one.wav');
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('content-type'), 'audio/wav');
  assert.equal(whole.headers.get('accept-ranges'), 'bytes');
  assert.ok(Buffer.from(await whole.arrayBuffer()).equals(recording), 'the file comes whole');
  const part = await at('recordings/meeting%20one.wav', { range: 'bytes=100-199' });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), `bytes 100-199/${recording.length}`);
  assert.ok(Buffer.from(await part.arrayBuffer()).equals(recording.subarray(100, 200)));

  for (const path of [
    'recordings/missing.wav',
    'recordings',
    'elsewhere/secret.wav',
    'recordings/..%2F..%2Fpages%2Fbackend.js',
  ]) {
    const refused = await at(path);
    assert.equal(refused.status, 404, path);
    assert.deepEqual(
      await refused.json(),
      {
        error: 'not-found',
        message: `keeper keeps no file ${decodeURIComponent(path)} in its data folder`,
      },
      path,
    );
  }
  const otherApp = await fetch(
    `${daemon.url}/apps/pages/views/${hosted.instance}/data/recordings/meeting%20one.wav`,
  );
  assert.equal(otherApp.status, 404, 'the instance answers only under its own app');
  await otherApp.body?.cancel();

  const imported = await daemon.client.capabilities.call('keeper', 'keeper_keep', {
    path: 'recordings/meeting one.wav',
  });
  assert.deepEqual(imported.structured, {
    asset: createHash('sha256').update(recording).digest('hex'),
  });

  await daemon.client.views.release(hosted.instance);
  const released = await at('recordings/meeting%20one.wav');
  assert.equal(released.status, 404, 'the address answers only while the view is hosted');
  await released.body?.cancel();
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
  const card = await until<Ask>('the card over the click', async () =>
    (await daemon.client.asks.list()).find((a) => a.kind === 'tool' && !a.session),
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
      ['always', 'Always allow Inbox to send a reply', 'capability', 'app:viewer/send', 'always'],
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
  const second = await until<Ask>('the second card', async () =>
    (await daemon.client.asks.list()).find((a) => a.kind === 'tool' && !a.session),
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
      'Viewer declares no view nope',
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
    await daemon.client.apps.enable(await daemon.client.apps.get('viewer'));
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
        surfaces: [
          {
            id: 'grid',
            kind: 'view',
            title: 'Grid',
            entry: 'views/grid.js',
            placements: ['inline'],
          },
        ],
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
        formats: [
          { id: 'note', extensions: ['.note', '.pdf'] },
          { id: 'bad', extensions: ['.bad'] },
          { id: 'idle', extensions: ['.idle'] },
        ],
      },
      {
        'backend.js': `'use strict';
module.exports = {
  activate(ctx) {
    ctx.readers.register('note', (bytes, name) => 'NOTE ' + name + ': ' + new TextDecoder().decode(bytes).toUpperCase());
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

  const mark = await authorityMark(daemon);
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
  await daemon.client.apps.enable(await daemon.client.apps.get('notes-reader'));
});

// ---- The host's lifetime ---------------------------------------------------------------

test('a host with no call stops after the idle minute', async () => {
  await daemon.client.capabilities.call('inbox', 'viewer_search', { query: 'idle' });
  assert.ok((await daemon.client.apps.environment('viewer')).host, 'the viewer runs');
  await until(
    'the idle host to stop',
    async () => (await daemon.client.apps.environment('viewer')).host === undefined,
    90_000,
  );
});

test('a change of an app’s code ends the views windows host of it, and only the window that hosts one hears it end; a prompt edit ends none', async () => {
  const dir = await writeApp(
    daemon,
    {
      id: 'ender',
      name: 'Ender',
      version: '1.0.0',
      description: 'An app whose views end when its code changes.',
      environment: { kind: 'process' },
      uses: ['store'],
      surfaces: [PAGE_SURFACE],
      agent: { name: 'Ender', model: { kind: 'chat' }, prompt: ['prompt/system.md'] },
    },
    { 'views/page.js': 'export {};\n', 'prompt/system.md': 'The first prompt.' },
  );
  await linkApp(daemon, dir);
  const host = await attach(daemon.url, daemon.dataRoot, false);
  const bystander = await attach(daemon.url, daemon.dataRoot, false);
  const hostSeq = (await host.client.hello()).seq;
  const hosting = await openStream(daemon.url, host.token, hostSeq);
  const watching = await openStream(
    daemon.url,
    bystander.token,
    (await bystander.client.hello()).seq,
  );
  try {
    const view = await hostView(daemon, 'ender', host);
    const read = () => daemon.raw('GET', view.path('/apps/ender/store/key'), undefined, host.token);
    assert.equal((await read()).status, 200, 'the view answers before the change');
    const revision = (await daemon.client.apps.get('ender')).revision;

    await writeFile(join(dir, 'prompt', 'system.md'), 'The second prompt.');
    await until('the prompt edit to move the revision', async () =>
      (await daemon.client.apps.get('ender')).revision !== revision ? true : null,
    );
    assert.equal((await read()).status, 200, 'a prompt edit leaves the view');

    await writeFile(join(dir, 'views', 'page.js'), 'export const changed = true;\n');
    const ended = await hosting.waitFor(
      (e) => e.type === 'view.ended' && e.instance === view.instance,
      'the view’s end',
    );
    assert.deepEqual(ended, { type: 'view.ended', to: host.id, instance: view.instance });
    const answer = await read();
    assert.deepEqual(
      [answer.status, answer.body],
      [404, { error: 'not-found', message: 'this window hosts no such view' }],
    );
    await new Promise((r) => setTimeout(r, 500));
    assert.ok(
      !hosting.events.some((e) => e.type === 'view.ended' && e.instance !== view.instance),
      'only the ended view is named',
    );
    assert.ok(
      !watching.events.some((e) => e.type === 'view.ended'),
      'a window that hosts none of the views hears no end',
    );
  } finally {
    await hosting.close();
    await watching.close();
  }
});
