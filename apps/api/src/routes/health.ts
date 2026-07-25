/**
 * GET /api/health — must return 200. This is the Lightsail health check AND the
 * Docker healthcheck; a non-200 marks the deployment unhealthy and rolls it back.
 *
 * It reports what is configured but never fails on it: the site is expected to
 * run with no database at all, so a missing one is information, not an error.
 */
import { Router } from 'express';
import { hasAuth, hasBrokerCredentials, hasDatabase } from '../config.js';

export const healthRouter: Router = Router();

healthRouter.get('/health', (_req, res) => {
  res.status(200).json({
    ok: true,
    service: 'hearthscale-api',
    db: hasDatabase() ? 'configured' : 'not-configured',
    auth: hasAuth() ? 'configured' : 'not-configured',
    broker: hasBrokerCredentials() ? 'configured' : 'not-configured',
    time: new Date().toISOString(),
  });
});
