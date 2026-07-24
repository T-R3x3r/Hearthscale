/**
 * Central typed config. ALL `process.env` access happens here (except the DB
 * client, which reads DATABASE_URL directly), once, into a frozen object with
 * safe defaults so the app boots even when nothing is set — the site then
 * degrades to a static page with no backend. Nothing else reads process.env.
 */

const port = Number(process.env.PORT ?? 3001);

export const config = {
  port,
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProd: process.env.NODE_ENV === 'production',

  /** Canonical public origin, e.g. https://hearthscale.com. Trailing slash stripped. */
  publicUrl: (process.env.PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/$/, ''),
  /** Apex domain; scopes the session cookie across subdomains when set. */
  siteDomain: process.env.SITE_DOMAIN ?? '',

  /** Where the built SPA lives at runtime. In the container the Dockerfile sets
   *  this; in dev it's unset and Vite serves the frontend instead. */
  frontendDist: process.env.FRONTEND_DIST ?? '',

  /** Better Auth (see auth.ts). */
  auth: {
    secret: process.env.BETTER_AUTH_SECRET ?? '',
    googleClientId: process.env.GOOGLE_CLIENT_ID ?? '',
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
  },

  /** Comma-separated allowlist of admin emails (privileged actions). */
  adminEmails: (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
} as const;

export function isDbConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

/** Better Auth needs the DB, a secret, and a Google OAuth client to be usable. */
export function isAuthConfigured(): boolean {
  return Boolean(
    isDbConfigured() &&
      config.auth.secret &&
      config.auth.googleClientId &&
      config.auth.googleClientSecret,
  );
}

export function isAdminEmail(email: string): boolean {
  return config.adminEmails.includes(email.trim().toLowerCase());
}
