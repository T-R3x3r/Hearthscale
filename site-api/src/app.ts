/**
 * The Express app factory. Middleware order is load-bearing — keep it.
 *
 * Same process serves the API under /api AND the built SPA (in the container).
 * The /api catch-all 404 sits BEFORE the SPA fallback so an unknown API route
 * returns JSON, never HTML.
 */
import path from 'node:path';
import fs from 'node:fs';
import express, { type Express } from 'express';
import cookieParser from 'cookie-parser';
import { toNodeHandler } from 'better-auth/node';
import { config } from './config.js';
import { auth } from './auth.js';
import { healthRouter } from './routes/health.js';

function resolveFrontendDist(): string | null {
  // Container: FRONTEND_DIST is set explicitly by the Dockerfile.
  if (config.frontendDist && fs.existsSync(config.frontendDist)) return config.frontendDist;
  // Fallback: sibling build (useful if run outside the container).
  const sibling = path.resolve(process.cwd(), '../site-frontend/dist');
  if (fs.existsSync(sibling)) return sibling;
  return null;
}

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind Caddy / the tunnel (secure cookies, X-Forwarded-Proto)

  // Minimal security headers on everything.
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Better Auth reads the raw request body, so its handler MUST be mounted before
  // express.json(). Only mounted when auth is fully configured.
  if (auth) {
    app.all('/api/auth/*', toNodeHandler(auth));
  }

  app.use(express.json({ limit: '1mb' })); // bounded body — a hard cap on any write
  app.use(cookieParser(config.auth.secret));

  app.use('/api', healthRouter);
  // …more routers mount here…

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
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      console.error('[api] unhandled error:', err);
      res.status(500).json({ ok: false, error: 'Internal server error' });
    },
  );

  return app;
}
