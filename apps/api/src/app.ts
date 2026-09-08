/**
 * The Express app factory. Thin for now: it serves the built SPA and the health
 * check. The /api catch-all 404 sits BEFORE the SPA fallback so an unknown API
 * route returns JSON, never HTML — so the API can grow here without re-wiring.
 */
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import express, { type Express } from 'express';
import { toNodeHandler } from 'better-auth/node';
import { auth } from './auth/auth.js';
import { config } from './config.js';
import { healthRouter } from './routes/health.js';
import { downloadsRouter } from './routes/downloads.js';
import { waitlistRouter } from './routes/waitlist.js';
import { adminRouter } from './routes/admin.js';
import { linkRouter } from './routes/link.js';
import { directoryRouter } from './routes/directory.js';

/** The built site named by `FRONTEND_DIST`; unset means the api serves no
 *  site, and a path that does not exist is a startup error. */
function resolveFrontendDist(): string | null {
  if (!config.frontendDist) return null;
  if (!fs.existsSync(config.frontendDist)) {
    throw new Error(`FRONTEND_DIST names a path that does not exist: ${config.frontendDist}`);
  }
  return config.frontendDist;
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
  app.use('/api', express.json({ limit: '64kb' }));

  app.use('/api', healthRouter);
  app.use('/api', downloadsRouter);
  app.use('/api', waitlistRouter);
  app.use('/api', adminRouter);
  app.use('/api', linkRouter);
  app.use('/api', directoryRouter);
  // …more routers mount here as the API grows…

  // Unknown /api routes → JSON 404 (must come before the SPA fallback).
  app.use('/api', (_req, res) => res.status(404).json({ ok: false, error: 'Not found' }));

  // The design system's stylesheet, and the font files it names relatively.
  // The whole folder is served because `@hearthscale/ui` exports no subpath
  // that would reach `dist/fonts/` on its own.
  app.use(
    '/ui',
    express.static(path.dirname(createRequire(import.meta.url).resolve('@hearthscale/ui/ui.css'))),
  );

  // The built site, and for every path it has no file for, the site's own
  // 404 page under a 404 status.
  const distDir = resolveFrontendDist();
  if (distDir) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => res.status(404).sendFile(path.join(distDir, 'index.html')));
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
