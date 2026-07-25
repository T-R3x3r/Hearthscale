import {
  createDatabase,
  createPool,
  migrateToLatest,
  type Database,
  type DbPool,
} from '@hearthscale/db';
import { config } from '../config.js';

let cached: { db: Database; pool: DbPool } | null = null;
let migrated: Promise<void> | null = null;

/**
 * Lazily open the pool, memoised.
 *
 * Returns `null` when `DATABASE_URL` is unset, which keeps the fail-soft rule
 * in `docs/ARCHITECTURE.md` §4: the marketing site must boot and serve with no
 * database at all. Product routes check for null and answer 503 rather than
 * crashing the process that also serves the landing page.
 */
export function getDb(): Database | null {
  if (!config.databaseUrl) return null;
  if (!cached) {
    const pool = createPool({ connectionString: config.databaseUrl });
    cached = { db: createDatabase(pool), pool };
  }
  return cached.db;
}

/**
 * Apply migrations once per process. Idempotent and safe to call on startup;
 * a no-op when there is no database configured.
 */
export function runMigrations(): Promise<void> {
  const db = getDb();
  if (!db) return Promise.resolve();
  migrated ??= migrateToLatest(db);
  return migrated;
}

/** Release the pool — used by graceful shutdown and by tests. */
export async function closeDb(): Promise<void> {
  if (!cached) return;
  const { pool } = cached;
  cached = null;
  migrated = null;
  await pool.end();
}
