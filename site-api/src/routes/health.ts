/**
 * GET /api/health — must return 200. This is the Lightsail health check AND the
 * Docker healthcheck; a non-200 marks the deployment unhealthy and rolls it back.
 * The body reports subsystem status so a glance tells you what's wired.
 */
import { Router } from 'express';
import { isDbConfigured, isAuthConfigured } from '../config.js';

export const healthRouter: Router = Router();

healthRouter.get('/health', (_req, res) => {
  res.status(200).json({
    ok: true,
    service: 'hearthscale-api',
    db: isDbConfigured() ? 'configured' : 'not-configured',
    auth: isAuthConfigured() ? 'configured' : 'not-configured',
    time: new Date().toISOString(),
  });
});
