import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Config } from '../config.js';
import { RateLimiter } from '../http/rate-limit.js';
import { secretsMatch } from '../tokens.js';
import type { PairingService } from './service.js';

const pollBody = z.object({ code: z.string().min(1).max(32) });

const confirmBody = z.object({
  code: z.string().min(1).max(32),
  userId: z.string().min(1),
  deviceName: z.string().min(1).max(120).nullish(),
});

/** Header the web app presents on internal endpoints. */
export const INTERNAL_KEY_HEADER = 'x-hearthscale-internal-key';

export interface PairingRoutesOptions {
  pairing: PairingService;
  config: Config;
}

/**
 * HTTPS side of pairing (the WebSocket is not involved yet — the client has no
 * token to connect with). `/pair/*` is called by the unauthenticated client;
 * `/internal/pair/confirm` is called server-to-server by the web app, which
 * has already established who the user is.
 */
export async function registerPairingRoutes(
  app: FastifyInstance,
  options: PairingRoutesOptions,
): Promise<void> {
  const { pairing, config } = options;

  // Codes are credentials-in-waiting; cap how fast one client can mint or
  // guess them.
  const initLimiter = new RateLimiter({ limit: 10, windowMs: 60_000 });
  const pollLimiter = new RateLimiter({ limit: 120, windowMs: 60_000 });

  app.post('/pair/init', async (request, reply) => {
    if (!initLimiter.tryConsume(request.ip)) {
      return reply
        .code(429)
        .header('retry-after', initLimiter.retryAfterSeconds(request.ip))
        .send({ error: 'rate_limited' });
    }
    return reply.send(await pairing.init());
  });

  app.post('/pair/poll', async (request, reply) => {
    if (!pollLimiter.tryConsume(request.ip)) {
      return reply
        .code(429)
        .header('retry-after', pollLimiter.retryAfterSeconds(request.ip))
        .send({ error: 'rate_limited' });
    }

    const body = pollBody.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid_request' });

    return reply.send(await pairing.poll(body.data.code));
  });

  app.post('/internal/pair/confirm', async (request, reply) => {
    const presented = request.headers[INTERNAL_KEY_HEADER];
    if (typeof presented !== 'string' || !secretsMatch(presented, config.internalApiSecret)) {
      return reply.code(401).send({ error: 'unauthorized' });
    }

    const body = confirmBody.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid_request' });

    const result = await pairing.confirm(body.data.code, body.data.userId, body.data.deviceName);
    if (result.ok) return reply.send({ status: 'confirmed', code: result.code });

    // The user typed the code, so these need to be distinguishable in the UI:
    // "check the code" reads very differently from "that code has expired".
    const status = result.reason === 'not_found' ? 404 : 409;
    return reply.code(status).send({ error: result.reason });
  });
}
