'use strict';
/**
 * The iroh endpoint, in its own worker (`docs/PLATFORM.md` §6.5). The
 * N-API binding hands byte payloads as `Array<number>`, ~74 MB of heap
 * per 2 MB, so the endpoint lives off the main thread and every frame is
 * capped at 64 KB in both directions. The worker speaks a tiny message
 * protocol to the main thread; the main thread bridges each accepted
 * bi-stream to one injected HTTP connection.
 *
 * Up (worker → main):
 *   { t:'ready', endpointId, addr }        the bound endpoint's ticket data
 *   { t:'conn', connId, peerKey }          a peer dialed; main allows or refuses
 *   { t:'open', connId, streamId }         a new bi-stream = one HTTP connection
 *   { t:'data', streamId, chunk }          bytes read from the stream (Buffer)
 *   { t:'end', streamId }                  the peer finished sending
 *   { t:'closed', streamId }               the stream is gone
 * Down (main → worker):
 *   { t:'allow', connId, ok }              the peer-key gate's verdict
 *   { t:'send', streamId, chunk }          bytes to write back (Buffer)
 *   { t:'shutdown', streamId }             finish and drop the stream
 *   { t:'stop' }                           close the endpoint
 */
const { parentPort, workerData } = require('node:worker_threads');
const { createRequire } = require('node:module');

const req = createRequire(workerData.irohFrom);
const iroh = req('@number0/iroh');

const ALPN = Array.from(Buffer.from('hearthscale/1'));
const FRAME = 64 * 1024;

let endpoint = null;
let nextConn = 1;
let nextStream = 1;
/** streamId → { bi, send, recv } */
const streams = new Map();
/** connId → resolve(ok) */
const pendingConns = new Map();

const post = (msg, transfer) => parentPort.postMessage(msg, transfer);

async function main() {
  const builder = iroh.Endpoint.builder();
  iroh.presetN0(builder);
  builder.secretKey(Array.from(Buffer.from(workerData.secretKey, 'hex')));
  builder.alpns([ALPN]);
  endpoint = await builder.bind();
  await endpoint.online().catch(() => {});
  const addr = endpoint.addr();
  post({
    t: 'ready',
    endpointId: endpoint.id().toString(),
    addr: {
      id: addr.id().toString(),
      relayUrl: addr.relayUrl(),
      directAddresses: addr.directAddresses(),
    },
  });

  for (;;) {
    const incoming = await endpoint.acceptNext().catch(() => null);
    if (!incoming) {
      if (endpoint.isClosed()) return;
      continue;
    }
    void handleIncoming(incoming);
  }
}

async function handleIncoming(incoming) {
  let connection;
  try {
    const accepting = await incoming.accept();
    connection = await accepting.connect();
  } catch {
    return;
  }
  const peerKey = connection.remoteId().toString();
  const connId = nextConn++;
  const ok = await new Promise((resolve) => {
    pendingConns.set(connId, resolve);
    post({ t: 'conn', connId, peerKey });
  });
  if (!ok) {
    connection.close(0n, Array.from(Buffer.from('unpaired')));
    return;
  }
  for (;;) {
    let bi;
    try {
      bi = await connection.acceptBi();
    } catch {
      return;
    }
    const streamId = nextStream++;
    streams.set(streamId, { send: bi.send, recv: bi.recv });
    post({ t: 'open', connId, streamId });
    void pump(streamId, bi.recv);
  }
}

/** Reads a bi-stream to its end, forwarding 64 KB frames. */
async function pump(streamId, recv) {
  for (;;) {
    let chunk;
    try {
      chunk = await recv.read(FRAME);
    } catch {
      break;
    }
    if (chunk === null || chunk.length === 0) break;
    // A 64 KB frame structured-clones cheaply; transferring the pooled
    // buffer behind `Buffer.from(array)` throws and drops the frame.
    post({ t: 'data', streamId, chunk: Buffer.from(chunk) });
  }
  post({ t: 'end', streamId });
}

parentPort.on('message', (msg) => void onMessage(msg));

async function onMessage(msg) {
  if (msg.t === 'allow') {
    pendingConns.get(msg.connId)?.(msg.ok);
    pendingConns.delete(msg.connId);
    return;
  }
  if (msg.t === 'send') {
    const s = streams.get(msg.streamId);
    if (!s) return;
    const bytes = Array.from(Buffer.from(msg.chunk));
    try {
      await s.send.writeAll(bytes);
    } catch {
      dropStream(msg.streamId);
    }
    return;
  }
  if (msg.t === 'shutdown') {
    const s = streams.get(msg.streamId);
    if (s) await s.send.finish().catch(() => {});
    dropStream(msg.streamId);
    return;
  }
  if (msg.t === 'stop') {
    if (endpoint) await endpoint.close().catch(() => {});
    process.exit(0);
  }
}

function dropStream(streamId) {
  if (streams.delete(streamId)) post({ t: 'closed', streamId });
}

main().catch((e) => {
  post({ t: 'fatal', message: e instanceof Error ? e.message : String(e) });
  process.exit(1);
});
