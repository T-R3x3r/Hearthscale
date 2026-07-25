/**
 * Central typed config. ALL `process.env` access happens here, once, into a
 * frozen object with safe defaults so the app boots with nothing set.
 */

const port = Number(process.env.PORT ?? 3001);
const publicUrl = (process.env.PUBLIC_URL ?? 'http://localhost:5173').replace(/\/+$/, '');
const siteDomain = (process.env.SITE_DOMAIN ?? '').replace(/^\./, '').trim();

export const config = {
  port,
  nodeEnv: process.env.NODE_ENV ?? 'development',
  production: process.env.NODE_ENV === 'production',

  /** Where the built SPA lives at runtime. The Dockerfile sets this; in dev it's
   *  unset and Vite serves the frontend instead. */
  frontendDist: process.env.FRONTEND_DIST ?? '',

  /** Postgres. Unset ⇒ the site still boots; product routes answer 503. */
  databaseUrl: process.env.DATABASE_URL ?? '',

  /** Broker base URL for server-to-server calls (pairing confirm, disconnect). */
  brokerUrl: process.env.BROKER_URL ?? 'http://127.0.0.1:8080',
  /** Shared secret for the broker's `/internal/*` endpoints. */
  internalApiSecret: process.env.INTERNAL_API_SECRET ?? '',

  /** Canonical origin Better Auth uses to construct Google's callback URL. */
  publicUrl,
  /** Apex domain used to share the session with `broker.<domain>`. */
  siteDomain,
  // Trimmed: these three are pasted by hand into secret stores, and a stray
  // leading space in GOOGLE_CLIENT_ID reaches Google as a different client
  // ("invalid_client"), which is expensive to diagnose from the outside.
  auth: {
    secret: (process.env.BETTER_AUTH_SECRET ?? '').trim(),
    googleClientId: (process.env.GOOGLE_CLIENT_ID ?? '').trim(),
    googleClientSecret: (process.env.GOOGLE_CLIENT_SECRET ?? '').trim(),
  },
  /** Both public surfaces may initiate auth and receive its final redirect. */
  trustedOrigins: [
    publicUrl,
    ...(siteDomain ? [`https://${siteDomain}`, `https://app.${siteDomain}`] : []),
  ].filter((origin, index, all) => all.indexOf(origin) === index),
} as const;

export const hasDatabase = (): boolean => config.databaseUrl !== '';
export const hasBrokerCredentials = (): boolean => config.internalApiSecret !== '';

/** Better Auth is all-or-nothing; the marketing site remains available otherwise. */
export const hasAuth = (): boolean =>
  hasDatabase() &&
  config.auth.secret.length >= 32 &&
  config.auth.googleClientId !== '' &&
  config.auth.googleClientSecret !== '';
