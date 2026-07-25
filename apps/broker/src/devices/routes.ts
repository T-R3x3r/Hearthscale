import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Config } from '../config.js';
import type { Logger } from '../logger.js';
import type { InferenceRouter } from '../relay/router.js';
import type { Store } from '../store/index.js';
import { secretsMatch } from '../tokens.js';
import { CLOSE } from '../ws/socket.js';
import type { DeviceRegistry } from './registry.js';
import { INTERNAL_KEY_HEADER } from '../pairing/routes.js';

const paramsSchema = z.object({ deviceId: z.uuid() });

export interface DeviceRoutesOptions {
  registry: DeviceRegistry;
  router: InferenceRouter;
  store: Store;
  config: Config;
  logger: Logger;
}

/**
 * Internal device administration, called server-to-server by the web app.
 *
 * The durable half of revocation is the `revokedAt` column, which the web app
 * sets itself and which `device.hello` checks. This endpoint is the *prompt*
 * half: it closes a socket that is already open, because a revoked device
 * otherwise keeps streaming until it happens to reconnect.
 */
export async function registerDeviceRoutes(
  app: FastifyInstance,
  options: DeviceRoutesOptions,
): Promise<void> {
  const { registry, router, store, config } = options;
  const log = options.logger.child({ component: 'device-routes' });

  app.post('/internal/devices/:deviceId/disconnect', async (request, reply) => {
    const presented = request.headers[INTERNAL_KEY_HEADER];
    if (typeof presented !== 'string' || !secretsMatch(presented, config.internalApiSecret)) {
      return reply.code(401).send({ error: 'unauthorized' });
    }

    const params = paramsSchema.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: 'invalid_request' });

    const { deviceId } = params.data;
    const device = await store.getDevice(deviceId);
    if (!device) return reply.code(404).send({ error: 'not_found' });

    const connected = registry.get(deviceId);
    if (connected) {
      // Fail its work before dropping the socket, so a browser mid-answer gets
      // a protocol error rather than a stream that simply stops.
      router.failDevice(deviceId, 'UNAUTHORIZED', 'device access revoked');
      registry.unregister(deviceId, 'revoked');
      connected.link.close(CLOSE.UNAUTHORIZED, 'device access revoked');
    }

    log.info({ deviceId, wasConnected: connected !== undefined }, 'device disconnected by request');
    return reply.send({ status: 'disconnected', wasConnected: connected !== undefined });
  });
}
