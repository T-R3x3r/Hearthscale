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
 *
 * Dialing (the loopback proxy): the same worker, `mode:'dial'`, connects
 * to a remote platform or a remote engine and pipes each proxied socket
 * through an outbound bi-stream — the mirror of the accept path. It
 * advertises no ALPN and accepts nothing; what it dials is named in
 * `dialAlpn`.
 *   down: { t:'dial', addr } · { t:'psend', proxyId, chunk } · { t:'pshutdown', proxyId }
 *   up:   { t:'dialed' } · { t:'dial-failed', message, closeReason? }
 *         · { t:'pdata', proxyId, chunk } · { t:'pend', proxyId }
 *         · { t:'pfail', proxyId, message, closeReason? }
 * The main thread assigns proxyId and opens one bi-stream per socket via
 * a `psend` with `open:true`. `closeReason` is the peer's own close code
 * and reason, which is what tells a machine that refused this computer
 * from one that never answered.
 */
const { parentPort, workerData } = require('node:worker_threads');
const { createRequire } = require('node:module');

const req = createRequire(workerData.irohFrom);
const iroh = req('@number0/iroh');

const ALPN = Array.from(Buffer.from('hearthscale/1'));
/** The pairing ALPN is ungated: an unpaired surface dials it once to
 *  present its key, and the platform confirms the fingerprint by hand. */
const PAIR_ALPN = Array.from(Buffer.from('hearthscale-pair/1'));
/** A dialer talks the ALPN of what it dials — the platform for a remote
 *  surface, `hearthd`'s own for a remote engine — and states it. */
const DIALING = workerData.mode === 'dial';
if (DIALING && !workerData.dialAlpn) throw new Error('a dialer states the ALPN it dials');
const DIAL_ALPN = DIALING ? Array.from(Buffer.from(workerData.dialAlpn)) : null;
const FRAME = 64 * 1024;

const sameAlpn = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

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
  // A dial-mode endpoint advertises nothing, so neither the platform ALPN
  // nor the pairing ALPN is published for it and the accept loop below is
  // unreachable from it. What is bound is a dialer.
  builder.alpns(DIALING ? [] : [ALPN, PAIR_ALPN]);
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

  // A dialer never accepts; it waits for `dial` and proxies sockets out.
  if (DIALING) return;

  for (;;) {
    const incoming = await endpoint.acceptNext().catch(() => null);
    if (!incoming) {
      if (endpoint.isClosed()) return;
      continue;
    }
    void handleIncoming(incoming);
  }
}

/** The outbound connection for the loopback proxy, and its live streams. */
let dialConn = null;
const proxyStreams = new Map();

/** The peer's own close code and reason, once the connection carries
 *  one. A handshake completes before the far side decides, so this is
 *  what separates a machine that refused this computer from one that was
 *  never reached. */
function peerClose() {
  const reason = dialConn ? dialConn.closeReason() : null;
  return reason ? { closeReason: reason } : {};
}

const told = (e) => (e instanceof Error ? e.message : String(e));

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

async function handleIncoming(incoming) {
  let connection;
  let alpn;
  try {
    const accepting = await incoming.accept();
    alpn = await accepting.alpn();
    connection = await accepting.connect();
  } catch {
    return;
  }
  const peerKey = connection.remoteId().toString();
  if (sameAlpn(alpn, PAIR_ALPN)) {
    await handlePairing(connection, peerKey);
    return;
  }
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

/** One pairing exchange over the ungated pairing ALPN: the surface sends
 *  a JSON line naming the pairing id it was handed; the platform confirms
 *  the peer-key fingerprint by hand and writes back the verdict. */
async function handlePairing(connection, peerKey) {
  let bi;
  try {
    bi = await connection.acceptBi();
  } catch {
    return;
  }
  const raw = await bi.recv.readToEnd(4096).catch(() => null);
  let request = {};
  try {
    request = JSON.parse(Buffer.from(raw ?? []).toString('utf8'));
  } catch {
    request = {};
  }
  const verdict = await new Promise((resolve) => {
    const pairId = nextConn++;
    pendingConns.set(pairId, resolve);
    post({ t: 'pair', pairId, peerKey, pairingId: request.pairingId, label: request.label });
  });
  await bi.send.writeAll(Array.from(Buffer.from(JSON.stringify(verdict)))).catch(() => {});
  await bi.send.finish().catch(() => {});
  setTimeout(() => connection.close(0n, []), 500);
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
  if (msg.t === 'pair-result') {
    pendingConns.get(msg.pairId)?.(msg.verdict);
    pendingConns.delete(msg.pairId);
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
  if (msg.t === 'dial') {
    await dial(msg.addr);
    return;
  }
  if (msg.t === 'psend') {
    let s = proxyStreams.get(msg.proxyId);
    if (!s && msg.open && dialConn) {
      // First bytes of a proxied socket open its outbound bi-stream.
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

function dropStream(streamId) {
  if (streams.delete(streamId)) post({ t: 'closed', streamId });
}

main().catch((e) => {
  post({ t: 'fatal', message: e instanceof Error ? e.message : String(e) });
  process.exit(1);
});
