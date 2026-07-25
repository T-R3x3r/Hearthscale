import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

export type Database = NodePgDatabase<typeof schema>;
/** Re-exported so consumers don't need a direct `pg` dependency for the type. */
export type DbPool = pg.Pool;

export interface ConnectOptions {
  connectionString: string;
  /** Pool ceiling. The broker holds long-lived sockets, not long-lived queries. */
  max?: number;
}

/**
 * Connections per process when the caller doesn't say.
 *
 * The instance is shared with another project (`docs/DATABASE-SETUP.md` §1), so
 * the connection budget is not ours alone: two services at `pg`'s default of 10
 * would take 20 before the co-tenant gets any. Five each, as the setup doc
 * specifies.
 */
const DEFAULT_POOL_MAX = 5;

// `URL.hostname` keeps the brackets on an IPv6 literal, so both spellings are listed.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function isLocalConnection(connectionString: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

/**
 * Build a pool pinned to the `hearthscale` schema.
 *
 * Two details are load-bearing for PlanetScale, which is where this runs
 * (`docs/ARCHITECTURE.md` §5):
 *
 * - `search_path` is pinned so unqualified queries can only ever see our
 *   schema, matching the isolation the schema itself provides.
 * - PlanetScale's connection strings carry `sslmode`/`sslcert` parameters that
 *   `pg` does not understand, so they are stripped and TLS is configured
 *   through the client option instead.
 */
export function createPool(options: ConnectOptions): pg.Pool {
  const { url, ssl } = normalizeConnectionString(options.connectionString);
  return new pg.Pool({
    connectionString: url,
    ...(ssl ? { ssl: { rejectUnauthorized: false } } : {}),
    max: options.max ?? DEFAULT_POOL_MAX,
    options: '-c search_path=hearthscale',
  });
}

export function createDatabase(pool: pg.Pool): Database {
  return drizzle(pool, { schema });
}

/**
 * Strip libpq-style TLS parameters `pg` rejects, and report whether TLS is on.
 *
 * TLS is decided by the **host**, not by whether the URL happens to carry an
 * `sslmode` param: a remote database must never be reached in plaintext just
 * because someone trimmed the query string. `sslmode=disable` still wins, and
 * localhost still connects without TLS so the docker-compose Postgres works.
 */
export function normalizeConnectionString(connectionString: string): {
  url: string;
  ssl: boolean;
} {
  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    // Not a URL we can reason about — hand it back untouched rather than
    // corrupting something that might still work.
    return { url: connectionString, ssl: false };
  }

  const sslMode = parsed.searchParams.get('sslmode');
  const ssl = sslMode !== 'disable' && (sslMode !== null || !LOCAL_HOSTS.has(parsed.hostname));
  for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert']) {
    parsed.searchParams.delete(key);
  }
  return { url: parsed.toString(), ssl };
}
