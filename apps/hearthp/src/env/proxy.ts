/**
 * The fence's own network proxy: one HTTP proxy and one SOCKS5 proxy on
 * loopback, the only way out of the fence. Every fenced process gets a
 * credential of its own when it starts, bound to the hosts its policy
 * names then; nothing another process does changes them. A request goes
 * through only to a host its credential's hosts cover, at the address the
 * name resolved to when it was checked, and a host it was refused is kept
 * for the process, as a violation. A host a review allowed is covered but
 * not named, so a private address stays closed through it. A credential
 * is dropped when its process ends.
 */
import { randomBytes } from 'node:crypto';
import type { LookupAddress, LookupOptions, lookup } from 'node:dns';
import { connect, createServer, type AddressInfo, type Server as NetServer } from 'node:net';
import { RequestError, Server as HttpProxy } from 'proxy-chain';
import { Socks5Server } from '@pondwader/socks5-server';
import { PrivateAddress, allows, refusedAddress, resolveAllowed } from './hosts.ts';

interface Pass {
  password: string;
  /** Every host the process reaches. */
  hosts: string[];
  /** The hosts a private address is reached through when they name it. */
  named: string[];
  refused: Set<string>;
}

/** One process's way out: the proxy addresses with its credential in
 *  them, the hosts it was refused, and the end of its credential. */
interface ProxyPass {
  http: string;
  socks: string;
  refused(): string[];
  close(): void;
}

type LookupCallback = (
  error: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number,
) => void;

export class FenceProxy {
  private readonly passes = new Map<string, Pass>();
  private http: HttpProxy | null = null;
  private socks: Socks5Server | null = null;
  private socksServer: NetServer | null = null;
  private httpPort = 0;
  private socksPort = 0;

  /** The ports the proxies listen on, once started. */
  get ports(): { http: number; socks: number } {
    return { http: this.httpPort, socks: this.socksPort };
  }

  /** Starts both proxies on the first two free ports of `range`; a 0 in
   *  it lets the system choose. */
  async start(range: number[]): Promise<void> {
    const free = [...range];
    this.http = new HttpProxy({
      host: '127.0.0.1',
      port: 0,
      prepareRequestFunction: ({ username, password, hostname, port }) => {
        const pass = this.passes.get(username);
        if (!pass || pass.password !== password) {
          return { requestAuthentication: true, failMsg: 'This proxy serves fenced commands.' };
        }
        // A URL writes an IPv6 address in brackets. An address given as one
        // is never looked up, so its check is here.
        const host = hostname.startsWith('[') ? hostname.slice(1, -1) : hostname;
        if (!allows(pass.hosts, host, port) || refusedAddress(host, pass.named)) {
          pass.refused.add(host);
          throw new RequestError(`${hostname}:${port} is not a host this command may reach`, 403);
        }
        return { dnsLookup: pinned(pass) as unknown as typeof lookup };
      },
    });
    this.httpPort = await listenOn(free, async (port) => {
      this.http!.port = port;
      await this.http!.listen();
      return (this.http!.server.address() as AddressInfo).port;
    });
    this.socks = new Socks5Server();
    this.socks.setAuthHandler((connection, accept, deny) => {
      const pass = this.passes.get(connection.username);
      if (pass && pass.password === connection.password) accept();
      else deny();
    });
    this.socks.setRulesetValidator(async (connection) => {
      const pass = this.passes.get(connection.username ?? '');
      if (!pass) return false;
      const host = connection.destAddress;
      if (!allows(pass.hosts, host, connection.destPort)) {
        pass.refused.add(host);
        return false;
      }
      try {
        connection.metadata = await resolveAllowed(host, pass.named);
        return true;
      } catch (e) {
        if (e instanceof PrivateAddress) pass.refused.add(host);
        return false;
      }
    });
    this.socks.setConnectionHandler((connection, sendStatus) => {
      const { address } = connection.metadata as { address: string };
      const out = connect(connection.destPort, address);
      out.once('connect', () => {
        sendStatus('REQUEST_GRANTED');
        connection.socket.pipe(out).pipe(connection.socket);
      });
      out.once('error', () => {
        sendStatus('HOST_UNREACHABLE');
        connection.socket.destroy();
      });
      connection.socket.once('error', () => out.destroy());
    });
    const socks = this.socks;
    this.socksServer = createServer((socket) => void socks._handleConnection(socket));
    this.socksPort = await listenOn(
      free,
      (port) =>
        new Promise<number>((resolve, reject) => {
          const server = this.socksServer!;
          server.once('error', reject);
          server.listen(port, '127.0.0.1', () => {
            server.off('error', reject);
            resolve((server.address() as AddressInfo).port);
          });
        }),
    );
  }

  /** A credential for one process, bound to the hosts it may reach: the
   *  ones that name a host, and the ones a review allowed. */
  open(hosts: string[], reviewed: string[]): ProxyPass {
    const user = randomBytes(9).toString('hex');
    const password = randomBytes(18).toString('hex');
    const pass: Pass = {
      password,
      hosts: [...hosts, ...reviewed],
      named: [...hosts],
      refused: new Set(),
    };
    this.passes.set(user, pass);
    return {
      http: `http://${user}:${password}@127.0.0.1:${this.httpPort}`,
      socks: `socks5h://${user}:${password}@127.0.0.1:${this.socksPort}`,
      refused: () => [...pass.refused],
      close: () => void this.passes.delete(user),
    };
  }

  async close(): Promise<void> {
    this.passes.clear();
    await this.http?.close(true).catch(() => {});
    await new Promise<void>((resolve) =>
      this.socksServer ? this.socksServer.close(() => resolve()) : resolve(),
    );
  }
}

/** The lookup a request dials with: the checked address, or the error,
 *  where a private address is a refusal recorded for the process. */
function pinned(pass: Pass) {
  return (hostname: string, options: LookupOptions, callback: LookupCallback) => {
    resolveAllowed(hostname, pass.named).then(
      ({ address, family }) =>
        options.all ? callback(null, [{ address, family }]) : callback(null, address, family),
      (e: unknown) => {
        if (e instanceof PrivateAddress) pass.refused.add(hostname);
        callback(e instanceof Error ? e : new Error(String(e)), '');
      },
    );
  };
}

/** Listens on the first port of `free` that takes, and takes it out of
 *  the list; a 0 lets the system choose. Answers the port bound. */
async function listenOn(
  free: number[],
  listen: (port: number) => Promise<number>,
): Promise<number> {
  while (free.length > 0) {
    const port = free.shift()!;
    try {
      return await listen(port);
    } catch {
      continue;
    }
  }
  throw new Error('no port of the fence proxy range is free');
}
