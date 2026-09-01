/**
 * Central typed config. ALL `process.env` access happens here, once, into a
 * frozen object with safe defaults so the app boots with nothing set.
 */

const port = Number(process.env.PORT ?? 3001);
const nodeEnv = process.env.NODE_ENV ?? 'development';
const publicUrl = (process.env.PUBLIC_URL ?? 'http://localhost:5173').replace(/\/+$/, '');
const siteDomain = (process.env.SITE_DOMAIN ?? '').replace(/^\./, '').trim();
const configuredBrowserBrokerUrl = (process.env.PUBLIC_BROKER_URL ?? '').trim();
const browserBrokerCandidate =
  configuredBrowserBrokerUrl ||
  (siteDomain
    ? `wss://broker.${siteDomain}`
    : nodeEnv === 'production'
      ? ''
      : 'ws://127.0.0.1:8080');
const browserBrokerUrl = normaliseWebSocketOrigin(browserBrokerCandidate);

export const config = {
  port,
  nodeEnv,
  production: nodeEnv === 'production',

  /** Where the built site lives at runtime, when deployed beside the api; in dev it is
   *  unset and Vite serves the frontend instead. */
  frontendDist: process.env.FRONTEND_DIST ?? '',

  /** Signed macOS installer baked into the app image by the deploy workflow.
   *  It deliberately sits outside `frontendDist`, so only the authenticated
   *  download route can serve it. */
  clientDmgPath: process.env.CLIENT_DMG_PATH ?? '',

  /** The Windows installer, staged the same way. Unset (503 from its route)
   *  until the first dual client release is baked into an image — deploys
   *  from older releases carry only the DMG. */
  clientWindowsExePath: process.env.CLIENT_WINDOWS_EXE_PATH ?? '',

  /** Postgres. Unset ⇒ the site still boots; product routes answer 503. */
  databaseUrl: process.env.DATABASE_URL ?? '',

  /** Broker base URL for server-to-server calls (pairing confirm, disconnect). */
  brokerUrl: process.env.BROKER_URL ?? 'http://127.0.0.1:8080',
  /**
   * Public WebSocket origin returned to the SPA. This is deliberately separate
   * from `brokerUrl`: the API may reach `http://broker:8080` inside a container
   * network while a browser must use `wss://broker.<site-domain>`.
   *
   * An unconfigured production site keeps serving the marketing surface and
   * reports chat as unavailable instead of pointing a browser at localhost.
   */
  browserBrokerUrl,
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
  /**
   * Bootstrap for `/admin`. The `user.role` column is the real source of
   * truth; this exists because the first admin cannot be granted through the
   * UI, and hand-editing production Postgres to get one is worse than an env
   * var. Comma-separated, matched case-insensitively against the account's
   * email. Anyone listed is an admin whether or not their row says so.
   */
  adminEmails: (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email !== ''),

  /**
   * Every public surface may initiate auth and receive its final redirect.
   *
   * `admin.` is here because the operator console signs in on its own host:
   * Better Auth validates the browser's Origin and the `callbackURL` against
   * this list. Google is unaffected — the OAuth redirect URI comes from
   * `baseURL` (the app host) whichever surface started the flow.
   */
  trustedOrigins: [
    publicUrl,
    ...(siteDomain
      ? [`https://${siteDomain}`, `https://app.${siteDomain}`, `https://admin.${siteDomain}`]
      : []),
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

function normaliseWebSocketOrigin(value: string): string {
  if (value === '') return '';
  try {
    const url = new URL(value);
    if ((url.protocol !== 'ws:' && url.protocol !== 'wss:') || url.pathname !== '/') return '';
    return url.toString().replace(/\/+$/, '');
  } catch {
    // Invalid deployment config must not take down the marketing site.
    return '';
  }
}
