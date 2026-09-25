/**
 * The per-app relay: every byte an app's backend sends out goes through
 * here, against the hosts its manifest names and the hosts the person
 * added. A target is resolved before it is dialled and refused when it
 * lands on a loopback, link-local or private address, unless the manifest
 * names that host, which is its own consent fact. `net.fetch` is one
 * request with the result whole; `net.connect` is a TCP or TLS stream,
 * `net.startTls` an upgrade of the same socket after the app's protocol
 * exchange. No protocol parser lives here. One local log line names each
 * handle by its id, destination and local port.
 */
import { lookup } from 'node:dns/promises';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { connect as netConnect, type Socket } from 'node:net';
import { connect as tlsConnect, type TLSSocket } from 'node:tls';
import type { ChannelEvent, FetchAnswer, FetchParams } from '@hearthscale/contract';
import type { LocalLog } from '../boot/log.ts';

/** The most a fetched body may hold. */
const FETCH_BODY_MAX = 32 * 1024 * 1024;
/** How many redirects one fetch follows. */
const REDIRECTS_MAX = 5;
/** Bytes queued for a host before reads pause. */
const QUEUE_MAX = 4 * 1024 * 1024;

interface Handle {
  id: string;
  app: string;
  instance: string;
  host: string;
  socket: Socket | TLSSocket;
  state: 'plain' | 'tls' | 'upgrading';
  queued: number;
  emit: (event: ChannelEvent) => void;
  closed: boolean;
}

/** Whether an address is loopback, link-local or private. */
function isPrivateAddress(address: string): boolean {
  if (address.includes(':')) {
    const lower = address.toLowerCase();
    return (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:192.168.') ||
      lower.startsWith('::ffff:169.254.')
    );
  }
  const [a, b] = address.split('.').map(Number);
  return (
    a === 127 ||
    a === 10 ||
    a === 0 ||
    (a === 172 && b! >= 16 && b! <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b! >= 64 && b! <= 127)
  );
}

/** Whether one allowlist entry, `host[:port]` or `*.domain[:port]`,
 *  covers a host and port. */
function covers(entry: string, host: string, port: number): boolean {
  const at = entry.lastIndexOf(':');
  const entryHost = at === -1 ? entry : entry.slice(0, at);
  const entryPort = at === -1 ? null : Number(entry.slice(at + 1));
  if (entryPort !== null && entryPort !== port) return false;
  const h = host.toLowerCase();
  const e = entryHost.toLowerCase();
  if (e.startsWith('*.')) return h.endsWith(e.slice(1)) && h.length > e.length - 1;
  return h === e;
}

/** Whether the allowlist names the host literally, port aside. */
function named(host: string, allow: string[]): boolean {
  const h = host.toLowerCase();
  return allow.some((entry) => entry.replace(/:\d+$/, '').toLowerCase() === h);
}

export class Relay {
  private readonly handles = new Map<string, Handle>();
  private next = 1;

  constructor(private readonly log: LocalLog) {}

  /** The reason a host is refused for an app, or null. */
  private refusal(host: string, port: number, allow: string[]): string | null {
    if (!allow.some((entry) => covers(entry, host, port))) {
      return `${host}:${port} is not a host this app may reach`;
    }
    return null;
  }

  /** Resolves a host and refuses a private or loopback target, unless
   *  the allowlist names that host itself. */
  private async resolve(
    host: string,
    allow: string[],
  ): Promise<{ address: string; family: 4 | 6 }> {
    const found = await lookup(host).catch((e: unknown) => {
      throw new Error(`${host} does not resolve: ${e instanceof Error ? e.message : String(e)}`);
    });
    if (isPrivateAddress(found.address) && !named(host, allow)) {
      throw new Error(`${host} resolves to a private address, which this app may not reach`);
    }
    return { address: found.address, family: found.family as 4 | 6 };
  }

  /** One HTTP request, executed here with the resolved address pinned,
   *  redirects followed with the same checks, the body whole. */
  async fetch(app: string, allow: string[], params: FetchParams): Promise<FetchAnswer> {
    let url: URL;
    try {
      url = new URL(params.url);
    } catch {
      throw new Error(`${params.url} is not a URL`);
    }
    let method = (params.method ?? 'GET').toUpperCase();
    let body = params.body === undefined ? null : Buffer.from(params.body, 'base64');
    const headers: Record<string, string> = { ...(params.headers ?? {}) };
    for (let hop = 0; ; hop++) {
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error(`${url.href} is not an http(s) URL`);
      }
      const port = url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80;
      const refused = this.refusal(url.hostname, port, allow);
      if (refused) throw new Error(refused);
      const { address, family } = await this.resolve(url.hostname, allow);
      const answer = await new Promise<{
        status: number;
        headers: Record<string, string>;
        body: Buffer;
      }>((resolve, reject) => {
        const request = url.protocol === 'https:' ? httpsRequest : httpRequest;
        const req = request(
          {
            host: url.hostname,
            port,
            path: `${url.pathname}${url.search}`,
            method,
            headers,
            servername: url.hostname,
            lookup: (_host, options, callback) => {
              const opts = options as { all?: boolean };
              if (opts.all)
                (callback as (e: null, a: { address: string; family: number }[]) => void)(null, [
                  { address, family },
                ]);
              else (callback as (e: null, a: string, f: number) => void)(null, address, family);
            },
          },
          (res) => {
            const chunks: Buffer[] = [];
            let size = 0;
            res.on('data', (chunk: Buffer) => {
              size += chunk.length;
              if (size > FETCH_BODY_MAX) {
                req.destroy(new Error(`the response is larger than ${FETCH_BODY_MAX} bytes`));
                return;
              }
              chunks.push(chunk);
            });
            res.on('end', () => {
              const flat: Record<string, string> = {};
              for (const [key, value] of Object.entries(res.headers)) {
                if (typeof value === 'string') flat[key] = value;
                else if (Array.isArray(value)) flat[key] = value.join(', ');
              }
              resolve({ status: res.statusCode ?? 0, headers: flat, body: Buffer.concat(chunks) });
            });
            res.on('error', reject);
          },
        );
        req.on('error', reject);
        if (body) req.write(body);
        req.end();
      });
      const location = answer.headers.location;
      if (location && [301, 302, 303, 307, 308].includes(answer.status) && hop < REDIRECTS_MAX) {
        url = new URL(location, url);
        if (
          answer.status === 303 ||
          ((answer.status === 301 || answer.status === 302) && method === 'POST')
        ) {
          method = 'GET';
          body = null;
        }
        continue;
      }
      void this.log.write(`app:${app}`, 'info', `relay fetch ${url.host} ${answer.status}`);
      return {
        status: answer.status,
        headers: answer.headers,
        body: answer.body.toString('base64'),
      };
    }
  }

  /** A TCP or TLS stream to a host in the allowlist, owned by the
   *  environment instance that opened it. */
  async connect(
    owner: { app: string; instance: string },
    allow: string[],
    target: { host: string; port: number; tls: boolean },
    emit: (event: ChannelEvent) => void,
  ): Promise<{ conn: string; state: 'plain' | 'tls' }> {
    const refused = this.refusal(target.host, target.port, allow);
    if (refused) throw new Error(refused);
    const { address, family } = await this.resolve(target.host, allow);
    const id = `c${this.next++}`;
    const failed = (e: Error) => new Error(`${target.host}:${target.port}: ${e.message}`);
    // The plain socket dials the pinned address; a TLS stream wraps it
    // and verifies the certificate against the name the app named.
    const plain = await new Promise<Socket>((resolve, reject) => {
      const onError = (e: Error) => reject(failed(e));
      const s = netConnect({ host: address, port: target.port, family }, () => {
        s.off('error', onError);
        resolve(s);
      });
      s.once('error', onError);
    });
    let socket: Socket | TLSSocket = plain;
    if (target.tls) {
      socket = await new Promise<TLSSocket>((resolve, reject) => {
        const onError = (e: Error) => {
          plain.destroy();
          reject(failed(e));
        };
        const s = tlsConnect({ socket: plain, servername: target.host }, () => {
          s.off('error', onError);
          resolve(s);
        });
        s.once('error', onError);
      });
    }
    const state: 'plain' | 'tls' = target.tls ? 'tls' : 'plain';
    const handle: Handle = {
      id,
      app: owner.app,
      instance: owner.instance,
      host: `${target.host}:${target.port}`,
      socket,
      state,
      queued: 0,
      emit,
      closed: false,
    };
    this.handles.set(id, handle);
    this.attach(handle);
    void this.log.write(
      `app:${owner.app}`,
      'info',
      `relay ${id} ${handle.host} local ${plain.localPort} ${state}`,
    );
    return { conn: id, state };
  }

  /** Wires a socket's events to the host. Reads pause while the host
   *  has more queued than the bound; a write's answer drains them. */
  private attach(handle: Handle): void {
    const { socket } = handle;
    socket.on('data', (chunk: Buffer) => {
      if (handle.state === 'upgrading') return;
      handle.queued += chunk.length;
      handle.emit({ name: 'net.data', data: { conn: handle.id, bytes: chunk.toString('base64') } });
      if (handle.queued > QUEUE_MAX) socket.pause();
    });
    socket.on('end', () => handle.emit({ name: 'net.end', data: { conn: handle.id } }));
    socket.on('error', (e: NodeJS.ErrnoException) =>
      handle.emit({
        name: 'net.error',
        data: { conn: handle.id, code: e.code ?? 'ERROR', message: e.message },
      }),
    );
    socket.on('close', () => this.ended(handle));
  }

  private ended(handle: Handle): void {
    if (handle.closed) return;
    handle.closed = true;
    this.handles.delete(handle.id);
    handle.emit({ name: 'net.closed', data: { conn: handle.id } });
    void this.log.write(`app:${handle.app}`, 'info', `relay ${handle.id} closed`);
  }

  private own(id: string, instance: string): Handle {
    const handle = this.handles.get(id);
    if (!handle || handle.instance !== instance) throw new Error(`no connection ${id}`);
    return handle;
  }

  /** Upgrades a plain socket to TLS in place: prior writes drained, plain
   *  delivery paused, the same socket wrapped, verified against the
   *  original host name. A failure closes the socket. */
  async startTls(id: string, instance: string): Promise<{ conn: string; state: 'tls' }> {
    const handle = this.own(id, instance);
    if (handle.state !== 'plain') throw new Error(`${id} is not a plain connection`);
    handle.state = 'upgrading';
    const plain = handle.socket;
    plain.removeAllListeners('data');
    plain.removeAllListeners('end');
    plain.removeAllListeners('error');
    plain.removeAllListeners('close');
    const host = handle.host.slice(0, handle.host.lastIndexOf(':'));
    try {
      const secure = await new Promise<TLSSocket>((resolve, reject) => {
        const s = tlsConnect({ socket: plain, servername: host }, () => {
          s.off('error', reject);
          resolve(s);
        });
        s.once('error', reject);
      });
      handle.socket = secure;
      handle.state = 'tls';
      this.attach(handle);
      void this.log.write(
        `app:${handle.app}`,
        'info',
        `relay ${id} ${handle.host} upgraded to tls`,
      );
      return { conn: id, state: 'tls' };
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      handle.emit({ name: 'net.error', data: { conn: id, code: 'TLS', message } });
      plain.destroy();
      this.ended(handle);
      throw new Error(`the TLS upgrade of ${id} failed: ${message}`);
    }
  }

  /** One write, answered once the socket took the bytes. */
  async write(id: string, instance: string, bytes: Buffer): Promise<void> {
    const handle = this.own(id, instance);
    if (handle.state === 'upgrading') throw new Error(`${id} is upgrading to TLS`);
    await new Promise<void>((resolve, reject) => {
      handle.socket.write(bytes, (e) => (e ? reject(e) : resolve()));
    });
  }

  /** The host took the queued bytes; reads resume. */
  drained(id: string, instance: string, bytes: number): void {
    const handle = this.handles.get(id);
    if (!handle || handle.instance !== instance) return;
    handle.queued = Math.max(0, handle.queued - bytes);
    if (handle.queued <= QUEUE_MAX / 2) handle.socket.resume();
  }

  async close(id: string, instance: string): Promise<void> {
    const handle = this.handles.get(id);
    if (!handle || handle.instance !== instance) return;
    handle.socket.destroy();
    this.ended(handle);
  }

  /** Every handle an environment instance holds ends with it. */
  closeAll(instance: string): void {
    for (const handle of [...this.handles.values()]) {
      if (handle.instance !== instance) continue;
      handle.socket.destroy();
      this.ended(handle);
    }
  }
}
