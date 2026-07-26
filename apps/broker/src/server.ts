import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import { WebSocketServer, type WebSocket } from 'ws';
import { resolveSession } from './auth/session.js';
import type { Config } from './config.js';
import { DevicePlane } from './devices/plane.js';
import { createPresenceMirror } from './devices/presence.js';
import { DeviceRegistry } from './devices/registry.js';
import { createLogger, type Logger } from './logger.js';
import { registerPairingRoutes } from './pairing/routes.js';
import { PairingService } from './pairing/service.js';
import { BrowserPlane } from './relay/browser-plane.js';
import { InferenceRouter } from './relay/router.js';
import { UserQuota } from './relay/quota.js';
import { registerDeviceRoutes } from './devices/routes.js';
import { Keepalive } from './ws/keepalive.js';
import type { Store } from './store/index.js';

export const DEVICE_WS_PATH = '/ws/device';
export const BROWSER_WS_PATH = '/ws/browser';

export interface BrokerOptions {
  config: Config;
  store: Store;
  logger?: Logger;
}

export interface Broker {
  readonly app: FastifyInstance;
  readonly registry: DeviceRegistry;
  readonly router: InferenceRouter;
  readonly pairing: PairingService;
  readonly logger: Logger;
  /** Resolves to the bound base URL, e.g. `http://127.0.0.1:8080`. */
  listen(): Promise<string>;
  close(): Promise<void>;
}

/**
 * Wires the broker together: HTTP for pairing and health, one WebSocket
 * endpoint per plane, and a presence map shared between them.
 *
 * Everything is constructed here and injected downward, so tests can build a
 * whole broker on an ephemeral port with a memory store and no globals.
 */
export function createBroker(options: BrokerOptions): Broker {
  const { config, store } = options;
  const logger = options.logger ?? createLogger(config.logLevel);

  // Cast to the base logger type so Fastify keeps its default generics —
  // otherwise the instance type specialises to pino's and stops matching the
  // plain `FastifyInstance` that route modules are written against.
  const app = Fastify({
    loggerInstance: logger.child({ component: 'http' }) as FastifyBaseLogger,
    // Behind Cloudflare → tunnel → Caddy the socket peer is always localhost;
    // without this every caller shares one rate-limit bucket.
    trustProxy: config.trustProxy,
  });

  const quota = new UserQuota({
    maxConcurrentRequests: config.maxConcurrentRequestsPerUser,
    maxConnections: config.maxRelayConnectionsPerUser,
  });

  const registry = new DeviceRegistry({ heartbeatTimeoutMs: config.heartbeatTimeoutMs });
  const router = new InferenceRouter({
    registry,
    store,
    logger,
    quota,
    requestTimeoutMs: config.requestTimeoutMs,
  });

  // Registry events drive the Postgres mirror *and* fail in-flight requests,
  // so every route out of "online" is handled in exactly one place.
  const mirror = createPresenceMirror({ store, router, logger });
  registry.setListeners(mirror);

  const pairing = new PairingService({
    store,
    logger,
    codeTtlMs: config.pairingCodeTtlMs,
    pollIntervalSeconds: config.pairingPollIntervalSeconds,
  });

  const devicePlane = new DevicePlane({
    registry,
    store,
    router,
    logger,
    helloTimeoutMs: config.helloTimeoutMs,
  });
  const browserPlane = new BrowserPlane({
    router,
    logger,
    quota,
    sessionRecheckIntervalMs: config.sessionRecheckIntervalMs,
    revalidateSession: async (token) => {
      const session = await store.findSessionByToken(token);
      return session !== null && session.expiresAt.getTime() > Date.now();
    },
  });

  const deviceWss = new WebSocketServer({ noServer: true });
  const browserWss = new WebSocketServer({ noServer: true });

  // Cloudflare closes idle proxied WebSockets, and a browser reading a long
  // answer sends nothing at all — so both planes get ping/pong.
  const keepalive = new Keepalive({
    intervalMs: config.keepaliveIntervalMs,
    timeoutMs: config.keepaliveTimeoutMs,
    onDrop: () => logger.warn('dropping socket: no pong within the keepalive window'),
  });
  keepalive.watch(deviceWss);
  keepalive.watch(browserWss);

  app.get('/healthz', async () => ({
    status: 'ok',
    devicesOnline: registry.size,
    requestsInFlight: router.inFlightCount,
    uptimeSeconds: Math.round(process.uptime()),
  }));

  const ready = app.register(async (instance) => {
    await registerPairingRoutes(instance, { pairing, config });
    await registerDeviceRoutes(instance, { registry, router, store, config, logger });
  });

  // Both planes share the HTTP server; `noServer` mode lets us authenticate
  // during the upgrade so a rejected browser gets a 401 rather than an open
  // socket it is allowed to send on.
  app.server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);

    if (url.pathname === DEVICE_WS_PATH) {
      deviceWss.handleUpgrade(request, socket, head, (ws: WebSocket) => {
        // `handleUpgrade` does not emit `connection` — that is the caller's
        // job in `noServer` mode — so tracking has to be explicit here.
        // Without it the socket lands in `wss.clients` but never in the
        // keepalive's alive set, and the first sweep terminates it.
        keepalive.track(ws);
        devicePlane.handleConnection(ws);
      });
      return;
    }

    if (url.pathname === BROWSER_WS_PATH) {
      if (!originAllowed(request.headers.origin, config.allowedOrigins)) {
        logger.warn(
          { origin: request.headers.origin },
          'rejected relay upgrade: disallowed origin',
        );
        rejectUpgrade(socket, 403, 'Forbidden');
        return;
      }

      void resolveSession(
        store,
        request.headers.cookie,
        config.sessionCookieName,
        config.betterAuthSecret,
      )
        .then((session) => {
          if (!session) {
            rejectUpgrade(socket, 401, 'Unauthorized');
            return;
          }
          // Claimed before the upgrade completes so a flood of connections is
          // refused with a status code rather than accepted and then dropped.
          if (!browserPlane.tryAcquireConnection(session.userId)) {
            logger.warn({ userId: session.userId }, 'rejected relay upgrade: connection limit');
            rejectUpgrade(socket, 429, 'Too Many Requests');
            return;
          }
          browserWss.handleUpgrade(request, socket, head, (ws: WebSocket) => {
            keepalive.track(ws); // see the device plane above
            browserPlane.handleConnection(ws, { userId: session.userId, token: session.token });
          });
        })
        .catch((err: unknown) => {
          logger.error({ err }, 'session lookup failed during upgrade');
          rejectUpgrade(socket, 500, 'Internal Server Error');
        });
      return;
    }

    rejectUpgrade(socket, 404, 'Not Found');
  });

  let closing = false;

  return {
    app,
    registry,
    router,
    pairing,
    logger,

    async listen(): Promise<string> {
      await ready;
      if (config.allowedOrigins.length === 0) {
        logger.warn('ALLOWED_ORIGINS is empty — every origin may open a relay socket (dev only)');
      }
      // A restart invalidates every live socket, so the mirror's "online" rows
      // are stale by definition until devices reconnect.
      await store.markAllDevicesOffline();
      registry.startSweeping();
      keepalive.start();
      const address = await app.listen({ host: config.host, port: config.port });
      logger.info({ address }, 'broker listening');
      return address;
    },

    async close(): Promise<void> {
      if (closing) return;
      closing = true;

      registry.stopSweeping();
      keepalive.stop();
      // Fail open requests before dropping sockets, so callers get a protocol
      // error instead of a truncated stream.
      router.failAll('INTERNAL', 'broker shutting down');
      registry.closeAll();
      deviceWss.close();
      browserWss.close();
      await store.markAllDevicesOffline().catch(() => undefined);
      await app.close();
      logger.info('broker stopped');
    },
  };
}

function originAllowed(origin: string | undefined, allowed: string[]): boolean {
  if (allowed.length === 0) return true;
  return origin !== undefined && allowed.includes(origin);
}

function rejectUpgrade(socket: Duplex, status: number, message: string): void {
  socket.write(`HTTP/1.1 ${status} ${message}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}
