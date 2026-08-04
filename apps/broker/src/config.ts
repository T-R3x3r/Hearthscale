import { z } from 'zod';

/**
 * All tuneables come from the environment so the same image runs in dev,
 * integration tests, and production. Parsed once at startup — a bad value
 * should crash the process immediately, not surface as a weird timeout later.
 */
const configSchema = z.object({
  host: z.string().min(1),
  port: z.int().positive(),
  logLevel: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']),
  /** Production tightens several defaults from "convenient" to "safe". */
  production: z.boolean(),

  /** A device is marked offline this long after its last heartbeat (protocol: 30 s). */
  heartbeatTimeoutMs: z.int().positive(),
  /** A device socket is closed if `device.hello` does not arrive this fast. */
  helloTimeoutMs: z.int().positive(),
  /** Pairing codes are single-use and expire after this long (protocol: 10 min). */
  pairingCodeTtlMs: z.int().positive(),
  /** Advertised to the client in the `/pair/init` response. */
  pairingPollIntervalSeconds: z.int().positive(),
  /**
   * A request whose device has been silent this long fails with TIMEOUT. Idle,
   * not absolute: every chunk and part re-arms it, so a long agent turn
   * survives while a dead device still fails fast.
   */
  idleTimeoutMs: z.int().positive(),

  /** Better Auth session cookie the browser presents on the relay socket. */
  sessionCookieName: z.string().min(1),
  /** Better Auth's signing secret, shared only so the cookie HMAC can be verified. */
  betterAuthSecret: z.string().min(32),
  /** Shared secret the web app sends on internal endpoints (`/internal/*`). */
  internalApiSecret: z.string().min(16),
  /**
   * Origins allowed to open a relay socket. WebSocket handshakes are not
   * covered by CORS but do carry cookies, so this is the check that stops
   * another site from opening a relay socket as a signed-in user. Empty means
   * "allow any" and is refused outright in production.
   */
  allowedOrigins: z.array(z.string().min(1)),
  /**
   * What Fastify should trust `X-Forwarded-For` from. The deployment is
   * Cloudflare → tunnel → Caddy → broker over localhost, so without this every
   * caller looks like `127.0.0.1` and the pairing rate limiter degenerates into
   * one global bucket. `true` trusts any hop (fine when nothing but the local
   * proxy can reach the port); a CIDR list is stricter.
   */
  trustProxy: z.union([z.boolean(), z.array(z.string().min(1))]),

  /** How often to ping idle sockets so proxies don't drop them. */
  keepaliveIntervalMs: z.int().positive(),
  /** A socket that hasn't ponged within this window is dropped. */
  keepaliveTimeoutMs: z.int().positive(),
  /** How often an open relay socket re-checks that its session still exists. */
  sessionRecheckIntervalMs: z.int().positive(),

  /** Most in-flight inference requests one account may have at once. */
  maxConcurrentRequestsPerUser: z.int().positive(),
  /** Most simultaneous relay sockets one account may hold. */
  maxRelayConnectionsPerUser: z.int().positive(),
});

export type Config = z.infer<typeof configSchema>;

function num(value: string | undefined, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

/** `TRUST_PROXY` accepts `true`/`false` or a comma-separated list of CIDRs. */
function parseTrustProxy(value: string | undefined, production: boolean): boolean | string[] {
  if (value === undefined || value.trim() === '') {
    // Behind the tunnel the only thing that can reach this port is the local
    // proxy, so trusting it by default in production is right — and getting
    // real client IPs is what makes the pairing rate limiter meaningful.
    return production;
  }
  const trimmed = value.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  return trimmed
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = (env.NODE_ENV ?? '') === 'production';

  const parsed = configSchema.safeParse({
    host: env.HOST ?? '0.0.0.0',
    port: num(env.PORT, 8080),
    logLevel: env.LOG_LEVEL ?? 'info',
    production,

    heartbeatTimeoutMs: num(env.HEARTBEAT_TIMEOUT_MS, 30_000),
    helloTimeoutMs: num(env.HELLO_TIMEOUT_MS, 10_000),
    pairingCodeTtlMs: num(env.PAIRING_CODE_TTL_MS, 600_000),
    pairingPollIntervalSeconds: num(env.PAIRING_POLL_INTERVAL_SECONDS, 5),
    idleTimeoutMs: num(env.IDLE_TIMEOUT_MS, 120_000),

    sessionCookieName: env.SESSION_COOKIE_NAME ?? 'better-auth.session_token',
    betterAuthSecret: env.BETTER_AUTH_SECRET ?? '',
    internalApiSecret: env.INTERNAL_API_SECRET ?? '',
    allowedOrigins: (env.ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0),
    trustProxy: parseTrustProxy(env.TRUST_PROXY, production),

    // Cloudflare drops idle proxied WebSockets; 30 s is comfortably under any
    // documented idle window and costs a couple of frames a minute.
    keepaliveIntervalMs: num(env.KEEPALIVE_INTERVAL_MS, 30_000),
    keepaliveTimeoutMs: num(env.KEEPALIVE_TIMEOUT_MS, 90_000),
    sessionRecheckIntervalMs: num(env.SESSION_RECHECK_INTERVAL_MS, 300_000),

    maxConcurrentRequestsPerUser: num(env.MAX_CONCURRENT_REQUESTS_PER_USER, 8),
    maxRelayConnectionsPerUser: num(env.MAX_RELAY_CONNECTIONS_PER_USER, 10),
  });

  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`invalid broker configuration: ${detail}`);
  }

  // Fail closed rather than warn-and-continue: an empty allowlist lets any site
  // open a relay socket with a signed-in user's cookie, and a warning in a log
  // nobody reads is not a control.
  if (parsed.data.production && parsed.data.allowedOrigins.length === 0) {
    throw new Error(
      'invalid broker configuration: ALLOWED_ORIGINS must be set in production — ' +
        'an empty allowlist permits any origin to open an authenticated relay socket',
    );
  }

  return parsed.data;
}
