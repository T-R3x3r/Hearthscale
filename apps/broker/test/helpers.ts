import { serializeMessage, type Message } from '@hearthscale/protocol';
import { makeSignature } from 'better-auth/crypto';
import type { Config } from '../src/config.js';
import { createLogger, type Logger } from '../src/logger.js';
import type { DeviceLink } from '../src/devices/registry.js';
import type { InferenceSink } from '../src/relay/router.js';
import { UserQuota } from '../src/relay/quota.js';

export function testConfig(overrides: Partial<Config> = {}): Config {
  return {
    host: '127.0.0.1',
    port: 0,
    logLevel: 'silent',
    production: false,
    trustProxy: false,
    // Long enough that no test trips them by accident; the tests that care
    // drive the sweeps directly instead of waiting.
    keepaliveIntervalMs: 30_000,
    keepaliveTimeoutMs: 90_000,
    sessionRecheckIntervalMs: 300_000,
    maxConcurrentRequestsPerUser: 8,
    maxRelayConnectionsPerUser: 10,
    heartbeatTimeoutMs: 30_000,
    helloTimeoutMs: 5_000,
    pairingCodeTtlMs: 600_000,
    pairingPollIntervalSeconds: 1,
    idleTimeoutMs: 5_000,
    sessionCookieName: 'better-auth.session_token',
    betterAuthSecret: TEST_AUTH_SECRET,
    internalApiSecret: 'test-internal-secret-0123456789',
    allowedOrigins: [],
    ...overrides,
  };
}

export const TEST_AUTH_SECRET = 'test-better-auth-secret-0123456789abcdef';

export async function signedSessionCookie(token: string): Promise<string> {
  const signature = await makeSignature(token, TEST_AUTH_SECRET);
  return `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
}

export function silentLogger(): Logger {
  return createLogger('silent');
}

/** Quota with limits high enough to be invisible unless a test sets them low. */
export function testQuota(
  overrides: { maxConcurrentRequests?: number; maxConnections?: number } = {},
): UserQuota {
  return new UserQuota({
    maxConcurrentRequests: overrides.maxConcurrentRequests ?? 100,
    maxConnections: overrides.maxConnections ?? 100,
  });
}

/** A {@link DeviceLink} that records what the broker sent it. */
export class FakeLink implements DeviceLink {
  readonly sent: Message[] = [];
  closed: { code?: number; reason?: string } | null = null;

  send(data: string): void {
    this.sent.push(JSON.parse(data) as Message);
  }

  close(code?: number, reason?: string): void {
    this.closed = {
      ...(code !== undefined ? { code } : {}),
      ...(reason !== undefined ? { reason } : {}),
    };
  }

  ofType<T extends Message['type']>(type: T): Extract<Message, { type: T }>[] {
    // The filter is sound, but TS can't verify a predicate against a generic
    // member of a union, so the narrowing is asserted here.
    return this.sent.filter((m) => m.type === type) as Extract<Message, { type: T }>[];
  }
}

/** An {@link InferenceSink} that records the stream it receives. */
export class RecordingSink implements InferenceSink {
  readonly chunks: string[] = [];
  readonly parts: Message<'inference.part'>['payload'][] = [];
  readonly asks: Message<'inference.ask'>['payload'][] = [];
  readonly compactions: Message<'inference.compacted'>['payload'][] = [];
  done: Message<'inference.done'>['payload'] | null = null;
  error: Message<'inference.error'>['payload'] | null = null;

  onChunk(chunk: Message<'inference.chunk'>['payload']): void {
    this.chunks.push(chunk.delta);
  }
  onPart(part: Message<'inference.part'>['payload']): void {
    this.parts.push(part);
  }
  onAsk(ask: Message<'inference.ask'>['payload']): void {
    this.asks.push(ask);
  }
  onCompacted(compacted: Message<'inference.compacted'>['payload']): void {
    this.compactions.push(compacted);
  }
  onDone(done: Message<'inference.done'>['payload']): void {
    this.done = done;
  }
  onError(error: Message<'inference.error'>['payload']): void {
    this.error = error;
  }

  get text(): string {
    return this.chunks.join('');
  }
  /** True once the request reached a terminal state, either way. */
  get settled(): boolean {
    return this.done !== null || this.error !== null;
  }
}

/** Minimal `PlaneSocket` fake for driving a plane without a real socket. */
export class FakeSocket {
  readonly sent: Message[] = [];
  closed: { code?: number; reason?: string } | null = null;
  readonly #listeners = new Map<string, ((...args: never[]) => void)[]>();

  on(event: string, listener: (...args: never[]) => void): this {
    const existing = this.#listeners.get(event) ?? [];
    existing.push(listener);
    this.#listeners.set(event, existing);
    return this;
  }

  send(data: string): void {
    this.sent.push(JSON.parse(data) as Message);
  }

  close(code?: number, reason?: string): void {
    this.closed = {
      ...(code !== undefined ? { code } : {}),
      ...(reason !== undefined ? { reason } : {}),
    };
    this.emit('close');
  }

  emit(event: string, ...args: unknown[]): void {
    for (const listener of this.#listeners.get(event) ?? []) {
      (listener as (...a: unknown[]) => void)(...args);
    }
  }

  /** Deliver a protocol message as if it arrived from the peer. */
  receive(message: Message): void {
    this.emit('message', serializeMessage(message));
  }

  /** Deliver arbitrary bytes — used to prove parsers don't crash the plane. */
  receiveRaw(data: string): void {
    this.emit('message', data);
  }

  ofType<T extends Message['type']>(type: T): Extract<Message, { type: T }>[] {
    // The filter is sound, but TS can't verify a predicate against a generic
    // member of a union, so the narrowing is asserted here.
    return this.sent.filter((m) => m.type === type) as Extract<Message, { type: T }>[];
  }
}

/** Let queued microtasks (and any pending store reads) settle. */
export async function flush(times = 3): Promise<void> {
  for (let i = 0; i < times; i++) await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
}

/**
 * Poll until `predicate` holds. It may be async — the result is awaited, since
 * an un-awaited promise is truthy and would make every wait pass instantly.
 */
export function waitFor(
  predicate: () => boolean | Promise<boolean>,
  { timeoutMs = 5_000, intervalMs = 10 } = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs;
    const tick = () => {
      void Promise.resolve(predicate()).then(
        (satisfied) => {
          if (satisfied) return resolve();
          if (Date.now() > deadline) {
            return reject(new Error('timed out waiting for condition'));
          }
          setTimeout(tick, intervalMs);
        },
        (err: unknown) => reject(err instanceof Error ? err : new Error(String(err))),
      );
    };
    tick();
  });
}
