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
 * Plain CommonJS with no imports beyond Node core and the channel beside
 * it.
 */
'use strict';
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { open } = require('./channel.cjs');

const connectorId = process.env.HEARTHSCALE_APP_ID;
const connectorDir = process.env.HEARTHSCALE_APP_DIR;
const channelName = process.env.HEARTHSCALE_CHANNEL;
const channelDir = process.env.HEARTHSCALE_CHANNEL_DIR;
const channelToken = process.env.HEARTHSCALE_CHANNEL_TOKEN;
if (!connectorId || !connectorDir || !channelName || !channelDir || !channelToken) {
  process.stderr.write('the connector host was started without its environment\n');
  process.exit(64);
}

const { rpc, onEvent, handlers } = open({
  name: channelName,
  dir: channelDir,
  token: channelToken,
  callOf: () => undefined,
});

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
  const inside = path.relative(connectorDir, file);
  if (inside === '..' || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside)) {
    throw new Error('the entry leaves the folder');
  }
  await import(require('node:url').pathToFileURL(file).href);
  return null;
});

handlers.set('dispose', async () => {
  setTimeout(() => process.exit(0), 20).unref();
  return null;
});
