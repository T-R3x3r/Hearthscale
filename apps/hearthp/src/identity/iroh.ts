/**
 * The iroh dialer: reaches a paired Server by its endpoint id and pipes
 * each socket of a local loopback listener through one outbound
 * bi-stream, so the HTTP client on this side needs no change. The
 * endpoint runs in a worker, because the binding hands byte payloads as
 * arrays and a 2 MB read costs tens of megabytes of heap; every frame is
 * capped at 64 KB in both directions. The endpoint it binds advertises
 * no ALPN and accepts nothing.
 */
import { createServer, type Server as NetServer, type Socket } from 'node:net';
import { dirname, join } from 'node:path';
import { Worker } from 'node:worker_threads';

interface IrohAddr {
  id: string;
  relayUrl: string | null;
  directAddresses: string[];
}

type DialUp =
  | { t: 'ready' }
  | { t: 'dialed' }
  | { t: 'dial-failed'; message: string; closeReason?: string }
  | { t: 'pdata'; proxyId: number; chunk: Buffer }
  | { t: 'pend'; proxyId: number }
  | { t: 'pfail'; proxyId: number; message: string; closeReason?: string }
  | { t: 'fatal'; message: string };

/** A dial that did not reach the peer. `closeReason` carries the peer's
 *  own close code and reason where it sent one, and is null where the
 *  connection never opened. */
export class DialFailed extends Error {
  constructor(
    message: string,
    readonly closeReason: string | null,
  ) {
    super(message);
    this.name = 'DialFailed';
  }
}

/** One paired Server's dialer as the registry holds it. A completed dial
 *  is not an approved dial, so the handle carries the peer's close reason
 *  beside the proxy's URL, and closing it unbinds the endpoint. */
export interface EngineDial {
  baseUrl: string;
  closeReason(): string | null;
  close(): Promise<void>;
}

interface IrohDialerOptions {
  /** This machine's iroh secret, hex. */
  secretKey: string;
  /** The remote Server's address: its endpoint id, which the relay
   *  resolves through iroh's own discovery. */
  remote: IrohAddr;
  /** The ALPN of what is dialled: hearthd's own. */
  alpn: string;
  /** The worker entry, `host/iroh-endpoint.cjs` beside the bundle. */
  workerPath: string;
}

export class IrohDialer implements EngineDial {
  private readonly worker: Worker;
  private readonly ready: Promise<void>;
  private server: NetServer | null = null;
  private nextProxy = 1;
  private readonly sockets = new Map<number, Socket>();
  private peerClose: string | null = null;
  baseUrl = '';

  constructor(private readonly options: IrohDialerOptions) {
    this.worker = new Worker(options.workerPath, {
      workerData: {
        secretKey: options.secretKey,
        dialAlpn: options.alpn,
        // The worker's own require resolves the binding from the package
        // above the host folder.
        irohFrom: join(dirname(options.workerPath), '..', 'package.json'),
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
      case 'fatal':
        rejectReady(new Error(msg.message));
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

  /** Binds the local proxy and sets `baseUrl` to its loopback address. A
   *  dial that fails ends the worker and its endpoint. */
  async listen(): Promise<this> {
    try {
      await this.ready;
    } catch (e) {
      await this.close();
      throw e;
    }
    const server = createServer((socket) => this.bridge(socket));
    this.server = server;
    const port = await new Promise<number>((resolve, reject) => {
      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        resolve(typeof address === 'object' && address ? address.port : 0);
      });
    });
    this.baseUrl = `http://127.0.0.1:${port}`;
    return this;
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
      setTimeout(resolve, 2000).unref();
    });
    await this.worker.terminate();
  }
}
