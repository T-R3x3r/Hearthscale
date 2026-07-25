/**
 * Central typed config. ALL `process.env` access happens here, once, into a
 * frozen object with safe defaults so the app boots with nothing set.
 */

const port = Number(process.env.PORT ?? 3001);

export const config = {
  port,
  nodeEnv: process.env.NODE_ENV ?? 'development',

  /** Where the built SPA lives at runtime. The Dockerfile sets this; in dev it's
   *  unset and Vite serves the frontend instead. */
  frontendDist: process.env.FRONTEND_DIST ?? '',

  /** Postgres. Unset ⇒ the site still boots; product routes answer 503. */
  databaseUrl: process.env.DATABASE_URL ?? '',

  /** Broker base URL for server-to-server calls (pairing confirm, disconnect). */
  brokerUrl: process.env.BROKER_URL ?? 'http://127.0.0.1:8080',
  /** Shared secret for the broker's `/internal/*` endpoints. */
  internalApiSecret: process.env.INTERNAL_API_SECRET ?? '',
} as const;

export const hasDatabase = (): boolean => config.databaseUrl !== '';
export const hasBrokerCredentials = (): boolean => config.internalApiSecret !== '';
