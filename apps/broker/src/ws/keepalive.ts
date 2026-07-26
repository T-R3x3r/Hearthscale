import type { WebSocket, WebSocketServer } from 'ws';

export interface KeepaliveOptions {
  /** How often to ping sockets that are otherwise idle. */
  intervalMs: number;
  /** A socket with no pong (or other traffic) within this window is dropped. */
  timeoutMs: number;
  onDrop?: (socket: WebSocket) => void;
}

/**
 * WebSocket ping/pong for a server's sockets.
 *
 * Two jobs, and the first is the surprising one:
 *
 * 1. **Keeping proxies from closing idle connections.** The deployment path is
 *    Cloudflare → tunnel → Caddy → broker, and Cloudflare closes idle proxied
 *    WebSockets. Device sockets happen to stay warm on their 10-second
 *    `device.heartbeat`, but a browser reading a long answer sends nothing at
 *    all — so without this the relay socket silently dies mid-conversation.
 * 2. **Noticing peers that vanished without a close frame** — a laptop that
 *    slept, a phone that lost signal. TCP can take a long time to work this
 *    out; a missed pong is much faster.
 *
 * Ping frames are handled by the WebSocket layer itself, so this costs nothing
 * at the protocol level and needs no cooperation from the client.
 */
export class Keepalive {
  readonly #options: KeepaliveOptions;
  /** Sockets that have answered since the last sweep. */
  readonly #alive = new WeakSet<WebSocket>();
  readonly #servers: WebSocketServer[] = [];
  #timer: ReturnType<typeof setInterval> | null = null;

  constructor(options: KeepaliveOptions) {
    this.#options = options;
  }

  /**
   * Sweep this server's sockets.
   *
   * The `connection` listener only helps a server in normal mode. Both of this
   * broker's servers are `noServer`, where `handleUpgrade` never emits
   * `connection` — so each plane calls {@link track} itself. Registering the
   * listener anyway keeps `watch` correct for either mode; forgetting `track`
   * is the failure that matters, and it looks like every socket being dropped
   * one sweep after it connects.
   */
  watch(server: WebSocketServer): void {
    this.#servers.push(server);
    server.on('connection', (socket: WebSocket) => this.track(socket));
  }

  track(socket: WebSocket): void {
    this.#alive.add(socket);
    // Any traffic proves liveness — a chatty socket never needs pinging.
    const markAlive = () => this.#alive.add(socket);
    socket.on('pong', markAlive);
    socket.on('message', markAlive);
  }

  start(): void {
    if (this.#timer) return;
    this.#timer = setInterval(() => this.sweep(), this.#options.intervalMs);
    this.#timer.unref?.();
  }

  stop(): void {
    if (!this.#timer) return;
    clearInterval(this.#timer);
    this.#timer = null;
  }

  /**
   * Ping everything, and terminate whatever failed to answer the previous
   * round. Exposed for tests so liveness can be driven without waiting.
   */
  sweep(): void {
    for (const server of this.#servers) {
      for (const socket of server.clients) {
        if (!this.#alive.has(socket)) {
          // Missed a full round trip: assume the peer is gone. `terminate`
          // rather than `close` — there is nobody there to complete a handshake.
          this.#options.onDrop?.(socket);
          socket.terminate();
          continue;
        }
        this.#alive.delete(socket);
        try {
          socket.ping();
        } catch {
          // A socket that's already closing throws here; the next sweep reaps it.
        }
      }
    }
  }
}
