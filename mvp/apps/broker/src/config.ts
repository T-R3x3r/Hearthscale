import { z } from "zod";

/**
 * All tuneables come from the environment so the same image runs in dev,
 * integration tests, and production. Parsed once at startup — a bad value
 * should crash the process immediately, not surface as a weird timeout later.
 */
const configSchema = z.object({
  host: z.string().min(1),
  port: z.int().positive(),
  logLevel: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]),

  /** A device is marked offline this long after its last heartbeat (protocol: 30 s). */
  heartbeatTimeoutMs: z.int().positive(),
  /** A device socket is closed if `device.hello` does not arrive this fast. */
  helloTimeoutMs: z.int().positive(),
  /** Pairing codes are single-use and expire after this long (protocol: 10 min). */
  pairingCodeTtlMs: z.int().positive(),
  /** Advertised to the client in the `/pair/init` response. */
  pairingPollIntervalSeconds: z.int().positive(),
  /** An inference request with no terminal message by now fails with TIMEOUT. */
  requestTimeoutMs: z.int().positive(),

  /** Better Auth session cookie the browser presents on the relay socket. */
  sessionCookieName: z.string().min(1),
  /** Shared secret the web app sends on internal endpoints (`/pair/confirm`). */
  internalApiSecret: z.string().min(16),
  /**
   * Origins allowed to open a relay socket. WebSocket handshakes are not
   * covered by CORS but do carry cookies, so this is the check that stops
   * another site from opening a relay socket as a signed-in user. Empty means
   * "allow any", which is for local development only.
   */
  allowedOrigins: z.array(z.string().min(1)),
});

export type Config = z.infer<typeof configSchema>;

function num(value: string | undefined, fallback: number): number {
  if (value === undefined || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = configSchema.safeParse({
    host: env.HOST ?? "0.0.0.0",
    port: num(env.PORT, 8080),
    logLevel: env.LOG_LEVEL ?? "info",

    heartbeatTimeoutMs: num(env.HEARTBEAT_TIMEOUT_MS, 30_000),
    helloTimeoutMs: num(env.HELLO_TIMEOUT_MS, 10_000),
    pairingCodeTtlMs: num(env.PAIRING_CODE_TTL_MS, 600_000),
    pairingPollIntervalSeconds: num(env.PAIRING_POLL_INTERVAL_SECONDS, 5),
    requestTimeoutMs: num(env.REQUEST_TIMEOUT_MS, 120_000),

    sessionCookieName: env.SESSION_COOKIE_NAME ?? "better-auth.session_token",
    internalApiSecret: env.INTERNAL_API_SECRET ?? "",
    allowedOrigins: (env.ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0),
  });

  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`invalid broker configuration: ${detail}`);
  }
  return parsed.data;
}
