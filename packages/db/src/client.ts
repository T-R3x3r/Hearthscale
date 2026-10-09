import type tls from 'node:tls';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

interface ConnectOptions {
  connectionString: string;
  /** Pool ceiling. */
  max?: number;
}

/**
 * Build a pool pinned to the `hearthscale` schema.
 *
 * Two details are load-bearing for PlanetScale, which is where this runs:
 *
 * - `search_path` is pinned so unqualified queries can only ever see our
 *   schema, matching the isolation the schema itself provides.
 * - PlanetScale's connection strings carry `sslmode`/`sslcert` parameters that
 *   `pg` does not understand, so they are stripped and TLS is configured
 *   through the client option instead.
 *
 * An idle connection that the server ends is logged and dropped; the next
 * query opens a new one.
 */
export function createPool(options: ConnectOptions): pg.Pool {
  const { url, ssl } = normalizeConnectionString(options.connectionString);
  const pool = new pg.Pool({
    connectionString: url,
    ...(ssl && { ssl }),
    ...(options.max !== undefined ? { max: options.max } : {}),
    options: '-c search_path=hearthscale',
  });
  pool.on('error', (error) => console.error('[db] an idle connection failed:', error.message));
  return pool;
}

export function createDatabase(pool: pg.Pool) {
  return drizzle(pool, { schema });
}

/** The handle `createDatabase` builds — the drizzle instance plus the
 *  `$client` pool it wraps, which the migrator uses for its advisory lock. */
export type Database = ReturnType<typeof createDatabase>;

/** Strip libpq-style TLS parameters `pg` rejects, and give the TLS options
 *  that `sslmode` names: `verify-full` checks the certificate and the host
 *  name, `verify-ca` the certificate alone, and any other mode but
 *  `disable` encrypts without a check. */
function normalizeConnectionString(connectionString: string): {
  url: string;
  ssl: tls.ConnectionOptions | null;
} {
  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    // Not a URL we can reason about — hand it back untouched rather than
    // corrupting something that might still work.
    return { url: connectionString, ssl: null };
  }

  const sslMode = parsed.searchParams.get('sslmode');
  for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert']) {
    parsed.searchParams.delete(key);
  }
  const ssl =
    sslMode === null || sslMode === 'disable'
      ? null
      : sslMode === 'verify-full'
        ? { rejectUnauthorized: true }
        : sslMode === 'verify-ca'
          ? { rejectUnauthorized: true, checkServerIdentity: () => undefined }
          : { rejectUnauthorized: false };
  return { url: parsed.toString(), ssl };
}
