import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

/** Re-exported so consumers don't need a direct `pg` dependency for the type. */
export type DbPool = pg.Pool;

export interface ConnectOptions {
  connectionString: string;
  /** Pool ceiling. The broker holds long-lived sockets, not long-lived queries. */
  max?: number;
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
    ...(options.max !== undefined ? { max: options.max } : {}),
    options: '-c search_path=hearthscale',
  });
}

export function createDatabase(pool: pg.Pool) {
  return drizzle(pool, { schema });
}

/** The handle `createDatabase` builds — the drizzle instance plus the
 *  `$client` pool it wraps, which the migrator uses for its advisory lock. */
export type Database = ReturnType<typeof createDatabase>;

/** Strip libpq-style TLS parameters `pg` rejects, and report whether TLS is on. */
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
  const ssl = sslMode !== null && sslMode !== 'disable';
  for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert']) {
    parsed.searchParams.delete(key);
  }
  return { url: parsed.toString(), ssl };
}
