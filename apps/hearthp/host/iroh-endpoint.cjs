'use strict';
/**
 * The iroh dialer's endpoint, in its own worker: the N-API binding hands
 * byte payloads as `Array<number>`, ~74 MB of heap per 2 MB, so the
 * endpoint lives off the main thread and every frame is capped at 64 KB
 * in both directions. The worker dials one remote and pipes each proxied
 * socket the main thread names through one outbound bi-stream. It
 * advertises no ALPN and accepts nothing; what it dials is `dialAlpn`.
 *
 * Down (main → worker):
 *   { t:'dial', addr }                       connect to the remote
 *   { t:'psend', proxyId, chunk, open }      bytes of a proxied socket; `open` starts its stream
 *   { t:'pshutdown', proxyId }               the socket finished sending
 *   { t:'stop' }                             close the endpoint
 * Up (worker → main):
 *   { t:'ready' }                            the endpoint is bound
 *   { t:'dialed' } · { t:'dial-failed', message, closeReason? }
 *   { t:'pdata', proxyId, chunk } · { t:'pend', proxyId }
 *   { t:'pfail', proxyId, message, closeReason? }
 *   { t:'fatal', message }
 * `closeReason` is the peer's own close code and reason, which is what
 * tells a machine that refused this computer from one that never
 * answered.
 */
const { parentPort, workerData } = require('node:worker_threads');
const { createRequire } = require('node:module');

const req = createRequire(workerData.irohFrom);
const iroh = req('@number0/iroh');

if (!workerData.dialAlpn) throw new Error('a dialer states the ALPN it dials');
const DIAL_ALPN = Array.from(Buffer.from(workerData.dialAlpn));
const FRAME = 64 * 1024;

const post = (msg) => parentPort.postMessage(msg);
const told = (e) => (e instanceof Error ? e.message : String(e));

let endpoint = null;
let dialConn = null;
/** proxyId → { send, recv } */
const proxyStreams = new Map();

/** The peer's own close code and reason, once the connection carries
 *  one. A handshake completes before the far side decides, so this is
 *  what separates a machine that refused this computer from one that was
 *  never reached. */
function peerClose() {
  const reason = dialConn ? dialConn.closeReason() : null;
  return reason ? { closeReason: reason } : {};
}

async function main() {
  const builder = iroh.Endpoint.builder();
  iroh.presetN0(builder);
  builder.secretKey(Array.from(Buffer.from(workerData.secretKey, 'hex')));
  builder.alpns([]);
  endpoint = await builder.bind();
  await endpoint.online().catch(() => {});
  post({ t: 'ready' });
}

async function dial(addrData) {
  try {
    const addr = new iroh.EndpointAddr(
      iroh.EndpointId.fromString(addrData.id),
      addrData.relayUrl ?? null,
      addrData.directAddresses ?? [],
    );
    dialConn = await endpoint.connect(addr, DIAL_ALPN);
    post({ t: 'dialed' });
  } catch (e) {
    post({ t: 'dial-failed', message: told(e), ...peerClose() });
  }
}

/** Reads one proxied stream to its end, forwarding 64 KB frames. A 64 KB
 *  frame structured-clones cheaply; transferring the pooled buffer
 *  behind `Buffer.from(array)` throws and drops the frame. */
async function proxyPump(proxyId, recv) {
  for (;;) {
    let chunk;
    try {
      chunk = await recv.read(FRAME);
    } catch (e) {
      post({ t: 'pfail', proxyId, message: told(e), ...peerClose() });
      return;
    }
    if (chunk === null || chunk.length === 0) break;
    post({ t: 'pdata', proxyId, chunk: Buffer.from(chunk) });
  }
  post({ t: 'pend', proxyId });
}

parentPort.on('message', (msg) => void onMessage(msg));

async function onMessage(msg) {
  if (msg.t === 'dial') {
    await dial(msg.addr);
    return;
  }
  if (msg.t === 'psend') {
    let s = proxyStreams.get(msg.proxyId);
    if (!s && msg.open && dialConn) {
      try {
        const bi = await dialConn.openBi();
        s = { send: bi.send, recv: bi.recv };
        proxyStreams.set(msg.proxyId, s);
        void proxyPump(msg.proxyId, bi.recv);
      } catch (e) {
        post({ t: 'pfail', proxyId: msg.proxyId, message: told(e), ...peerClose() });
        return;
      }
    }
    if (!s) return;
    try {
      await s.send.writeAll(Array.from(Buffer.from(msg.chunk)));
    } catch (e) {
      proxyStreams.delete(msg.proxyId);
      post({ t: 'pfail', proxyId: msg.proxyId, message: told(e), ...peerClose() });
    }
    return;
  }
  if (msg.t === 'pshutdown') {
    const s = proxyStreams.get(msg.proxyId);
    if (s) await s.send.finish().catch(() => {});
    return;
  }
  if (msg.t === 'stop') {
    if (endpoint) await endpoint.close().catch(() => {});
    process.exit(0);
  }
}

main().catch((e) => {
  post({ t: 'fatal', message: told(e) });
  process.exit(1);
});
