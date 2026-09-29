/**
 * The fence's own network proxy: one HTTP proxy and one SOCKS5 proxy on
 * loopback, the only way out of the fence. Every fenced process gets a
 * credential of its own when it starts, bound to the hosts its policy
 * names then and to whether its level lets it reach every address, which
 * is read at each request. A request goes through only to a host its
 * credential covers, at the address the name resolved to when it was
 * checked, and a host it was refused is kept for the process, as a
 * violation. No request reaches the platform's own port on this
 * computer, whatever the credential covers. A refused HTTP request is
 * answered with status 403. A credential is dropped when its process
 * ends.
 */
import { randomBytes } from 'node:crypto';
import type { LookupAddress, LookupOptions, lookup } from 'node:dns';
import { connect, createServer, type AddressInfo, type Server as NetServer } from 'node:net';
import { RequestError, Server as HttpProxy } from 'proxy-chain';
import { Socks5Server } from '@pondwader/socks5-server';
import { allows, lookupHost, onThisComputer, privateRefusal, type Resolved } from './hosts.ts';

interface Pass {
  password: string;
  hosts: string[];
  /** Whether the process reaches every address now. */
  everyHost: () => boolean;
  refused: Set<string>;
  /** The platform's own port it tried, as `host:port`. */
  platform: Set<string>;
}

/** One process's way out: the proxy addresses with its credential in
 *  them, the hosts it was refused, the platform's port it tried, and the
 *  end of its credential. */
interface ProxyPass {
  http: string;
  socks: string;
  refused(): string[];
  platform(): string[];
  close(): void;
}

type LookupCallback = (
  error: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number,
) => void;

/** A request the proxy refuses, in the words the process reads. */
class Refused extends Error {}

export class FenceProxy {
  private readonly passes = new Map<string, Pass>();
  private http: HttpProxy | null = null;
  private socks: Socks5Server | null = null;
  private socksServer: NetServer | null = null;
  private httpPort = 0;
  private socksPort = 0;

  /** `daemonPort` answers the platform's own port, which no request
   *  reaches. */
  constructor(private readonly daemonPort: () => number) {}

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
      prepareRequestFunction: async ({ username, password, hostname, port }) => {
        const pass = this.passes.get(username);
        if (!pass || pass.password !== password) {
          return { requestAuthentication: true, failMsg: 'This proxy serves fenced commands.' };
        }
        // A URL writes an IPv6 address in brackets.
        const host = hostname.startsWith('[') ? hostname.slice(1, -1) : hostname;
        let found: Resolved[];
        try {
          found = await this.dial(pass, host, port);
        } catch (e) {
          throw new RequestError(
            e instanceof Error ? e.message : String(e),
            e instanceof Refused ? 403 : 502,
          );
        }
        return { dnsLookup: pinnedTo(found) as unknown as typeof lookup };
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
      try {
        connection.metadata = await this.dial(pass, connection.destAddress, connection.destPort);
        return true;
      } catch {
        return false;
      }
    });
    this.socks.setConnectionHandler((connection, sendStatus) => {
      const out = connect({
        port: connection.destPort,
        host: connection.destAddress,
        lookup: pinnedTo(connection.metadata as Resolved[]) as unknown as typeof lookup,
      });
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

  /** The address one request of a pass is dialled at, or its refusal: a
   *  host the pass does not cover, a private address it does not name, or
   *  the platform's own port on this computer, each kept for the process;
   *  or a name that does not resolve. An address is looked up as itself. */
  private async dial(pass: Pass, host: string, port: number): Promise<Resolved[]> {
    const every = pass.everyHost();
    if (!every && !allows(pass.hosts, host, port)) {
      pass.refused.add(host);
      throw new Refused(`${host}:${port} is not a host this process may reach`);
    }
    const found = await lookupHost(host);
    const refusal = every ? null : privateRefusal(host, found, pass.hosts);
    if (refusal) {
      pass.refused.add(host);
      throw new Refused(refusal);
    }
    if (port === this.daemonPort() && found.some((f) => onThisComputer(f.address))) {
      pass.platform.add(`${host}:${port}`);
      throw new Refused(
        `${host}:${port} is Hearthscale's own port, which no fenced process reaches`,
      );
    }
    return found;
  }

  /** A credential for one process, bound to the hosts it may reach and to
   *  whether it reaches every address at the moment of each request. */
  open(hosts: string[], everyHost: () => boolean): ProxyPass {
    const user = randomBytes(9).toString('hex');
    const password = randomBytes(18).toString('hex');
    const pass: Pass = {
      password,
      hosts: [...hosts],
      everyHost,
      refused: new Set(),
      platform: new Set(),
    };
    this.passes.set(user, pass);
    return {
      http: `http://${user}:${password}@127.0.0.1:${this.httpPort}`,
      socks: `socks5h://${user}:${password}@127.0.0.1:${this.socksPort}`,
      refused: () => [...pass.refused],
      platform: () => [...pass.platform],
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

/** A lookup that answers the addresses a host was checked at, so its
 *  connection dials no other. */
function pinnedTo(found: Resolved[]) {
  const [first] = found as [Resolved];
  return (_name: string, options: LookupOptions, callback: LookupCallback) =>
    process.nextTick(() =>
      options.all ? callback(null, found) : callback(null, first.address, first.family),
    );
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
