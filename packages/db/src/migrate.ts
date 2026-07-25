import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Database } from './client.js';

/** Committed SQL lives beside the built output, hence the `../drizzle` hop. */
export const MIGRATIONS_DIR = fileURLToPath(new URL('../drizzle', import.meta.url));

/**
 * Apply every outstanding migration. Idempotent, so it is safe to call on every
 * container start — which is how it runs in production
 * (`docs/ARCHITECTURE.md` §5).
 *
 * The journal lands in our own schema too, so a co-tenant project sharing this
 * database never sees it.
 */
export async function migrateToLatest(db: Database): Promise<void> {
  // Deliberately no `CREATE SCHEMA` here: the first migration already contains
  // one, and issuing it twice fails with "schema already exists". Drizzle
  // creates the schema it needs for its own journal.
  await migrate(db, { migrationsFolder: MIGRATIONS_DIR, migrationsSchema: 'hearthscale' });
}
