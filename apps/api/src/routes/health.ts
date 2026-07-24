/**
 * GET /api/health — must return 200. This is the Lightsail health check AND the
 * Docker healthcheck; a non-200 marks the deployment unhealthy and rolls it back.
 */
import { Router } from 'express';

export const healthRouter: Router = Router();

healthRouter.get('/health', (_req, res) => {
  res.status(200).json({
    ok: true,
    service: 'hearthscale-api',
    time: new Date().toISOString(),
  });
});
