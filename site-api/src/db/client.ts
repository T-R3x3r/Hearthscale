/**
 * Drizzle + node-postgres client. Memoised, lazy, and fail-soft: returns `null`
 * when DATABASE_URL is unset so the site still serves statically with no backend.
 *
 * The connection is pinned to the `hearthscale` schema via search_path, so this
 * app can share a PlanetScale instance with other projects. PlanetScale (Vitess)
 * rejects libpq-only params as startup params, so we strip them from the URL and
 * pass ssl as a client option instead.
 */
import pg from 'pg';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from './schema.js';

export type Database = NodePgDatabase<typeof schema>;

export function isDbConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

function parseConnection(raw: string): { connectionString: string; ssl: pg.ClientConfig['ssl'] } {
  const url = new URL(raw);
  const sslmode = url.searchParams.get('sslmode') ?? '';
  for (const p of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey']) url.searchParams.delete(p);
  const isLocal = ['localhost', '127.0.0.1'].includes(url.hostname);
  const needsSsl = !isLocal && sslmode !== 'disable';
  return {
    connectionString: url.toString(),
    ssl: needsSsl ? { rejectUnauthorized: false } : false,
  };
}

let pool: pg.Pool | null = null;
let cached: Database | null = null;

export function getDb(): Database | null {
  if (cached) return cached;
  if (!isDbConfigured()) return null;
  const { connectionString, ssl } = parseConnection(process.env.DATABASE_URL!);
  pool = new pg.Pool({
    connectionString,
    ssl,
    max: 5,
    // Pin every connection to our schema so unqualified names resolve here and
    // never collide with a co-tenant project's tables.
    options: '-c search_path=hearthscale',
  });
  cached = drizzle(pool, { schema });
  return cached;
}

/** Raw pool accessor — Better Auth's Drizzle adapter shares the same pool. */
export function getPool(): pg.Pool | null {
  getDb();
  return pool;
}

export async function closeDb(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
    cached = null;
  }
}
