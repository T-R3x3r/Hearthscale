import { createDatabase, createPool, migrateToLatest, type Database } from '@hearthscale/db';
import { config } from '../config.js';

let cached: Database | null = null;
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

/** Apply the migrations; a no-op when there is no database configured. */
export async function runMigrations(): Promise<void> {
  const db = getDb();
  if (!db) return;
  await migrateToLatest(db);
  ready = true;
}

/** Whether the product routes can run: there is no database, or its schema
 *  is at the latest migration. */
export const schemaReady = (): boolean => !config.databaseUrl || ready;
