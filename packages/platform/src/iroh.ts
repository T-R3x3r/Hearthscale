/**
 * The iroh listener (`docs/PLATFORM.md` §6.5), the mirror of `hearthd`'s
 * `iroh_srv.rs`. The endpoint runs in a worker; this side gates each
 * dialing peer key against the paired surfaces, then wraps every accepted
 * bi-stream as one HTTP connection injected into the same `http.Server`
 * the loopback listener uses. A request's principal comes from the
 * channel it arrived on — the peer key here, the keychain token there —
 * and the route learns only the resolved principal.
 *
 * The same worker dials a remote platform for the desktop's loopback
 * proxy: an outbound bi-stream per proxied socket.
 */
import { createServer, type Server as NetServer, type Socket } from 'node:net';
import { Duplex } from 'node:stream';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import type { Principal } from '@hearthscale/contract';

/** The one thing the listener needs of the HTTP server: to be handed a
 *  socket. `http.Server` and `Http2Server` both satisfy it. */
interface ConnectionSink {
  emit(event: 'connection', socket: Duplex): boolean;
}

/** A tagged socket the identity middleware reads its principal from. */
export interface TaggedDuplex extends Duplex {
  hsPrincipal?: Principal;
}

export interface IrohAddr {
  id: string;
  relayUrl: string | null;
  directAddresses: string[];
}

type WorkerUp =
  | { t: 'ready'; endpointId: string; addr: IrohAddr }
  | { t: 'conn'; connId: number; peerKey: string }
  | { t: 'pair'; pairId: number; peerKey: string; pairingId?: string; label?: string }
  | { t: 'open'; connId: number; streamId: number }
  | { t: 'data'; streamId: number; chunk: Buffer }
  | { t: 'end'; streamId: number }
  | { t: 'closed'; streamId: number }
  | { t: 'fatal'; message: string };

/** What a completed pairing hands back to the dialing surface. */
export interface PairVerdict {
  ok: boolean;
  surfaceId?: string;
}

export interface IrohListenerOptions {
  /** The http.Server accepted iroh streams are injected into. */
  server: ConnectionSink;
  /** The endpoint's stable ed25519 secret, hex — the machine's identity. */
  secretKey: string;
  /** Resolves a dialing peer key to the surface it belongs to, or null. */
  surfaceFor: (peerKey: string) => Principal | null;
  /** Answers a pairing dial: matches the pairing id, confirms the
   *  fingerprint with the platform machine, and returns the verdict. */
  onPair?: (req: { peerKey: string; pairingId?: string; label?: string }) => Promise<PairVerdict>;
  /** The forked worker entry; the embedder resolves it because bundlers
   *  move the file. Defaults to the co-located `host/iroh-endpoint.cjs`. */
  workerPath?: string;
}

/** The worker entry, and the `package.json` beside its `host/` folder
 *  from which the worker's own require resolves `@number0/iroh`. */
function workerOf(workerPath?: string): { path: string; irohFrom: string } {
  const path = workerPath ?? fileURLToPath(new URL('../host/iroh-endpoint.cjs', import.meta.url));
  return { path, irohFrom: join(dirname(path), '..', 'package.json') };
}

export class IrohListener {
  private readonly worker: Worker;
  private ready: Promise<IrohAddr>;
  /** streamId → the injected connection's read side. */
  private readonly streams = new Map<number, TaggedDuplex>();
  private readonly connPrincipals = new Map<number, Principal>();

  constructor(private readonly options: IrohListenerOptions) {
    const worker = workerOf(options.workerPath);
    this.worker = new Worker(worker.path, {
      workerData: { secretKey: options.secretKey, irohFrom: worker.irohFrom },
    });
    let resolveReady!: (addr: IrohAddr) => void;
    let rejectReady!: (e: Error) => void;
    this.ready = new Promise((resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    });
    this.worker.on('message', (msg: WorkerUp) => this.onMessage(msg, resolveReady, rejectReady));
    this.worker.on('error', rejectReady);
  }

  /** The endpoint's dialable address, once bound. */
  address(): Promise<IrohAddr> {
    return this.ready;
  }

  private onMessage(
    msg: WorkerUp,
    resolveReady: (addr: IrohAddr) => void,
    rejectReady: (e: Error) => void,
  ): void {
    switch (msg.t) {
      case 'ready':
        resolveReady(msg.addr);
        return;
      case 'fatal':
        rejectReady(new Error(msg.message));
        return;
      case 'conn': {
        const principal = this.options.surfaceFor(msg.peerKey);
        if (principal) this.connPrincipals.set(msg.connId, principal);
        this.worker.postMessage({ t: 'allow', connId: msg.connId, ok: Boolean(principal) });
        return;
      }
      case 'pair': {
        const onPair = this.options.onPair;
        const handler = onPair
          ? onPair({ peerKey: msg.peerKey, pairingId: msg.pairingId, label: msg.label })
          : Promise.resolve({ ok: false });
        void handler.then((verdict) =>
          this.worker.postMessage({ t: 'pair-result', pairId: msg.pairId, verdict }),
        );
        return;
      }
      case 'open': {
        const principal = this.connPrincipals.get(msg.connId);
        if (!principal) return;
        this.openStream(msg.streamId, principal);
        return;
      }
      case 'data':
        this.streams.get(msg.streamId)?.push(Buffer.from(msg.chunk));
        return;
      case 'end':
        // The peer finished sending. The readable is left open on
        // purpose: every request is length-delimited (headers-only or a
        // Content-Length body), so the parser completes each without a
        // socket FIN, and pushing null here races it and truncates a
        // body. The connection is torn down on `closed`.
        return;
      case 'closed': {
        const duplex = this.streams.get(msg.streamId);
        if (duplex) {
          duplex.destroy();
          this.streams.delete(msg.streamId);
        }
        return;
      }
    }
  }

  /** Builds a Duplex over the worker's stream and injects it as one HTTP
   *  connection carrying the surface's principal. */
  private openStream(streamId: number, principal: Principal): void {
    const worker = this.worker;
    const duplex: TaggedDuplex = new Duplex({
      read() {},
      write(chunk: Buffer, _enc, cb) {
        worker.postMessage({ t: 'send', streamId, chunk });
        cb();
      },
      final(cb) {
        worker.postMessage({ t: 'shutdown', streamId });
        cb();
      },
    });
    duplex.hsPrincipal = principal;
    // The http.Server reads these like any socket: remoteAddress and a
    // no-op setTimeout keep the keep-alive machinery happy.
    Object.assign(duplex, {
      remoteAddress: '127.0.0.1',
      remotePort: 0,
      setTimeout: () => duplex,
      setNoDelay: () => duplex,
      setKeepAlive: () => duplex,
    });
    this.streams.set(streamId, duplex);
    this.options.server.emit('connection', duplex);
  }

  async close(): Promise<void> {
    this.worker.postMessage({ t: 'stop' });
    await new Promise((resolve) => {
      this.worker.once('exit', resolve);
      setTimeout(resolve, 2000);
    });
    await this.worker.terminate();
  }
}

type DialUp =
  | { t: 'ready'; endpointId: string; addr: IrohAddr }
  | { t: 'dialed' }
  | { t: 'dial-failed'; message: string; closeReason?: string }
  | { t: 'pdata'; proxyId: number; chunk: Buffer }
  | { t: 'pend'; proxyId: number }
  | { t: 'pfail'; proxyId: number; message: string; closeReason?: string };

/** A dial that did not reach the peer. `closeReason` carries the peer's
 *  own close code and reason where it sent one, and is null where the
 *  connection never opened; each caller words its own card from it,
 *  because one program's refusal reads nothing like another's. */
export class DialFailed extends Error {
  constructor(
    message: string,
    readonly closeReason: string | null,
  ) {
    super(message);
    this.name = 'DialFailed';
  }
}

export interface IrohDialerOptions {
  /** The surface's own paired ed25519 secret, hex. */
  secretKey: string;
  /** The remote platform's address, from its pairing ticket. */
  remote: IrohAddr;
  /** The ALPN of what is dialed: the platform's for a remote surface,
   *  `hearthd`'s own for a remote engine. */
  alpn: string;
  workerPath?: string;
}

/**
 * The loopback proxy (§6.5): dials a remote platform or a remote engine
 * over iroh and pipes each socket of a local TCP listener through one
 * outbound bi-stream. The HTTP client on this side needs no change — its
 * base URL becomes `http://127.0.0.1:<port>` and every request rides
 * iroh. The endpoint it binds advertises no ALPN and accepts nothing.
 */
export class IrohDialer {
  private readonly worker: Worker;
  private readonly ready: Promise<void>;
  private server: NetServer | null = null;
  private nextProxy = 1;
  private readonly sockets = new Map<number, Socket>();
  private peerClose: string | null = null;

  constructor(private readonly options: IrohDialerOptions) {
    const worker = workerOf(options.workerPath);
    this.worker = new Worker(worker.path, {
      workerData: {
        mode: 'dial',
        secretKey: options.secretKey,
        dialAlpn: options.alpn,
        irohFrom: worker.irohFrom,
      },
    });
    let resolveReady!: () => void;
    let rejectReady!: (e: Error) => void;
    this.ready = new Promise((resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    });
    this.worker.on('message', (msg: DialUp) => this.onMessage(msg, resolveReady, rejectReady));
    this.worker.on('error', rejectReady);
  }

  private onMessage(msg: DialUp, resolveReady: () => void, rejectReady: (e: Error) => void): void {
    switch (msg.t) {
      case 'ready':
        this.worker.postMessage({ t: 'dial', addr: this.options.remote });
        return;
      case 'dialed':
        resolveReady();
        return;
      case 'dial-failed':
        this.peerClose = msg.closeReason ?? null;
        rejectReady(new DialFailed(msg.message, this.peerClose));
        return;
      case 'pdata':
        this.sockets.get(msg.proxyId)?.write(Buffer.from(msg.chunk));
        return;
      case 'pend':
        this.sockets.get(msg.proxyId)?.end();
        return;
      case 'pfail':
        // The stream died, so the proxied socket dies with it and the
        // request on this side fails at once instead of waiting out its
        // own deadline.
        this.peerClose = msg.closeReason ?? null;
        this.sockets.get(msg.proxyId)?.destroy();
        return;
    }
  }

  /** The peer's own close code and reason from the last dial or stream
   *  that died, or null while nothing has closed. */
  closeReason(): string | null {
    return this.peerClose;
  }

  /** Binds the local proxy and returns its `127.0.0.1:<port>` base URL. */
  async listen(): Promise<string> {
    await this.ready;
    const server = createServer((socket) => this.bridge(socket));
    this.server = server;
    const port = await new Promise<number>((resolve, reject) => {
      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        resolve(typeof address === 'object' && address ? address.port : 0);
      });
    });
    return `http://127.0.0.1:${port}`;
  }

  private bridge(socket: Socket): void {
    const proxyId = this.nextProxy++;
    this.sockets.set(proxyId, socket);
    let opened = false;
    socket.on('data', (chunk: Buffer) => {
      this.worker.postMessage({ t: 'psend', proxyId, chunk, open: !opened });
      opened = true;
    });
    socket.on('end', () => this.worker.postMessage({ t: 'pshutdown', proxyId }));
    socket.on('close', () => this.sockets.delete(proxyId));
    socket.on('error', () => this.sockets.delete(proxyId));
  }

  async close(): Promise<void> {
    this.server?.close();
    for (const socket of this.sockets.values()) socket.destroy();
    this.worker.postMessage({ t: 'stop' });
    await new Promise((resolve) => {
      this.worker.once('exit', resolve);
      setTimeout(resolve, 2000);
    });
    await this.worker.terminate();
  }
}
