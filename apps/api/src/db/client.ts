import { createDatabase, createPool, migrateToLatest, type Database } from '@hearthscale/db';
import { config } from '../config.js';

let cached: Database | null = null;
let migrated: Promise<void> | null = null;

/**
 * Lazily open the pool, memoised.
 *
 * Returns `null` when `DATABASE_URL` is unset: the api boots with no database
 * at all, and product routes check for null and answer 503 rather than crash
 * the process.
 */
export function getDb(): Database | null {
  if (!config.databaseUrl) return null;
  cached ??= createDatabase(createPool({ connectionString: config.databaseUrl }));
  return cached;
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
