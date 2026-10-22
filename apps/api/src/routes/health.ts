/**
 * GET /api/health — the Lightsail health check AND the Docker healthcheck; a
 * non-200 marks the deployment unhealthy and rolls it back.
 *
 * It reports what is configured but never fails on its absence: the site is
 * expected to run with no database at all, so a missing one is information,
 * not an error. A database whose schema is not migrated is an error, as the
 * product routes fail on it.
 */
import { Router } from 'express';
import { hasAuth, hasDatabase } from '../config.js';
import { schemaReady } from '../db/client.js';

export const healthRouter: Router = Router();

healthRouter.get('/health', (_req, res) => {
  const ready = schemaReady();
  res.status(ready ? 200 : 503).json({
    ok: ready,
    service: 'hearthscale-api',
    db: !hasDatabase() ? 'not-configured' : ready ? 'configured' : 'not-migrated',
    auth: hasAuth() ? 'configured' : 'not-configured',
    time: new Date().toISOString(),
  });
});
