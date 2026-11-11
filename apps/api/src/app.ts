/**
 * The Express app factory: the design system's stylesheet the api's pages
 * load, the usage dashboard on its own host, and on every other host the
 * auth handler, the product routes under /api and the site. An unknown
 * /api route answers a JSON 404; every other path is the site's.
 */
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import express, { type Express } from 'express';
import { toNodeHandler } from 'better-auth/node';
import { auth } from './auth/auth.js';
import { config } from './config.js';
import { contentSecurityPolicy, inlineScriptsOf } from './csp.js';
import { healthRouter } from './routes/health.js';
import { adminRouter } from './routes/admin.js';
import { dashboardRouter } from './routes/dashboard.js';
import { linkRouter } from './routes/link.js';
import { directoryRouter } from './routes/directory.js';
import { signInRouter } from './routes/sign-in.js';
import { docsFeedbackRouter } from './routes/docs-feedback.js';
import { reportsRouter } from './routes/reports.js';
import { installReportsRouter } from './routes/install-reports.js';
import { telemetryRouter } from './routes/telemetry.js';
import { enterpriseRouter } from './routes/enterprise.js';
import { marketRouter } from './routes/market.js';
import { modelsRouter } from './routes/models.js';
import { marketSiteRouter } from './routes/market-site.js';
import { openapiRouter } from './routes/openapi.js';
import { siteRouter } from './routes/site.js';
import { fontRouter } from './routes/font.js';

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');

  // Minimal security headers on everything.
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // The design system's stylesheet, and the font files it names relatively,
  // for the api's own pages on every host. The whole folder is served
  // because `@hearthscale/ui` exports no subpath that would reach
  // `dist/fonts/` on its own.
  app.use(
    '/ui',
    express.static(path.dirname(createRequire(import.meta.url).resolve('@hearthscale/ui/ui.css'))),
  );

  // The dashboard's host gets the usage dashboard and nothing else.
  const dashboardHost = new URL(config.dashboardOrigin).hostname;
  app.use((req, res, next) =>
    req.hostname === dashboardHost ? dashboardRouter(req, res, next) : next(),
  );

  // The typeface's host gets its specimen and nothing else.
  if (config.frontendDist) {
    const fontHost = new URL(config.fontOrigin).hostname;
    const font = fontRouter(config.frontendDist);
    app.use((req, res, next) => (req.hostname === fontHost ? font(req, res, next) : next()));
  }

  // Better Auth reads the raw body. Mounting this after express.json() leaves
  // the client stuck in a permanent pending state.
  if (auth) {
    app.all(
      '/api/auth/*splat',
      (req, res, next) => {
        res.setHeader('Cache-Control', 'no-store');
        const route = req.path.slice('/api/auth'.length);
        const allowed =
          /^\/(get-session|sign-out|sign-in\/social|link-social|list-accounts|delete-user|callback\/(google|github|huggingface)|passkey\/(generate-register-options|verify-registration|generate-authenticate-options|verify-authentication|list-user-passkeys|delete-passkey)|error)\/?$/.test(
            route,
          );
        if (!allowed) return res.status(404).json({ ok: false, error: 'Not found' });
        return next();
      },
      toNodeHandler(auth),
    );
  }

  // JSON body parsing for the product routes. Mounted here rather than
  // globally so the static-site path stays untouched. A full batch of usage
  // events is larger than any other body, then an install report at the
  // bounds of its lists.
  app.use('/api/telemetry', express.json({ limit: '512kb' }));
  app.use('/api/install-reports', express.json({ limit: '256kb' }));
  app.use('/api', express.json({ limit: '64kb' }));

  app.use('/api', healthRouter);
  app.use('/api', adminRouter);
  app.use('/api', linkRouter);
  app.use('/api', directoryRouter);
  app.use('/api', signInRouter);
  app.use('/api', enterpriseRouter);
  app.use('/api', docsFeedbackRouter);
  app.use('/api', reportsRouter);
  app.use('/api', installReportsRouter);
  app.use('/api', telemetryRouter);
  app.use('/api', marketRouter);
  app.use('/api', modelsRouter);

  // Unknown /api routes → JSON 404.
  app.use('/api', (_req, res) => res.status(404).json({ ok: false, error: 'Not found' }));

  // The Marketplace's pages are the site's frames filled from the live
  // catalogue on every request; then the site takes every path the api does
  // not: its pages, its files, and its own 404. Every page is cut from the
  // built `index.html`, so its inline scripts are the ones of every page.
  if (config.frontendDist) {
    const policy = contentSecurityPolicy(
      inlineScriptsOf(readFileSync(path.join(config.frontendDist, 'index.html'), 'utf8')),
    );
    app.use((_req, res, next) => {
      res.setHeader('Content-Security-Policy', policy);
      next();
    });
    app.use(openapiRouter);
    app.use(marketSiteRouter(config.frontendDist));
    app.use(siteRouter(config.frontendDist));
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
          error:
            status === 413
              ? 'Request body too large'
              : status === 404
                ? 'Not found'
                : 'Invalid request body',
        });
      }
      console.error('[api] unhandled error:', err);
      return res.status(500).json({ ok: false, error: 'Internal server error' });
    },
  );

  return app;
}
