/**
 * The attachment layer as a client meets it: the bootstrap token read from
 * the OS keychain, attachments registered by hand, a raw event stream read
 * frame by frame exactly as the daemon sends it, requests with a Host
 * header of the test's choosing, and the files a data root holds.
 */
import { request } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { requireFrom } from './repo.ts';
import { platformService } from './daemon.ts';
import { connect, sseFrames, type Client } from '../../packages/client/src/index.ts';
import type {
  AuthorityEntry,
  DiscoveryFile,
  PlatformEvent,
  SurfaceAttachment,
} from '../../packages/contract/src/index.ts';

const keyring = requireFrom('apps/hearthp')('@napi-rs/keyring') as {
  Entry: new (service: string, account: string) => { getPassword(): string | null };
};

/** The bootstrap token the keychain holds for a data root. */
export function bootstrapOf(dataRoot: string): string {
  const token = new keyring.Entry(platformService(dataRoot), 'bootstrap').getPassword();
  if (!token) throw new Error(`the keychain holds no bootstrap token for ${dataRoot}`);
  return token;
}

export interface Attachment {
  id: string;
  token: string;
  commands: boolean;
  client: Client;
}

/** Registers one attachment with the bootstrap token, as a window or a
 *  CLI command does, and answers it with a client on its token. */
export async function attach(
  url: string,
  dataRoot: string,
  commands: boolean,
): Promise<Attachment> {
  const res = await fetch(`${url}/surfaces`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${bootstrapOf(dataRoot)}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ commands }),
  });
  const text = await res.text();
  if (res.status !== 201) throw new Error(`registering answered ${res.status}: ${text}`);
  const body = JSON.parse(text) as { surface: SurfaceAttachment; token: string };
  return {
    id: body.surface.id,
    token: body.token,
    commands: body.surface.commands,
    client: connect({ url, token: body.token }),
  };
}

export interface Stream {
  /** Every frame so far, in arrival order. */
  events: PlatformEvent[];
  /** Settles when the daemon ends the stream or it is closed. */
  ended: Promise<void>;
  /** Whether the daemon ended the stream on its own. */
  endedByDaemon(): boolean;
  /** The first frame, from `from` on, that holds the predicate. */
  waitFor(
    until: (event: PlatformEvent) => boolean,
    what: string,
    ms?: number,
    from?: number,
  ): Promise<PlatformEvent>;
  close(): Promise<void>;
}

/** Opens `GET /events` with a token and records every frame; it never
 *  reconnects, so what it holds is what one stream carried. */
export async function openStream(
  url: string,
  token: string,
  after?: number | string,
): Promise<Stream> {
  const controller = new AbortController();
  const query = after === undefined ? '' : `?after=${after}`;
  const res = await fetch(`${url}/events${query}`, {
    headers: { authorization: `Bearer ${token}` },
    signal: controller.signal,
  });
  if (!res.ok || !res.body) {
    throw new Error(`/events answered ${res.status}: ${await res.text().catch(() => '')}`);
  }
  const events: PlatformEvent[] = [];
  let byDaemon = false;
  const ended = (async () => {
    try {
      for await (const event of sseFrames<PlatformEvent>(res.body!, controller.signal)) {
        events.push(event);
      }
      byDaemon = !controller.signal.aborted;
    } catch {
      // Closed by the test.
    }
  })();
  const waitFor = async (
    until: (event: PlatformEvent) => boolean,
    what: string,
    ms = 30_000,
    from = 0,
  ): Promise<PlatformEvent> => {
    const end = Date.now() + ms;
    for (;;) {
      const found = events.slice(from).find(until);
      if (found) return found;
      if (Date.now() > end) {
        throw new Error(
          `no frame with ${what} in ${ms} ms; the stream carried: ${events.map((e) => e.type).join(', ')}`,
        );
      }
      await new Promise((r) => setTimeout(r, 25));
    }
  };
  return {
    events,
    ended,
    endedByDaemon: () => byDaemon,
    waitFor,
    close: async () => {
      controller.abort();
      await ended;
    },
  };
}

/** Waits until a condition holds, failing with what was last seen. */
export async function until<T>(
  read: () => Promise<T> | T,
  holds: (value: T) => boolean,
  what: string,
  ms = 30_000,
): Promise<T> {
  const end = Date.now() + ms;
  let last: T;
  for (;;) {
    last = await read();
    if (holds(last)) return last;
    if (Date.now() > end) {
      throw new Error(`${what} did not happen in ${ms} ms; last seen: ${JSON.stringify(last)}`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}

export interface HostAnswer {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
}

/** One request whose `Host` header the test names, which `fetch` would
 *  set on its own. */
export function withHost(
  port: number,
  method: string,
  path: string,
  host: string,
  headers: Record<string, string> = {},
): Promise<HostAnswer> {
  return new Promise((resolve, reject) => {
    const req = request(
      { host: '127.0.0.1', port, method, path, headers: { ...headers, host } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let body: unknown = text;
          try {
            body = text ? JSON.parse(text) : null;
          } catch {
            // Not JSON.
          }
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

/** `<data>/authority.jsonl`, line by line. */
export function authorityFile(dataRoot: string): AuthorityEntry[] {
  const file = join(dataRoot, 'authority.jsonl');
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as AuthorityEntry);
}

/** `<data>/hearthp.json` as it stands, or null when it is absent. */
export function discoveryFile(dataRoot: string): { text: string; parsed: DiscoveryFile } | null {
  const file = join(dataRoot, 'hearthp.json');
  if (!existsSync(file)) return null;
  const text = readFileSync(file, 'utf8');
  return { text, parsed: JSON.parse(text) as DiscoveryFile };
}

/** Every line of the daemon's local log for today and yesterday, UTC. */
export function logLines(dataRoot: string): string[] {
  const lines: string[] = [];
  for (const offset of [1, 0]) {
    const iso = new Date(Date.now() - offset * 86_400_000).toISOString();
    const file = join(dataRoot, 'logs', iso.slice(0, 7), `${iso.slice(0, 10)}.log`);
    if (existsSync(file)) lines.push(...readFileSync(file, 'utf8').split('\n').filter(Boolean));
  }
  return lines;
}

/** Waits for a process to exit; answers its exit code. */
export function exited(
  child: import('node:child_process').ChildProcess,
  ms = 40_000,
): Promise<number | null> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(child.exitCode);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`the process did not exit in ${ms} ms`)), ms);
    child.once('exit', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}
