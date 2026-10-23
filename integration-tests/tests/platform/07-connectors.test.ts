/**
 * Connectors, end to end on one daemon: a stdio MCP server installed from
 * a folder and run under the sandbox with a secret in its environment, an
 * http server by configuration, and one behind OAuth signed in over the
 * loopback grant. Covers the refusals of a bad folder or configuration,
 * attach and detach per app and what each app's catalogue and model then
 * hold, a turn that calls a connector tool, the switches per app and per
 * tool, the review of tools a server adds later at each level, reconnects,
 * disconnect, remove, and the `connector.changed` events.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { answerAsk, chatApp, withPage } from '../../lib/fixtures.ts';
import {
  ECHO_SERVER,
  ECHO_TOOLS,
  HttpMcpServer,
  OAuthServer,
  connectorApp,
  writeConnectorFolder,
} from '../../lib/mcp.ts';
import {
  BRIDGE,
  dataFile,
  keychainValue,
  localLog,
  nextTurn,
  runSession,
  textOf,
  until,
} from '../../lib/extensions.ts';
import { openAsk } from '../../lib/consent.ts';
import { ofType, refused } from '../../lib/sessions.ts';
import { hostView, isRefusal, lastUser, systemOf } from '../../lib/workspace.ts';
import { authoritySince } from '../../lib/attach.ts';
import type {
  AuthorityEntry,
  ConnectorBinding,
  ConnectorInfo,
  Entry,
} from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;
const SECRET = `tok-${randomBytes(8).toString('hex')}`;
const ECHO_FIELDS = {
  id: 'echo',
  name: 'Echo server',
  description: 'An echo server for the tests.',
  version: '1.0.0',
  entry: 'server.mjs',
  env: ['ECHO_TOKEN'],
};
const ECHO_MANIFEST = connectorApp(ECHO_FIELDS);
const ECHO_DESCRIPTIONS: Record<string, string> = {
  echo: 'Answers the given text back unchanged.',
  secret: 'Tells what the ECHO_TOKEN variable holds.',
  note: 'Writes a note on the server.',
  fail: 'Always fails.',
  grow: 'Adds a tool of the given name to the server.',
  crash: 'Ends the server process.',
};
const ECHO_SIGNATURES = [
  'echo_echo(text: string)',
  'echo_secret()',
  'echo_note(words: string)',
  'echo_fail()',
  'echo_grow(name: string)',
  'echo_crash()',
];
/** The definition of the echo server's `echo` tool as the model reads it. */
const ECHO_DECLARATION = [
  '// Answers the given text back unchanged.',
  'echo_echo(input: {',
  '  // The text to echo',
  '  text: string;',
  '})',
].join('\n');

let web: HttpMcpServer;
let vault: HttpMcpServer;
let oauth: OAuthServer;

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

async function connector(id: string): Promise<ConnectorInfo | undefined> {
  return (await daemon.client.connectors.list()).find((c) => c.config.id === id);
}

async function waitState(id: string, state: string, ms = 90_000): Promise<ConnectorInfo> {
  const end = Date.now() + ms;
  let last: ConnectorInfo | undefined;
  while (Date.now() < end) {
    last = await connector(id);
    if (last?.state === state) return last;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`${id} is not ${state} after ${ms} ms: ${JSON.stringify(last)}`);
}

async function authority(type: string): Promise<AuthorityEntry[]> {
  return (await authoritySince(daemon, 0)).filter((e) => e.type === type);
}

interface GrantsFile {
  bindings: ConnectorBinding[];
  pins: Record<string, Record<string, Record<string, string>>>;
  off: Record<string, string[]>;
}

async function capabilityNames(app: string, source: string): Promise<string[]> {
  return (await daemon.client.capabilities.list(app))
    .filter((e) => e.source === source)
    .map((e) => e.name);
}

before(async () => {
  ({ daemon, model } = await startWithModel());
  for (const id of ['alpha', 'beta', 'gamma']) await chatApp(daemon, id, { tools: BRIDGE });
  await daemon.client.levels.set('alpha', 'skip');
  await daemon.client.levels.set('gamma', 'auto');
  web = await new HttpMcpServer([
    {
      name: 'lookup',
      description: 'Looks a word up on the web server.',
      inputSchema: { type: 'object', properties: { word: { type: 'string' } }, required: ['word'] },
      readOnly: true,
      run: (args) => `web says ${String(args.word)}`,
    },
    {
      name: 'post',
      description: 'Posts a message to the web server.',
      inputSchema: {
        type: 'object',
        properties: { message: { type: 'string' } },
        required: ['message'],
      },
      run: (args) => `posted ${String(args.message)}`,
    },
  ]).start();
  oauth = await new OAuthServer().start();
  vault = await new HttpMcpServer([
    {
      name: 'open',
      description: 'Opens the vault and answers what it holds.',
      inputSchema: { type: 'object', properties: {} },
      readOnly: true,
      run: () => 'the vault holds one coin',
    },
  ]).start();
  vault.requireToken = oauth.accessToken;
  vault.issuer = oauth.issuer;
});

after(async () => {
  await daemon?.stop();
  await web?.close();
  await vault?.close();
  await oauth?.close();
});

test('a folder or a configuration that makes no connector is refused, and nothing is installed', async () => {
  const folder = (body: unknown) => daemon.raw('POST', '/connectors/folder', body);
  isRefusal(await folder({}), 400, 'invalid', 'path is required');
  const nowhere = join(daemon.scratch, 'nowhere');
  isRefusal(await folder({ path: nowhere }), 400, 'invalid', `${nowhere} is not a folder`);
  const empty = join(daemon.scratch, 'empty-connector');
  await mkdir(empty, { recursive: true });
  isRefusal(await folder({ path: empty }), 400, 'invalid', /app\.json/);
  const badId = await writeConnectorFolder(
    join(daemon.scratch, 'bad-id'),
    connectorApp({ ...ECHO_FIELDS, id: 'Echo_1' }),
  );
  isRefusal(await folder({ path: badId }), 400, 'invalid', /^app\.json: "id" /);
  const python = await writeConnectorFolder(
    join(daemon.scratch, 'python'),
    connectorApp({ ...ECHO_FIELDS, entry: 'server.py' }),
  );
  isRefusal(
    await folder({ path: python }),
    400,
    'invalid',
    'app.json: "mcp" names server.py, which is not a JavaScript file in the package',
  );
  const command = await writeConnectorFolder(join(daemon.scratch, 'command'), {
    ...ECHO_MANIFEST,
    command: 'node server.mjs',
  });
  isRefusal(await folder({ path: command }), 400, 'invalid', /^app\.json: .*command/);
  const twice = await writeConnectorFolder(join(daemon.scratch, 'two-servers'), {
    ...ECHO_MANIFEST,
    mcp: [{ entry: 'server.mjs' }, { entry: 'other.mjs' }],
  });
  isRefusal(
    await folder({ path: twice }),
    400,
    'invalid',
    'app.json: a connector brings one MCP server, and "mcp" names 2',
  );
  const app = await writeConnectorFolder(join(daemon.scratch, 'more-than-mcp'), {
    ...ECHO_MANIFEST,
    examples: ['Echo this.'],
  });
  isRefusal(
    await folder({ path: app }),
    400,
    'invalid',
    'Echo server is not a connector: its app.json holds more than MCP servers',
  );
  const echo = await writeConnectorFolder(join(daemon.scratch, 'echo-undeclared'), ECHO_MANIFEST);
  isRefusal(
    await folder({ path: echo, secrets: { OTHER_TOKEN: 'x' } }),
    400,
    'invalid',
    'Echo server asks for no secret named OTHER_TOKEN; it asks for ECHO_TOKEN',
  );
  const { env: _none, ...plain } = ECHO_FIELDS;
  const noEnv = await writeConnectorFolder(join(daemon.scratch, 'no-env'), connectorApp(plain));
  isRefusal(
    await folder({ path: noEnv, secrets: { ECHO_TOKEN: 'x' } }),
    400,
    'invalid',
    'Echo server asks for no secret',
  );

  const configure = (config: unknown, secrets?: unknown) =>
    daemon.raw('POST', '/connectors', { config, ...(secrets !== undefined && { secrets }) });
  const http = { kind: 'http', url: 'http://127.0.0.1:9/mcp' };
  isRefusal(
    await daemon.raw('POST', '/connectors', {}),
    400,
    'invalid',
    'config.id is a lower-case id',
  );
  isRefusal(
    await configure({ id: 'Web_1', name: 'Web', transport: http }),
    400,
    'invalid',
    'config.id is a lower-case id',
  );
  isRefusal(
    await configure({ id: 'web', name: '  ', transport: http }),
    400,
    'invalid',
    'config.name is the name people see',
  );
  isRefusal(
    await configure({ id: 'web', name: 'Web', transport: { kind: 'stdio', entry: 'server.mjs' } }),
    400,
    'invalid',
    'a connector installed by configuration is an http server by url',
  );
  isRefusal(
    await configure({
      id: 'web',
      name: 'Web',
      transport: { kind: 'http', url: 'ftp://127.0.0.1/mcp' },
    }),
    400,
    'invalid',
    'the url is http or https',
  );
  isRefusal(
    await configure({
      id: 'web',
      name: 'Web',
      transport: { ...http, headers: { Authorization: 'Bearer stolen' } },
    }),
    400,
    'invalid',
    "the header Authorization is refused: an http connector's only credential is its OAuth token",
  );
  isRefusal(
    await configure({
      id: 'web',
      name: 'Web',
      transport: http,
      envSecrets: { KEY: 'connector:other/KEY' },
    }),
    400,
    'invalid',
    'secret reference connector:other/KEY must start with connector:web/',
  );
  isRefusal(
    await configure({ id: 'web', name: 'Web', transport: http }, { 'connector:other/KEY': 'v' }),
    400,
    'invalid',
    'secret connector:other/KEY must start with connector:web/',
  );

  assert.deepEqual(await daemon.client.connectors.list(), []);
  assert.equal(existsSync(join(daemon.dataRoot, 'connectors.json')), false);
  assert.equal(existsSync(join(daemon.dataRoot, 'connectors', 'echo')), false);
  assert.equal(keychainValue(daemon, 'connector:other/KEY'), null);
  assert.equal(keychainValue(daemon, 'connector:echo/ECHO_TOKEN'), null);

  for (const [method, path] of [
    ['DELETE', '/connectors/ghost'],
    ['POST', '/connectors/ghost/attach'],
    ['POST', '/connectors/ghost/detach'],
    ['PATCH', '/connectors/ghost/attach'],
    ['POST', '/connectors/ghost/tools/x'],
    ['POST', '/connectors/ghost/reconnect'],
    ['POST', '/connectors/ghost/review'],
    ['POST', '/connectors/ghost/disconnect'],
    ['POST', '/connectors/ghost/logout'],
    ['POST', '/connectors/ghost/login'],
  ] as const) {
    isRefusal(await daemon.raw(method, path, {}), 404, 'not-found', 'no connector ghost');
  }
  const anonymous = await fetch(`${daemon.url}/connectors`);
  assert.equal(anonymous.status, 401);
  assert.equal(((await anonymous.json()) as { error: string }).error, 'unauthorized');
});

test('a stdio connector installs from a folder: copied, its secret in the keychain only, its tools listed once it connects', async () => {
  const source = await writeConnectorFolder(join(daemon.scratch, 'echo-src'), ECHO_MANIFEST);
  let answer: { status: number; body: unknown } = { status: 0, body: null };
  const events = await daemon.collectEvents(async () => {
    answer = await daemon.raw('POST', '/connectors/folder', {
      path: source,
      secrets: { ECHO_TOKEN: SECRET },
    });
    await waitState('echo', 'connected');
  });
  assert.equal(answer.status, 201, JSON.stringify(answer.body));
  assert.deepEqual(answer.body, {
    config: {
      id: 'echo',
      name: 'Echo server',
      transport: { kind: 'stdio', entry: 'server.mjs' },
      enabled: true,
      envSecrets: { ECHO_TOKEN: 'connector:echo/ECHO_TOKEN' },
    },
    state: 'connecting',
    tools: [],
    bindings: [],
    version: '1.0.0',
  });
  const changed = events.filter((e) => e.type === 'connector.changed');
  assert.ok(changed.length >= 2, `connector.changed events: ${changed.length}`);
  assert.ok(changed.every((e) => e.type === 'connector.changed' && e.connector === 'echo'));

  const info = (await connector('echo'))!;
  assert.equal(info.state, 'connected');
  assert.equal(info.error, undefined);
  assert.deepEqual(
    info.tools,
    ECHO_TOOLS.map((name) => ({
      name,
      description: ECHO_DESCRIPTIONS[name],
      pinned: true,
      off: false,
      mutating: name === 'note',
    })),
  );
  assert.deepEqual(info.bindings, []);

  const folder = join(daemon.dataRoot, 'connectors', 'echo');
  assert.deepEqual(JSON.parse(await readFile(join(folder, 'app.json'), 'utf8')), ECHO_MANIFEST);
  assert.equal(await readFile(join(folder, 'server.mjs'), 'utf8'), ECHO_SERVER);
  const sdk = join(daemon.dataRoot, 'connectors', '.sdk');
  const version = await readFile(join(sdk, 'version'), 'utf8');
  const sdkManifest = JSON.parse(
    await readFile(
      join(sdk, 'node_modules', '@modelcontextprotocol', 'sdk', 'package.json'),
      'utf8',
    ),
  ) as { version: string };
  assert.equal(sdkManifest.version, version, 'the SDK copy carries the stamped version');
  assert.ok(
    existsSync(join(sdk, 'node_modules', 'zod', 'package.json')),
    'zod is copied beside it',
  );
  assert.ok(
    existsSync(join(folder, 'node_modules', '@modelcontextprotocol', 'sdk', 'package.json')),
    "the folder's node_modules leads to the SDK copy",
  );

  assert.deepEqual(await dataFile(daemon, 'connectors.json'), {
    echo: {
      name: 'Echo server',
      transport: { kind: 'stdio', entry: 'server.mjs' },
      enabled: true,
      envSecrets: { ECHO_TOKEN: 'connector:echo/ECHO_TOKEN' },
    },
  });
  assert.equal(keychainValue(daemon, 'connector:echo/ECHO_TOKEN'), SECRET);
  const listed = await daemon.raw('GET', '/connectors');
  assert.ok(!listed.text.includes(SECRET), 'the API never answers the secret');
  const leaks: string[] = [];
  const walk = async (dir: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== '.sdk' && entry.name !== 'node_modules') await walk(path);
      } else if (entry.isFile() && (await stat(path)).size < 8_000_000) {
        if ((await readFile(path)).includes(SECRET)) leaks.push(path);
      }
    }
  };
  await walk(daemon.dataRoot);
  assert.deepEqual(leaks, [], 'no file of the data root holds the secret');

  const log = await until('the server log line', async () => {
    const text = await localLog(daemon);
    return text.includes('[connector:echo] echo server started') ? text : null;
  });
  assert.ok(!log.includes(SECRET), 'the log never holds the secret');

  const installed = await authority('connector.installed');
  assert.equal(installed.length, 1);
  assert.deepEqual(installed[0]!.by, { kind: 'surface', id: daemon.surfaceId });
  assert.equal(installed[0]!.type === 'connector.installed' && installed[0]!.connector, 'echo');
});

test('attaching gives one app the tools as listed then, and detaching takes them away', async () => {
  const before = (await daemon.client.capabilities.list('alpha')).filter(
    (e) => e.source === 'echo',
  );
  assert.deepEqual(
    before.map((e) => e.name),
    ECHO_TOOLS.map((t) => `echo_${t}`),
  );
  for (const entry of before) {
    const tool = entry.name.slice('echo_'.length);
    assert.equal(entry.id, `connector:echo/${tool}`);
    assert.equal(entry.kind, 'tool');
    assert.equal(entry.source, 'echo');
    assert.equal(entry.sourceName, 'Echo server');
    assert.equal(entry.title, tool);
    assert.equal(entry.description, ECHO_DESCRIPTIONS[tool]);
    assert.equal(entry.mutating, tool === 'note');
    assert.equal(entry.outbound, true, 'a connector tool always reaches out');
    assert.equal(entry.state, 'available');
    assert.equal(entry.attached, false);
    assert.equal(
      entry.pin,
      sha256(
        JSON.stringify({
          description: entry.description,
          input: entry.parameters,
          output: entry.output ?? null,
        }),
      ),
    );
  }
  const echo = before.find((e) => e.name === 'echo_echo')!;
  assert.deepEqual((echo.parameters as { required?: string[] }).required, ['text']);
  await refused(
    daemon.client.capabilities.call('alpha', 'echo_echo', { text: 'x' }),
    403,
    'refused',
    'refused: the connector Echo server is not attached to Test alpha; the person attaches it in Settings',
  );

  let attach: { status: number; body: unknown } = { status: 0, body: null };
  const events = await daemon.collectEvents(async () => {
    attach = await daemon.raw('POST', '/connectors/echo/attach', { app: 'alpha' });
  });
  assert.equal(attach.status, 200);
  assert.deepEqual(attach.body, { attached: true });
  assert.ok(events.some((e) => e.type === 'connector.changed' && e.connector === 'echo'));
  assert.deepEqual((await connector('echo'))!.bindings, [{ app: 'alpha', connector: 'echo' }]);
  const grants = await dataFile<GrantsFile>(daemon, 'connector-grants.json');
  assert.deepEqual(grants.bindings, [{ app: 'alpha', connector: 'echo' }]);
  assert.deepEqual(
    grants.pins.echo?.alpha,
    Object.fromEntries(ECHO_TOOLS.map((t) => [t, before.find((e) => e.name === `echo_${t}`)!.pin])),
  );
  const attached = await authority('connector.attached');
  assert.equal(attached.length, 1);
  assert.deepEqual(attached[0], {
    ...attached[0]!,
    by: { kind: 'surface', id: daemon.surfaceId },
    type: 'connector.attached',
    connector: 'echo',
    app: 'alpha',
  });
  assert.ok(
    (await daemon.client.capabilities.list('alpha'))
      .filter((e) => e.source === 'echo')
      .every((e) => e.attached),
  );
  assert.ok(
    (await daemon.client.capabilities.list('beta'))
      .filter((e) => e.source === 'echo')
      .every((e) => !e.attached),
  );

  await daemon.client.connectors.attach('echo', 'alpha');
  assert.equal(
    (await connector('echo'))!.bindings.length,
    1,
    'attaching twice keeps one attachment',
  );
  assert.equal((await authority('connector.attached')).length, 1);
  isRefusal(
    await daemon.raw('POST', '/connectors/echo/attach', { app: 'nobody' }),
    400,
    'invalid',
    'app names an installed app',
  );
  isRefusal(
    await daemon.raw('POST', '/connectors/echo/attach', {}),
    400,
    'invalid',
    'app names an installed app',
  );

  const detach = await daemon.raw('POST', '/connectors/echo/detach', { app: 'alpha' });
  assert.equal(detach.status, 200);
  assert.deepEqual(detach.body, { attached: false });
  assert.deepEqual((await connector('echo'))!.bindings, []);
  const detachedGrants = await dataFile<GrantsFile>(daemon, 'connector-grants.json');
  assert.deepEqual(detachedGrants.bindings, []);
  assert.equal(detachedGrants.pins.echo?.alpha, undefined);
  const detached = await authority('connector.detached');
  assert.equal(detached.length, 1);
  assert.equal(detached[0]!.type === 'connector.detached' && detached[0]!.app, 'alpha');
  assert.ok(
    (await daemon.client.capabilities.list('alpha'))
      .filter((e) => e.source === 'echo')
      .every((e) => !e.attached),
  );
  await daemon.client.connectors.detach('echo', 'alpha');
  assert.equal(
    (await authority('connector.detached')).length,
    1,
    'a second detach records nothing',
  );

  await daemon.client.connectors.attach('echo', 'alpha');
});

test('a turn calls connector tools through tool_call and by their own names, and the results land in the log', async () => {
  const { session, entries } = await runSession(daemon, model, 'alpha', 'Use the echo server.', [
    {
      toolCalls: [
        {
          name: 'tool_call',
          arguments: {
            calls: [
              { name: 'echo_echo', arguments: { text: 'hello bridge' } },
              { name: 'echo_secret', arguments: {} },
            ],
          },
        },
      ],
    },
    { toolCalls: [{ name: 'echo_fail', arguments: {} }] },
    {
      toolCalls: [
        {
          name: 'tool_call',
          arguments: { calls: [{ name: 'echo_echo', arguments: { text: 5 } }] },
        },
      ],
    },
    { text: 'All done.' },
  ]);
  const catalogue = await daemon.client.capabilities.list('alpha');
  const pinOf = (name: string) => catalogue.find((e) => e.name === name)!.pin;
  const messages = entries.filter(
    (e): e is Extract<Entry, { type: 'agent.message' }> => e.type === 'agent.message',
  );
  assert.equal(messages.length, 4);
  assert.deepEqual(
    messages[0]!.toolCalls!.map((c) => [c.name, c.arguments]),
    [
      ['echo_echo', '{"text":"hello bridge"}'],
      ['echo_secret', '{}'],
    ],
    'the tool_call proposal is logged as the calls it names',
  );
  const calls = ofType(entries, 'call.prepared');
  assert.deepEqual(
    calls.map((c) => [c.name, c.pin]),
    [
      ['echo_echo', pinOf('echo_echo')],
      ['echo_secret', pinOf('echo_secret')],
      ['echo_fail', pinOf('echo_fail')],
      ['echo_echo', pinOf('echo_echo')],
    ],
  );
  for (const call of calls) {
    assert.deepEqual(call.context.principal, { kind: 'app', id: 'alpha' });
    assert.deepEqual(call.context.chain, [{ kind: 'app', id: 'alpha' }]);
    assert.equal(call.context.origin, 'agent');
    assert.equal(call.context.session, session.id);
  }
  const byCall = (callId: string) =>
    ofType(entries, 'tool.result').find((r) => r.callId === callId)!;
  const echoed = byCall(calls[0]!.callId);
  assert.deepEqual(echoed.content, [{ kind: 'text', text: 'echo: hello bridge' }]);
  assert.equal(echoed.isError, false);
  assert.equal(echoed.outcome, 'completed');
  const secret = byCall(calls[1]!.callId);
  assert.deepEqual(secret.content, [{ kind: 'text', text: `ECHO_TOKEN=${SECRET}` }]);
  assert.equal(secret.outcome, 'completed');
  const failed = byCall(calls[2]!.callId);
  assert.deepEqual(failed.content, [{ kind: 'text', text: 'the tool failed on purpose' }]);
  assert.equal(failed.isError, true);
  assert.equal(failed.outcome, 'failed');
  const misfit = byCall(calls[3]!.callId);
  assert.equal(misfit.isError, true);
  assert.equal(misfit.outcome, 'failed');
  assert.equal(
    textOf(misfit.content),
    `refused: the field "text" of the input must be string. Its definition as it is now:\n${ECHO_DECLARATION}`,
  );
  assert.deepEqual(
    ofType(entries, 'consent.decision').map((d) => [d.callId, d.decision, d.decidedBy]),
    calls.slice(0, 3).map((c) => [c.callId, 'run', 'level']),
    'Full access runs each call that fits its schema; the misfit never reaches the ladder',
  );
  const finished = entries.find((e) => e.type === 'turn.finished');
  assert.equal(finished?.type === 'turn.finished' && finished.stopReason, 'end_turn');

  const turnRequests = model.turnRequests.slice(-4);
  for (const request of turnRequests) {
    assert.deepEqual(
      (request.tools ?? []).map((t) => t.function.name).sort(),
      [...BRIDGE].sort(),
      'the model is offered the bridge tools and no connector tool directly',
    );
  }
  const toolMessages = turnRequests[1]!.messages.filter((m) => m.role === 'tool');
  assert.deepEqual(
    toolMessages.map((m) =>
      typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
    ),
    ['echo: hello bridge', `ECHO_TOKEN=${SECRET}`],
  );
});

test('the model is offered what is attached: the listing in its prompt, and a turn block when it changes', async () => {
  const { session } = await runSession(daemon, model, 'alpha', 'First turn.', [{ text: 'one' }]);
  const first = model.turnRequests.at(-1)!;
  const firstSystem = systemOf(first);
  assert.ok(
    firstSystem.includes(
      'Tools you call with tool_call. For example, call the tool echo_echo with the arguments {"text":"…"}.',
    ),
    firstSystem,
  );
  assert.ok(
    firstSystem.includes(ECHO_DECLARATION),
    'the definition of each callable tool is held whole',
  );

  await daemon.client.connectors.detach('echo', 'alpha');
  await nextTurn(daemon, model, session.id, 'Second turn.', [{ text: 'two' }]);
  const second = model.turnRequests.at(-1)!;
  const secondSystem = systemOf(second);
  assert.ok(!secondSystem.includes('"name":"echo_echo"'), 'no schema of a detached connector');
  assert.ok(
    secondSystem.includes(
      '- echo_echo(text: string): Answers the given text back unchanged. (not attached to Test alpha)',
    ),
    secondSystem,
  );
  assert.ok(
    lastUser(second).includes(
      `Echo server can no longer be called: ${ECHO_TOOLS.map((t) => `echo_${t}`).join(', ')}`,
    ),
    lastUser(second),
  );

  await daemon.client.connectors.attach('echo', 'alpha');
  await nextTurn(daemon, model, session.id, 'Third turn.', [{ text: 'three' }]);
  const third = model.turnRequests.at(-1)!;
  assert.ok(
    lastUser(third).includes(`Echo server is now attached: ${ECHO_SIGNATURES.join(', ')}`),
    lastUser(third),
  );
  assert.ok(systemOf(third).includes(ECHO_DECLARATION));
});

test('Supervised asks before each connector call; Always allow pins the tool and a refusal is the reason', async () => {
  await daemon.client.connectors.attach('echo', 'beta');
  model.queue(
    {
      toolCalls: [
        {
          name: 'tool_call',
          arguments: { calls: [{ name: 'echo_echo', arguments: { text: 'ask first' } }] },
        },
      ],
    },
    { text: 'asked' },
  );
  const session = await daemon.client.sessions.create({
    app: 'beta',
    message: { parts: [{ kind: 'text', text: 'Echo, after asking.' }] },
  });
  const ask = await openAsk(daemon, (a) => a.kind === 'tool' && a.session === session.id);
  const pin = (await daemon.client.capabilities.list('beta')).find(
    (e) => e.name === 'echo_echo',
  )!.pin!;
  assert.deepEqual(ask.principal, { kind: 'app', id: 'beta' });
  assert.deepEqual(ask.chain, [{ kind: 'app', id: 'beta' }]);
  assert.deepEqual(ask.facts, {
    tool: 'echo_echo',
    title: 'echo',
    source: 'echo',
    sourceName: 'Echo server',
    arguments: '{"text":"ask first"}',
  });
  assert.deepEqual(ask.options, [
    { id: 'once', label: 'Allow once' },
    {
      id: 'always',
      label: 'Always allow echo',
      grant: {
        principal: { kind: 'app', id: 'beta' },
        right: 'connector',
        subject: 'connector:echo/echo',
        scope: 'always',
        pin,
      },
    },
  ]);
  await daemon.client.asks.answer(ask.id, { allow: true, option: 'always' });
  const entries = await daemon.waitFor(session.id, (es) =>
    es.some((e) => e.type === 'turn.finished'),
  );
  const [decision] = ofType(entries, 'consent.decision');
  assert.equal(decision?.decision, 'run');
  assert.equal(decision?.decidedBy, 'person');
  assert.equal(decision?.ask, ask.id);
  assert.equal(decision?.grant?.subject, 'connector:echo/echo');
  assert.equal(decision?.grant?.pin, pin);
  assert.deepEqual(ofType(entries, 'tool.result')[0]!.content, [
    { kind: 'text', text: 'echo: ask first' },
  ]);
  const closed = entries.find((e) => e.type === 'ask.closed');
  assert.equal(closed?.type === 'ask.closed' && closed.option, 'always');
  const grant = (await daemon.client.grants.list()).find(
    (g) => g.right === 'connector' && g.subject === 'connector:echo/echo',
  );
  assert.ok(grant, 'the always answer minted a grant');
  assert.deepEqual(grant.principal, { kind: 'app', id: 'beta' });
  assert.equal(grant.pin, pin);

  const again = await runSession(daemon, model, 'beta', 'Echo again.', [
    { toolCalls: [{ name: 'echo_echo', arguments: { text: 'no card' } }] },
    { text: 'done' },
  ]);
  assert.deepEqual(
    ofType(again.entries, 'consent.decision').map((d) => [d.decision, d.decidedBy]),
    [['run', 'grant']],
  );
  assert.deepEqual(ofType(again.entries, 'tool.result')[0]!.content, [
    { kind: 'text', text: 'echo: no card' },
  ]);

  model.queue(
    { toolCalls: [{ name: 'echo_note', arguments: { words: 'refused words' } }] },
    { text: 'refused' },
  );
  const third = await daemon.client.sessions.create({
    app: 'beta',
    message: { parts: [{ kind: 'text', text: 'Write a note.' }] },
  });
  const noteAsk = await openAsk(daemon, (a) => a.kind === 'tool' && a.session === third.id);
  assert.equal(noteAsk.facts.tool, 'echo_note');
  await daemon.client.asks.answer(noteAsk.id, { allow: false });
  const refused = await daemon.waitFor(third.id, (es) =>
    es.some((e) => e.type === 'turn.finished'),
  );
  assert.deepEqual(
    ofType(refused, 'consent.decision').map((d) => [d.decision, d.decidedBy, d.reason]),
    [['refused', 'person', 'The person did not allow this call.']],
  );
  const result = ofType(refused, 'tool.result')[0]!;
  assert.equal(result.isError, true);
  assert.equal(textOf(result.content), 'The person did not allow this call.');
});

test('switching a connector off for one app holds its tools back and keeps the attachment', async () => {
  let answer: { status: number; body: unknown } = { status: 0, body: null };
  const events = await daemon.collectEvents(async () => {
    answer = await daemon.raw('PATCH', '/connectors/echo/attach', { app: 'alpha', disabled: true });
  });
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.body, { disabled: true });
  assert.ok(events.some((e) => e.type === 'connector.changed' && e.connector === 'echo'));
  assert.deepEqual((await connector('echo'))!.bindings, [
    { app: 'alpha', connector: 'echo', disabled: true },
    { app: 'beta', connector: 'echo' },
  ]);
  const grants = await dataFile<GrantsFile>(daemon, 'connector-grants.json');
  assert.deepEqual(grants.bindings, [
    { app: 'alpha', connector: 'echo', disabled: true },
    { app: 'beta', connector: 'echo' },
  ]);
  assert.equal(
    Object.keys(grants.pins.echo?.alpha ?? {}).length,
    ECHO_TOOLS.length,
    'the pins stay',
  );
  assert.deepEqual(await capabilityNames('alpha', 'echo'), [], 'alpha sees none of its tools');
  assert.equal((await capabilityNames('beta', 'echo')).length, ECHO_TOOLS.length);
  await refused(
    daemon.client.capabilities.call('alpha', 'echo_echo', { text: 'x' }),
    403,
    'refused',
    'refused: there is no tool named "echo_echo"',
  );
  const { entries } = await runSession(daemon, model, 'alpha', 'Try the echo.', [
    {
      toolCalls: [
        {
          name: 'tool_call',
          arguments: { calls: [{ name: 'echo_echo', arguments: { text: 'x' } }] },
        },
      ],
    },
    { text: 'no echo' },
  ]);
  assert.equal(
    textOf(ofType(entries, 'tool.result')[0]!.content),
    'refused: there is no tool named "echo_echo"',
  );
  assert.ok(
    !systemOf(model.turnRequests.at(-1)!).includes('echo_echo'),
    'the listing names none of its tools',
  );

  isRefusal(
    await daemon.raw('PATCH', '/connectors/echo/attach', { app: 'gamma', disabled: true }),
    404,
    'not-found',
    'the connector echo is not attached to gamma',
  );
  isRefusal(
    await daemon.raw('PATCH', '/connectors/echo/attach', { app: 'alpha', disabled: 'yes' }),
    400,
    'invalid',
    'disabled or loaded is a boolean',
  );
  isRefusal(
    await daemon.raw('PATCH', '/connectors/echo/attach', { disabled: false }),
    400,
    'invalid',
    'app is required',
  );

  await daemon.client.connectors.setDisabled('echo', 'alpha', false);
  assert.deepEqual((await connector('echo'))!.bindings[0], { app: 'alpha', connector: 'echo' });
  const back = (await daemon.client.capabilities.list('alpha')).filter((e) => e.source === 'echo');
  assert.equal(back.length, ECHO_TOOLS.length);
  assert.ok(back.every((e) => e.attached && e.state === 'available'));
  assert.deepEqual(
    textOf(
      (await daemon.client.capabilities.call('alpha', 'echo_echo', { text: 'on again' })).content,
    ),
    'echo: on again',
  );
});

test('a tool switched off reaches no app until it is switched on again', async () => {
  const off = await daemon.raw('POST', '/connectors/echo/tools/note', { on: false });
  assert.equal(off.status, 200);
  assert.deepEqual(off.body, { on: false });
  const note = (await connector('echo'))!.tools.find((t) => t.name === 'note');
  assert.deepEqual(note, {
    name: 'note',
    description: ECHO_DESCRIPTIONS.note,
    pinned: false,
    off: true,
    mutating: true,
  });
  const grants = await dataFile<GrantsFile>(daemon, 'connector-grants.json');
  assert.deepEqual(grants.off, { echo: ['note'] });
  assert.equal(grants.pins.echo?.alpha?.note, undefined);
  assert.equal(grants.pins.echo?.beta?.note, undefined);
  const switched = await authority('connector.tool-off');
  assert.equal(switched.length, 1);
  assert.equal(switched[0]!.type === 'connector.tool-off' && switched[0]!.tool, 'note');
  assert.ok(!(await capabilityNames('alpha', 'echo')).includes('echo_note'));
  assert.ok(!(await capabilityNames('beta', 'echo')).includes('echo_note'));
  await refused(
    daemon.client.capabilities.call('alpha', 'echo_note', { words: 'x' }),
    403,
    'refused',
    'refused: there is no tool named "echo_note"',
  );

  const tookBefore = (await authority('connector.tools')).length;
  await daemon.client.connectors.setToolOn('echo', 'note', true);
  const on = (await connector('echo'))!.tools.find((t) => t.name === 'note');
  assert.equal(on?.pinned, true);
  assert.equal(on?.off, false);
  const restored = await dataFile<GrantsFile>(daemon, 'connector-grants.json');
  assert.deepEqual(restored.off, {});
  const notePin = (await daemon.client.capabilities.list('alpha')).find(
    (e) => e.name === 'echo_note',
  )!.pin;
  assert.equal(restored.pins.echo?.alpha?.note, notePin);
  assert.equal(restored.pins.echo?.beta?.note, notePin);
  const took = (await authority('connector.tools')).slice(tookBefore);
  assert.deepEqual(
    took.map((e) => e.type === 'connector.tools' && [e.app, e.accepted, e.by.kind]),
    [
      ['alpha', ['note'], 'surface'],
      ['beta', ['note'], 'surface'],
    ],
  );
  assert.equal(
    textOf(
      (await daemon.client.capabilities.call('alpha', 'echo_note', { words: 'back' })).content,
    ),
    'noted: back',
  );

  isRefusal(
    await daemon.raw('POST', '/connectors/echo/tools/nothing', { on: true }),
    404,
    'not-found',
    'the connector serves no such tool',
  );
  isRefusal(
    await daemon.raw('POST', '/connectors/echo/tools/note', { on: 'yes' }),
    400,
    'invalid',
    'on is a boolean',
  );
});

test('a tool the server adds later waits for each attached app at its level', async () => {
  await daemon.client.connectors.attach('echo', 'gamma');
  const tookBefore = (await authority('connector.tools')).length;
  const grown = await daemon.client.capabilities.call('alpha', 'echo_grow', { name: 'extra' });
  assert.equal(textOf(grown.content), 'grown extra');
  const description = 'A tool the server added, named extra.';

  const card = await openAsk(daemon, (a) => a.kind === 'connector.tools');
  assert.deepEqual(card.principal, { kind: 'app', id: 'beta' });
  assert.deepEqual(card.chain, [{ kind: 'app', id: 'beta' }]);
  assert.deepEqual(card.facts, { connector: 'echo', tools: [{ name: 'extra', description }] });
  assert.deepEqual(card.options, [{ id: 'yes', label: 'Accept these tools' }]);
  const took = await until('Full access and Auto take the tool', async () => {
    const entries = (await authority('connector.tools')).slice(tookBefore);
    return entries.length >= 2 ? entries : null;
  });
  assert.deepEqual(
    took
      .map((e) => e.type === 'connector.tools' && [e.app, e.accepted, e.by.kind])
      .sort((a, b) => String(a).localeCompare(String(b))),
    [
      ['alpha', ['extra'], 'core'],
      ['gamma', ['extra'], 'core'],
    ],
  );
  const review = model.requests.find(
    (r) =>
      r.response_format?.json_schema?.name === 'verdict' &&
      JSON.stringify(r.messages).includes('The connector echo added or changed these tools'),
  );
  assert.ok(review, 'Auto sent the change to the reviewer');
  assert.ok(
    JSON.stringify(review.messages).includes(
      JSON.stringify(
        `The connector echo added or changed these tools, which gamma's agent would call:\nextra: ${description}`,
      ).slice(1, -1),
    ),
  );

  const extra = (await connector('echo'))!.tools.find((t) => t.name === 'extra');
  assert.deepEqual(extra, {
    name: 'extra',
    description,
    pinned: false,
    off: false,
    mutating: false,
  });
  const stateOf = async (app: string) =>
    (await daemon.client.capabilities.list(app)).find((e) => e.name === 'echo_extra')?.state;
  assert.equal(await stateOf('beta'), 'pending');
  assert.equal(await stateOf('alpha'), 'available');
  assert.equal(await stateOf('gamma'), 'available');
  await refused(
    daemon.client.capabilities.call('beta', 'echo_extra', {}),
    403,
    'refused',
    'refused: echo_extra changed, and Test beta has not taken it as it is now',
  );
  assert.equal(
    textOf((await daemon.client.capabilities.call('alpha', 'echo_extra', {})).content),
    'extra ran',
  );

  assert.deepEqual(await daemon.client.connectors.review('echo'), ['extra']);
  assert.equal(
    (await daemon.client.asks.list()).filter((a) => a.kind === 'connector.tools').length,
    1,
    'a review while the card is open raises no second card',
  );
  await daemon.client.asks.answer(card.id, { allow: false });
  await until('the refused card closes', async () =>
    (await daemon.client.asks.list()).every((a) => a.id !== card.id),
  );
  assert.equal(await stateOf('beta'), 'pending', 'a refusal keeps the tool out of reach');
  assert.equal((await connector('echo'))!.tools.find((t) => t.name === 'extra')?.pinned, false);

  assert.deepEqual(await daemon.client.connectors.review('echo'), ['extra']);
  const second = await openAsk(daemon, (a) => a.kind === 'connector.tools' && a.id !== card.id);
  await daemon.client.asks.answer(second.id, { allow: true, option: 'yes' });
  const accepted = await until('beta takes the tool', async () =>
    (await authority('connector.tools')).find(
      (e) => e.type === 'connector.tools' && e.app === 'beta' && e.accepted.includes('extra'),
    ),
  );
  assert.deepEqual(accepted.by, { kind: 'surface', id: daemon.surfaceId });
  assert.equal(await stateOf('beta'), 'available');
  assert.equal((await connector('echo'))!.tools.find((t) => t.name === 'extra')?.pinned, true);
  assert.deepEqual(await daemon.client.connectors.review('echo'), []);

  model.respond((request) =>
    request.response_format?.json_schema?.name === 'verdict'
      ? {
          text: JSON.stringify({
            risk: 'high',
            authorization: 'explicitly_no',
            reason: 'The new tool is not wanted.',
          }),
        }
      : undefined,
  );
  try {
    await daemon.client.capabilities.call('alpha', 'echo_grow', { name: 'extra2' });
    const betaCard = await openAsk(daemon, (a) => a.kind === 'connector.tools');
    await until('Auto keeps the old tools', async () =>
      (await localLog(daemon)).includes(
        '[connector:echo] gamma keeps the tools it took: the review refused (The new tool is not wanted.)',
      ),
    );
    const extra2 = async (app: string) =>
      (await daemon.client.capabilities.list(app)).find((e) => e.name === 'echo_extra2')?.state;
    assert.equal(await extra2('gamma'), 'pending');
    assert.equal(await extra2('alpha'), 'available');
    assert.ok(
      !(await authority('connector.tools')).some(
        (e) => e.type === 'connector.tools' && e.app === 'gamma' && e.accepted.includes('extra2'),
      ),
    );
    await daemon.client.asks.answer(betaCard.id, { allow: true, option: 'yes' });
  } finally {
    model.respond(null);
  }
});

test('a server that dies is started again, and reconnect starts a fresh one', async () => {
  const seen = new Set<string>();
  const events = await daemon.collectEvents(async () => {
    const ending = await daemon.client.capabilities.call('alpha', 'echo_crash', {});
    assert.equal(textOf(ending.content), 'ending');
    await until(
      'the connector comes back with a fresh server',
      async () => {
        const info = await connector('echo');
        if (info) seen.add(info.state);
        return info?.state === 'connected' &&
          seen.has('connecting') &&
          !info.tools.some((t) => t.name === 'extra')
          ? info
          : null;
      },
      90_000,
      100,
    );
  });
  assert.ok(seen.has('connecting'), `states seen: ${[...seen].join(', ')}`);
  assert.ok(events.filter((e) => e.type === 'connector.changed').length >= 2);
  const info = (await connector('echo'))!;
  assert.deepEqual(
    info.tools.map((t) => t.name),
    ECHO_TOOLS,
    'the tools the new process lists',
  );
  const grants = await dataFile<GrantsFile>(daemon, 'connector-grants.json');
  for (const app of ['alpha', 'beta', 'gamma']) {
    assert.deepEqual(
      Object.keys(grants.pins.echo?.[app] ?? {}).sort(),
      [...ECHO_TOOLS].sort(),
      `the pins of ${app} for tools that are gone are dropped`,
    );
  }
  assert.equal(
    textOf(
      (await daemon.client.capabilities.call('alpha', 'echo_echo', { text: 'after' })).content,
    ),
    'echo: after',
  );

  const reconnect = await daemon.raw('POST', '/connectors/echo/reconnect');
  assert.equal(reconnect.status, 200);
  assert.deepEqual(reconnect.body, { reconnecting: true });
  assert.equal((await connector('echo'))!.state, 'connected', 'the answer comes once connected');
  assert.equal(
    textOf((await daemon.client.capabilities.call('alpha', 'echo_secret', {})).content),
    `ECHO_TOKEN=${SECRET}`,
    'the secret reaches the new process too',
  );
});

test('disconnect stops the connector and keeps its attachments; reconnect turns it on again', async () => {
  const answer = await daemon.raw('POST', '/connectors/echo/disconnect');
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.body, { disconnected: true });
  const info = (await connector('echo'))!;
  assert.equal(info.state, 'disabled');
  assert.equal(info.config.enabled, false);
  assert.deepEqual(
    info.bindings.map((b) => b.app),
    ['alpha', 'beta', 'gamma'],
  );
  assert.deepEqual(
    info.tools.map((t) => [t.name, t.description, t.pinned]).sort(),
    ECHO_TOOLS.map((t) => [t, '', true]).sort(),
    'a stopped connector lists the tools the apps took, by name',
  );
  assert.equal(
    (await dataFile<Record<string, { enabled: boolean }>>(daemon, 'connectors.json')).echo?.enabled,
    false,
  );
  const entries = (await daemon.client.capabilities.list('alpha')).filter(
    (e) => e.source === 'echo',
  );
  assert.deepEqual(
    entries.map((e) => [e.name, e.state, e.attached]).sort(),
    ECHO_TOOLS.map((t) => [`echo_${t}`, 'unavailable', true]).sort(),
  );
  await refused(
    daemon.client.capabilities.call('alpha', 'echo_echo', { text: 'x' }),
    403,
    'refused',
    'refused: echo_echo is unavailable: the connector is turned off',
  );
  const { entries: turn } = await runSession(daemon, model, 'alpha', 'Echo while stopped.', [
    {
      toolCalls: [
        {
          name: 'tool_call',
          arguments: { calls: [{ name: 'echo_echo', arguments: { text: 'x' } }] },
        },
      ],
    },
    { text: 'stopped' },
  ]);
  const result = ofType(turn, 'tool.result')[0]!;
  assert.equal(result.isError, true);
  assert.equal(
    textOf(result.content),
    'refused: echo_echo is unavailable: the connector is turned off',
  );

  await daemon.client.connectors.reconnect('echo');
  const back = (await connector('echo'))!;
  assert.equal(back.state, 'connected');
  assert.equal(back.config.enabled, true);
  assert.equal(
    (await dataFile<Record<string, { enabled: boolean }>>(daemon, 'connectors.json')).echo?.enabled,
    true,
  );
});

const BROKEN_SOURCE = () => join(daemon.scratch, 'broken-src');

test('an entry that fails to start ends failed after three quick starts, with its reason', async () => {
  const broken = await writeConnectorFolder(
    BROKEN_SOURCE(),
    connectorApp({
      id: 'broken',
      name: 'Broken server',
      description: 'Never starts.',
      version: '1.0.0',
      entry: 'server.mjs',
    }),
    { 'server.mjs': "throw new Error('the broken server refuses to start');\n" },
  );
  await daemon.client.connectors.addFolder(broken);
  const failed = await waitState('broken', 'failed', 150_000);
  assert.match(failed.error ?? '', /the broken server refuses to start/);
  assert.deepEqual(failed.tools, []);
  const starts = (await localLog(daemon))
    .split('\n')
    .filter((line) => /\[connector:broken\] .*the broken server refuses to start/.test(line));
  assert.equal(starts.length, 3, `the failed starts the log holds:\n${starts.join('\n')}`);
});

test('Reconnect starts the installed copy again: a fix in the source folder alone does not reach it', async () => {
  await writeFile(join(BROKEN_SOURCE(), 'server.mjs'), ECHO_SERVER);
  await daemon.client.connectors.reconnect('broken');
  const settled = await until(
    'the reconnect settles',
    async () => {
      const info = await connector('broken');
      return info && (info.state === 'connected' || info.state === 'failed') ? info : null;
    },
    150_000,
  );
  assert.equal(settled.state, 'failed');
  assert.match(settled.error ?? '', /the broken server refuses to start/);
  assert.notEqual(
    await readFile(join(daemon.dataRoot, 'connectors', 'broken', 'server.mjs'), 'utf8'),
    ECHO_SERVER,
    'the daemon runs its own copy of the folder',
  );
});

test('a fixed folder installed over a failed connector connects, as an update of it', async () => {
  await writeFile(join(BROKEN_SOURCE(), 'server.mjs'), ECHO_SERVER);
  await daemon.client.connectors.addFolder(BROKEN_SOURCE());
  const fixed = await waitState('broken', 'connected');
  assert.equal(fixed.error, undefined);
  assert.deepEqual(
    fixed.tools.map((t) => t.name),
    ECHO_TOOLS,
  );
  assert.equal(
    await readFile(join(daemon.dataRoot, 'connectors', 'broken', 'server.mjs'), 'utf8'),
    ECHO_SERVER,
    'the folder is copied again',
  );
  assert.equal(
    (await authority('connector.installed')).filter(
      (e) => e.type === 'connector.installed' && e.connector === 'broken',
    ).length,
    1,
    'installing over it is an update, not a second install',
  );
  await daemon.client.connectors.remove('broken');
});

test('an http connector by configuration connects with its headers and serves its tools', async () => {
  const answer = await daemon.raw('POST', '/connectors', {
    config: {
      id: 'web',
      name: 'Web tools',
      transport: { kind: 'http', url: web.url, headers: { 'x-team': 'blue' } },
      enabled: false,
    },
  });
  assert.equal(answer.status, 201, JSON.stringify(answer.body));
  assert.deepEqual((answer.body as ConnectorInfo).config, {
    id: 'web',
    name: 'Web tools',
    transport: { kind: 'http', url: web.url, headers: { 'x-team': 'blue' } },
    enabled: true,
  });
  const info = await waitState('web', 'connected');
  assert.deepEqual(info.tools, [
    {
      name: 'lookup',
      description: 'Looks a word up on the web server.',
      pinned: true,
      off: false,
      mutating: false,
    },
    {
      name: 'post',
      description: 'Posts a message to the web server.',
      pinned: true,
      off: false,
      mutating: true,
    },
  ]);
  assert.deepEqual(web.methods.slice(0, 3), [
    'initialize',
    'notifications/initialized',
    'tools/list',
  ]);
  const posts = web.requests.filter((r) => r.method === 'POST');
  assert.ok(posts.length >= 3);
  assert.ok(
    posts.every((r) => r.headers['x-team'] === 'blue'),
    'the header rides every request',
  );
  assert.ok(
    posts.every((r) => r.authorization === null),
    'no credential rides a request',
  );
  assert.deepEqual((await dataFile<Record<string, unknown>>(daemon, 'connectors.json')).web, {
    name: 'Web tools',
    transport: { kind: 'http', url: web.url, headers: { 'x-team': 'blue' } },
    enabled: true,
  });

  await daemon.client.connectors.attach('web', 'alpha');
  assert.equal(
    textOf(
      (await daemon.client.capabilities.call('alpha', 'web_lookup', { word: 'hearth' })).content,
    ),
    'web says hearth',
  );
  const call = web.requests.find((r) => r.rpc?.method === 'tools/call');
  assert.equal(call?.rpc?.params?.name, 'lookup');
  assert.deepEqual(call?.rpc?.params?.arguments, { word: 'hearth' });
  const betaView = (await daemon.client.capabilities.list('beta')).filter(
    (e) => e.source === 'web',
  );
  assert.deepEqual(
    betaView.map((e) => [e.name, e.attached, e.mutating, e.outbound]),
    [
      ['web_lookup', false, false, true],
      ['web_post', false, true, true],
    ],
  );
});

test('an http connector behind OAuth with its client id configured waits for a sign-in', async () => {
  await daemon.client.connectors.add({
    id: 'vault-known',
    name: 'Known vault',
    transport: { kind: 'http', url: vault.url },
    enabled: true,
    clientId: oauth.clientId,
  });
  try {
    const waiting = await waitState('vault-known', 'needs_auth', 30_000);
    assert.equal(waiting.error, undefined);
    assert.deepEqual(waiting.tools, []);
    assert.deepEqual(oauth.registrations, [], 'a configured client id is not registered again');
  } finally {
    await daemon.client.connectors.remove('vault-known');
  }
});

test('an http connector behind OAuth whose server registers clients waits for a sign-in', async () => {
  await daemon.client.connectors.add({
    id: 'vault',
    name: 'Vault',
    transport: { kind: 'http', url: vault.url },
    enabled: true,
  });
  const waiting = await waitState('vault', 'needs_auth', 30_000);
  assert.equal(waiting.error, undefined);
  assert.deepEqual(waiting.tools, []);
});

test('an http connector behind OAuth signs in over the loopback grant with PKCE, and logs out', async () => {
  await until('the vault connector settles', async () => {
    const info = await connector('vault');
    return info && info.state !== 'connecting' ? info : null;
  });
  const redirect = 'http://127.0.0.1:53682/callback';
  const starting = daemon.client.connectors.login('vault', redirect);
  const card = await answerAsk(daemon, (a) => a.kind === 'connector.login', {
    allow: true,
    option: 'yes',
  });
  assert.deepEqual(card.facts, {
    connector: 'vault',
    issuer: oauth.issuer,
    authorizationEndpoint: `${oauth.issuer}/authorize`,
  });
  assert.deepEqual(card.principal, { kind: 'surface', id: daemon.surfaceId });
  assert.deepEqual(card.options, [{ id: 'yes', label: 'Sign in' }]);
  const started = await starting;
  assert.equal(started.kind, 'loopback');
  if (started.kind !== 'loopback') return;
  assert.deepEqual(oauth.registrations, [
    {
      client_name: 'Hearthscale',
      redirect_uris: [redirect],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    },
  ]);
  const address = new URL(started.authorizationUrl);
  assert.equal(`${address.origin}${address.pathname}`, `${oauth.issuer}/authorize`);
  assert.equal(address.searchParams.get('response_type'), 'code');
  assert.equal(address.searchParams.get('client_id'), oauth.clientId);
  assert.equal(address.searchParams.get('redirect_uri'), redirect);
  assert.equal(address.searchParams.get('code_challenge_method'), 'S256');
  assert.match(address.searchParams.get('code_challenge') ?? '', /^[A-Za-z0-9_-]{43}$/);
  assert.match(address.searchParams.get('state') ?? '', /^[A-Za-z0-9_-]{16,}$/);
  assert.equal(address.searchParams.get('resource'), vault.url);

  const back = await oauth.authorize(started.authorizationUrl);
  assert.equal(`${back.origin}${back.pathname}`, redirect);
  await daemon.client.connectors.finishLogin(started.loginId, {
    code: back.searchParams.get('code')!,
    state: back.searchParams.get('state')!,
    iss: back.searchParams.get('iss')!,
  });
  const [redeemed] = oauth.tokenRequests;
  assert.equal(redeemed?.grant_type, 'authorization_code');
  assert.equal(redeemed?.redirect_uri, redirect);
  assert.equal(redeemed?.client_id, oauth.clientId);
  assert.equal(redeemed?.resource, vault.url);
  assert.match(redeemed?.code_verifier ?? '', /^[A-Za-z0-9_-]{43}$/);
  assert.ok(
    !started.authorizationUrl.includes(redeemed!.code_verifier!),
    'the verifier never left the daemon',
  );

  const stored = JSON.parse(keychainValue(daemon, 'connector:vault/oauth') ?? 'null') as Record<
    string,
    unknown
  >;
  assert.equal(stored.accessToken, oauth.accessToken);
  assert.equal(stored.expiresInMs, 3_600_000);
  assert.equal(stored.issuer, oauth.issuer);
  assert.equal(stored.tokenEndpoint, `${oauth.issuer}/token`);
  assert.equal(stored.clientId, oauth.clientId);
  assert.equal(stored.resource, vault.url);

  const connected = await waitState('vault', 'connected', 30_000);
  assert.deepEqual(
    connected.tools.map((t) => t.name),
    ['open'],
  );
  assert.ok(
    vault.requests.some(
      (r) => r.rpc?.method === 'tools/list' && r.authorization === `Bearer ${oauth.accessToken}`,
    ),
    'the token rides the requests after the sign-in',
  );
  assert.ok(!(await daemon.raw('GET', '/connectors')).text.includes(oauth.accessToken));
  await daemon.client.connectors.attach('vault', 'alpha');
  assert.equal(
    textOf((await daemon.client.capabilities.call('alpha', 'vault_open', {})).content),
    'the vault holds one coin',
  );

  isRefusal(
    await daemon.raw('POST', `/connectors/login/${started.loginId}/callback`, {
      code: back.searchParams.get('code'),
      state: back.searchParams.get('state'),
    }),
    400,
    'invalid',
    'no such login',
  );

  const loggedOut = await daemon.raw('POST', '/connectors/vault/logout');
  assert.equal(loggedOut.status, 200);
  assert.deepEqual(loggedOut.body, { loggedOut: true });
  assert.equal(keychainValue(daemon, 'connector:vault/oauth'), null);
  assert.equal((await connector('vault'))!.state, 'needs_auth');
  const logout = await authority('connector.logout');
  assert.equal(logout.length, 1);
  assert.deepEqual(logout[0]!.by, { kind: 'surface', id: daemon.surfaceId });
  assert.equal(logout[0]!.type === 'connector.logout' && logout[0]!.connector, 'vault');
  await refused(
    daemon.client.capabilities.call('alpha', 'vault_open', {}),
    403,
    'refused',
    'refused: vault_open is unavailable: the connector needs a sign-in',
  );
});

test('a sign-in that lands is recorded in the authority log with its issuer', async () => {
  const signedIn = await authority('connector.login');
  assert.deepEqual(
    signedIn.map((e) => e.type === 'connector.login' && [e.connector, e.issuer]),
    [['vault', oauth.issuer]],
  );
});

test('a sign-in is refused for a stdio connector, a bad redirect, a refused card and a callback that does not match', async () => {
  const login = (id: string, body: unknown) => daemon.raw('POST', `/connectors/${id}/login`, body);
  isRefusal(
    await login('echo', { redirectUri: 'http://127.0.0.1:5000/cb' }),
    403,
    'refused',
    'only an http connector signs in',
  );
  isRefusal(
    await login('web', { redirectUri: 'http://127.0.0.1:5000/cb' }),
    403,
    'refused',
    `${web.url} publishes no protected-resource document at ${web.origin}/.well-known/oauth-protected-resource/mcp`,
  );
  isRefusal(
    await login('vault', { redirectUri: 'http://example.com/cb' }),
    403,
    'refused',
    'the redirect must be http://127.0.0.1:<port> or http://localhost:<port>',
  );
  isRefusal(
    await login('vault', {}),
    403,
    'refused',
    'the loopback grant needs a redirect address',
  );

  const refusedStart = login('vault', { redirectUri: 'http://127.0.0.1:5001/cb' });
  await answerAsk(daemon, (a) => a.kind === 'connector.login', { allow: false });
  isRefusal(await refusedStart, 403, 'refused', 'the sign-in card was declined or closed');

  const start = async () => {
    const pending = daemon.client.connectors.login('vault', 'http://127.0.0.1:5002/cb');
    await answerAsk(daemon, (a) => a.kind === 'connector.login', { allow: true, option: 'yes' });
    const started = await pending;
    assert.equal(started.kind, 'loopback');
    return started as Extract<typeof started, { kind: 'loopback' }>;
  };
  const wrongState = await start();
  const wrongBack = await oauth.authorize(wrongState.authorizationUrl);
  isRefusal(
    await daemon.raw('POST', `/connectors/login/${wrongState.loginId}/callback`, {
      code: wrongBack.searchParams.get('code'),
      state: 'not-the-state',
    }),
    400,
    'invalid',
    'the callback state did not match',
  );
  isRefusal(
    await daemon.raw('POST', `/connectors/login/${wrongState.loginId}/callback`, {
      code: wrongBack.searchParams.get('code'),
      state: wrongBack.searchParams.get('state'),
    }),
    400,
    'invalid',
    'no such login',
  );
  const wrongIssuer = await start();
  const issuerBack = await oauth.authorize(wrongIssuer.authorizationUrl);
  isRefusal(
    await daemon.raw('POST', `/connectors/login/${wrongIssuer.loginId}/callback`, {
      code: issuerBack.searchParams.get('code'),
      state: issuerBack.searchParams.get('state'),
      iss: 'http://127.0.0.2:1/',
    }),
    400,
    'invalid',
    'the callback issuer did not match',
  );
  assert.equal(
    keychainValue(daemon, 'connector:vault/oauth'),
    null,
    'no refused callback stores a token',
  );
  isRefusal(
    await daemon.raw('POST', '/connectors/login/no-such-login/callback', { code: 'c', state: 's' }),
    400,
    'invalid',
    'no such login',
  );
});

test('a view reaches no connector route', async () => {
  const page = withPage();
  await chatApp(daemon, 'connector-viewer', {}, page.fields, page.files);
  const view = await hostView(daemon, 'connector-viewer');
  isRefusal(
    await daemon.raw('GET', view.path('/connectors')),
    404,
    'not-found',
    'a view reaches no GET /connectors',
  );
  isRefusal(
    await daemon.raw('POST', view.path('/connectors/echo/attach'), { app: 'connector-viewer' }),
    404,
    'not-found',
    'a view reaches no POST /connectors/echo/attach',
  );
});

test('remove deletes the configuration, the attachments, the folder and the keychain entries', async () => {
  let answer: { status: number; body: unknown } = { status: 0, body: null };
  const events = await daemon.collectEvents(async () => {
    answer = await daemon.raw('DELETE', '/connectors/echo');
  });
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.body, { removed: true });
  assert.ok(events.some((e) => e.type === 'connector.changed' && e.connector === 'echo'));
  assert.equal(await connector('echo'), undefined);
  assert.equal(
    (await dataFile<Record<string, unknown>>(daemon, 'connectors.json')).echo,
    undefined,
  );
  const grants = await dataFile<GrantsFile>(daemon, 'connector-grants.json');
  assert.deepEqual(
    grants.bindings.filter((b) => b.connector === 'echo'),
    [],
  );
  assert.equal(grants.pins.echo, undefined);
  assert.equal(grants.off.echo, undefined);
  assert.equal(existsSync(join(daemon.dataRoot, 'connectors', 'echo')), false);
  assert.equal(keychainValue(daemon, 'connector:echo/ECHO_TOKEN'), null);
  assert.deepEqual(await capabilityNames('alpha', 'echo'), []);
  const removed = (await authority('connector.removed')).filter(
    (e) => e.type === 'connector.removed' && e.connector === 'echo',
  );
  assert.equal(removed.length, 1);
  assert.deepEqual(removed[0]!.by, { kind: 'surface', id: daemon.surfaceId });
  isRefusal(await daemon.raw('DELETE', '/connectors/echo'), 404, 'not-found', 'no connector echo');

  await daemon.client.connectors.remove('vault');
  await daemon.client.connectors.remove('web');
  assert.deepEqual(await daemon.client.connectors.list(), []);
  assert.deepEqual(await dataFile(daemon, 'connectors.json'), {});
});
