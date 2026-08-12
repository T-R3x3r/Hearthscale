import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Database } from './client.js';

/** Committed SQL lives beside the built output, hence the `../drizzle` hop. */
export const MIGRATIONS_DIR = fileURLToPath(new URL('../drizzle', import.meta.url));

/** One key for every process that migrates this schema. Arbitrary, but it must
 *  never change: two processes hashing different strings would not exclude
 *  each other. */
const MIGRATION_LOCK_KEY = 'hearthscale.migrations';

/**
 * Apply every outstanding migration. Idempotent, so it is safe to call on every
 * container start — which is how it runs in production
 * (`docs/ARCHITECTURE.md` §5).
 *
 * Both the API and the broker call this at boot, and a deploy starts them at
 * the same time. Drizzle's migrator takes no lock of its own: two processes
 * can read the journal concurrently, both see the same pending migration, and
 * both try to apply it — the slower one then dies at boot on "already
 * exists". The advisory lock serialises them; the second holder re-reads a
 * journal the first has already advanced and applies nothing.
 *
 * The lock is taken on a dedicated connection held for the whole run, because
 * advisory locks are per-session — a pooled query could lock on one
 * connection and migrate over another.
 *
 * The journal lands in our own schema too, so a co-tenant project sharing this
 * database never sees it.
 */
export async function migrateToLatest(db: Database): Promise<void> {
  const lock = await db.$client.connect();
  try {
    await lock.query('select pg_advisory_lock(hashtext($1))', [MIGRATION_LOCK_KEY]);
    try {
      // Deliberately no `CREATE SCHEMA` here: the first migration already
      // contains one, and issuing it twice fails with "schema already
      // exists". Drizzle creates the schema it needs for its own journal.
      await migrate(db, { migrationsFolder: MIGRATIONS_DIR, migrationsSchema: 'hearthscale' });
    } finally {
      await lock.query('select pg_advisory_unlock(hashtext($1))', [MIGRATION_LOCK_KEY]);
    }
  } finally {
    lock.release();
  }
}
