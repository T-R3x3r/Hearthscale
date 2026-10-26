import { createDatabase, createPool, migrateToLatest, type Database } from '@hearthscale/db';
import { config } from '../config.js';

let cached: Database | null = null;
let migrated: Promise<void> | null = null;
let ready = false;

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
 * Apply migrations until they land once per process. Idempotent and safe to
 * call on startup; a no-op when there is no database configured. A failed
 * run is forgotten, so the next call tries again.
 */
export function runMigrations(): Promise<void> {
  const db = getDb();
  if (!db) return Promise.resolve();
  migrated ??= migrateToLatest(db).then(
    () => {
      ready = true;
    },
    (err: unknown) => {
      migrated = null;
      throw err;
    },
  );
  return migrated;
}

/** Whether the product routes can run: there is no database, or its schema
 *  is at the latest migration. */
export const schemaReady = (): boolean => !config.databaseUrl || ready;
