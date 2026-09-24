/**
 * The connector host: one process per running stdio connector, holding
 * the connector's JavaScript entry and nothing else of the platform. It
 * runs under Node's permission model, inside the fence where the machine
 * has one, with its own network allowlist, and reaches the core over one
 * channel it creates itself, as the app host does. The entry is a plain
 * MCP server on the standard streams; here those streams are the channel:
 * every line the server writes crosses as `mcp.out`, every line the core
 * sends arrives as `mcp.in`, so the server runs unchanged and no byte of
 * its protocol touches a pipe the fence cannot pass.
 *
 * Plain CommonJS with no imports beyond Node core.
 */
'use strict';
const net = require('node:net');
const path = require('node:path');
const readline = require('node:readline');
const { PassThrough } = require('node:stream');

const connectorId = process.env.HEARTHSCALE_CONNECTOR_ID;
const connectorDir = process.env.HEARTHSCALE_APP_DIR;
const channelName = process.env.HEARTHSCALE_CHANNEL;
const channelDir = process.env.HEARTHSCALE_CHANNEL_DIR;
const channelToken = process.env.HEARTHSCALE_CHANNEL_TOKEN;
if (!connectorId || !connectorDir || !channelName || !channelDir || !channelToken) {
  process.stderr.write('the connector host was started without its environment\n');
  process.exit(64);
}
const channelPath =
  process.platform === 'win32'
    ? `\\\\.\\pipe\\${channelName}`
    : path.join(channelDir, `${channelName}.sock`);

let socket = null;
let nextId = 1;
const pending = new Map();
const handlers = new Map();
const eventHooks = new Map();

function send(message) {
  if (!socket || socket.destroyed) return;
  socket.write(`${JSON.stringify(message)}\n`);
}

function rpc(method, params) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    send({ hs: 'req', id, method, params });
  });
}

function onEvent(name, fn) {
  const set = eventHooks.get(name) ?? new Set();
  set.add(fn);
  eventHooks.set(name, set);
}

function onMessage(line) {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  if (!message || typeof message !== 'object') return;
  if (message.hs === 'res') {
    const waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    if (message.ok) waiter.resolve(message.value);
    else waiter.reject(new Error(message.error || 'the core refused the call'));
    return;
  }
  if (message.hs === 'event') {
    for (const fn of eventHooks.get(message.name) ?? []) fn(message.data);
    return;
  }
  if (message.hs === 'req') {
    const handler = handlers.get(message.method);
    Promise.resolve()
      .then(() => {
        if (!handler) throw new Error(`no method ${message.method}`);
        return handler(message.params);
      })
      .then(
        (value) => send({ hs: 'res', id: message.id, ok: true, value: value ?? null }),
        (e) =>
          send({
            hs: 'res',
            id: message.id,
            ok: false,
            error: e instanceof Error ? e.message : String(e),
          }),
      );
  }
}

// ---- The server's streams ------------------------------------------------

/** What the core writes becomes the server's standard input. */
const stdin = new PassThrough();
onEvent('mcp.in', (data) => {
  stdin.write(`${data.line}\n`);
});

/** What the server writes to its standard output crosses line by line;
 *  a line that is not JSON is the server's own log. */
let outBuffer = '';
const realStderrWrite = process.stderr.write.bind(process.stderr);
function takeOutput(chunk) {
  outBuffer += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
  let cut;
  while ((cut = outBuffer.indexOf('\n')) !== -1) {
    const line = outBuffer.slice(0, cut).trim();
    outBuffer = outBuffer.slice(cut + 1);
    if (!line) continue;
    if (line.startsWith('{')) void rpc('mcp.out', { line }).catch(() => {});
    else realStderrWrite(`${line}\n`);
  }
}

handlers.set('start', async ({ entry, env }) => {
  for (const [key, value] of Object.entries(env ?? {})) process.env[key] = value;
  Object.defineProperty(process, 'stdin', { value: stdin, configurable: true });
  const out = process.stdout;
  Object.defineProperty(out, 'write', {
    value: (chunk, encoding, callback) => {
      takeOutput(chunk);
      const done = typeof encoding === 'function' ? encoding : callback;
      if (typeof done === 'function') done();
      return true;
    },
    configurable: true,
  });
  const file = path.resolve(connectorDir, entry);
  if (!file.startsWith(path.resolve(connectorDir))) throw new Error('the entry leaves the folder');
  await import(require('node:url').pathToFileURL(file).href);
  return null;
});

handlers.set('dispose', async () => {
  setTimeout(() => process.exit(0), 20).unref();
  return null;
});

// ---- The listener ----------------------------------------------------------

const server = net.createServer((conn) => {
  if (socket) {
    conn.destroy();
    return;
  }
  const lines = readline.createInterface({ input: conn });
  let proven = false;
  lines.on('line', (line) => {
    if (!proven) {
      if (line !== channelToken) {
        conn.destroy();
        return;
      }
      proven = true;
      socket = conn;
      return;
    }
    onMessage(line);
  });
  conn.on('close', () => {
    if (socket === conn) process.exit(0);
  });
  conn.on('error', () => {});
});
server.on('error', (e) => {
  process.stderr.write(`the channel could not open: ${e.message}\n`);
  process.exit(65);
});
server.listen(
  process.platform === 'win32'
    ? { path: channelPath, readableAll: true, writableAll: true }
    : { path: channelPath },
  () => process.stdout.write('READY\n'),
);
