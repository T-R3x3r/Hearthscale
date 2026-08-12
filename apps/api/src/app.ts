/**
 * The Express app factory. Thin for now: it serves the built SPA and the health
 * check. The /api catch-all 404 sits BEFORE the SPA fallback so an unknown API
 * route returns JSON, never HTML — so the API can grow here without re-wiring.
 */
import path from 'node:path';
import fs from 'node:fs';
import express, { type Express } from 'express';
import { toNodeHandler } from 'better-auth/node';
import { auth } from './auth/auth.js';
import { config } from './config.js';
import { healthRouter } from './routes/health.js';
import { runtimeRouter } from './routes/runtime.js';
import { catalogRouter } from './routes/catalog.js';
import { devicesRouter } from './routes/devices.js';
import { pairRouter } from './routes/pair.js';
import { conversationsRouter } from './routes/conversations.js';
import { downloadsRouter } from './routes/downloads.js';
import { waitlistRouter } from './routes/waitlist.js';
import { adminRouter } from './routes/admin.js';

function resolveFrontendDist(): string | null {
  // Container: FRONTEND_DIST is set explicitly by the Dockerfile.
  if (config.frontendDist && fs.existsSync(config.frontendDist)) return config.frontendDist;
  // Fallback: sibling build (useful if run outside the container).
  const sibling = path.resolve(process.cwd(), '../web/dist');
  if (fs.existsSync(sibling)) return sibling;
  return null;
}

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind Caddy / the tunnel (X-Forwarded-Proto)

  // Minimal security headers on everything.
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Better Auth reads the raw body. Mounting this after express.json() leaves
  // the client stuck in a permanent pending state.
  if (auth) {
    app.all('/api/auth/*', toNodeHandler(auth));
  }

  // JSON body parsing for the product routes. Mounted here rather than
  // globally so the static-site path stays untouched.
  // Stream checkpoints send the full accumulated assistant message. One
  // Unicode character can occupy four UTF-8 bytes, so this byte ceiling sits
  // above the route's explicit 200k-character limit.
  app.use('/api', express.json({ limit: '1mb' }));

  app.use('/api', healthRouter);
  app.use('/api', runtimeRouter);
  app.use('/api', catalogRouter);
  app.use('/api', devicesRouter);
  app.use('/api', pairRouter);
  app.use('/api', conversationsRouter);
  app.use('/api', downloadsRouter);
  app.use('/api', waitlistRouter);
  app.use('/api', adminRouter);
  // …more routers mount here as the API grows…

  // Unknown /api routes → JSON 404 (must come before the SPA fallback).
  app.use('/api', (_req, res) => res.status(404).json({ ok: false, error: 'Not found' }));

  // Serve the built SPA + client-side routing fallback (container only).
  const distDir = resolveFrontendDist();
  if (distDir) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
  }

  // Error handler LAST.
  app.use(
    (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      const status =
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        typeof err.status === 'number' &&
        err.status >= 400 &&
        err.status < 500
          ? err.status
          : null;
      if (status) {
        return res.status(status).json({
          ok: false,
          error: status === 413 ? 'Request body too large' : 'Invalid request body',
        });
      }
      console.error('[api] unhandled error:', err);
      return res.status(500).json({ ok: false, error: 'Internal server error' });
    },
  );

  return app;
}
