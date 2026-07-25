import { describe, expect, it } from 'vitest';
import type { WebSocket, WebSocketServer } from 'ws';
import { Keepalive } from '../src/ws/keepalive.js';

/** Enough of a `ws` socket for the keepalive loop to drive. */
class FakeWs {
  pings = 0;
  terminated = false;
  readonly #listeners = new Map<string, ((...args: unknown[]) => void)[]>();

  on(event: string, listener: (...args: unknown[]) => void): this {
    const existing = this.#listeners.get(event) ?? [];
    existing.push(listener);
    this.#listeners.set(event, existing);
    return this;
  }

  emit(event: string): void {
    for (const listener of this.#listeners.get(event) ?? []) listener();
  }

  ping(): void {
    this.pings += 1;
  }

  terminate(): void {
    this.terminated = true;
  }
}

/** A server whose `clients` set we control directly. */
function fakeServer(clients: FakeWs[]): WebSocketServer {
  return { clients: new Set(clients), on: () => undefined } as unknown as WebSocketServer;
}

function keepaliveOver(clients: FakeWs[]): Keepalive {
  const keepalive = new Keepalive({ intervalMs: 1000, timeoutMs: 3000 });
  keepalive.watch(fakeServer(clients));
  for (const client of clients) keepalive.track(client as unknown as WebSocket);
  return keepalive;
}

describe('Keepalive', () => {
  it('pings idle sockets so a proxy never sees them go quiet', () => {
    const socket = new FakeWs();
    const keepalive = keepaliveOver([socket]);

    keepalive.sweep();

    expect(socket.pings).toBe(1);
    expect(socket.terminated).toBe(false);
  });

  it('terminates a socket that misses a full round trip', () => {
    const socket = new FakeWs();
    const keepalive = keepaliveOver([socket]);

    keepalive.sweep(); // pings, clears the alive flag
    keepalive.sweep(); // no pong arrived in between

    expect(socket.terminated).toBe(true);
  });

  it('keeps a socket that pongs', () => {
    const socket = new FakeWs();
    const keepalive = keepaliveOver([socket]);

    keepalive.sweep();
    socket.emit('pong');
    keepalive.sweep();

    expect(socket.terminated).toBe(false);
    expect(socket.pings).toBe(2);
  });

  it('treats ordinary traffic as proof of life, so a busy socket is never dropped', () => {
    const socket = new FakeWs();
    const keepalive = keepaliveOver([socket]);

    keepalive.sweep();
    socket.emit('message');
    keepalive.sweep();

    expect(socket.terminated).toBe(false);
  });

  it('reports the drop so it is visible in logs', () => {
    const socket = new FakeWs();
    const dropped: unknown[] = [];
    const keepalive = new Keepalive({
      intervalMs: 1000,
      timeoutMs: 3000,
      onDrop: (s) => dropped.push(s),
    });
    keepalive.watch(fakeServer([socket]));
    keepalive.track(socket as unknown as WebSocket);

    keepalive.sweep();
    keepalive.sweep();

    expect(dropped).toHaveLength(1);
  });
});
