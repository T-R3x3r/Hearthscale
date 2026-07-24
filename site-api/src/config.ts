/**
 * Central typed config. ALL `process.env` access happens here, once, into a
 * frozen object with safe defaults so the app boots with nothing set.
 *
 * Static-site scope for now: no DB, no auth. When the API/dashboard arrives,
 * add its config here (the DB + Better Auth wiring lived here in git history).
 */

const port = Number(process.env.PORT ?? 3001);

export const config = {
  port,
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProd: process.env.NODE_ENV === 'production',

  /** Canonical public origin, e.g. https://hearthscale.com. Trailing slash stripped. */
  publicUrl: (process.env.PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/$/, ''),

  /** Where the built SPA lives at runtime. The Dockerfile sets this; in dev it's
   *  unset and Vite serves the frontend instead. */
  frontendDist: process.env.FRONTEND_DIST ?? '',
} as const;
