/**
 * Migrations run on startup (once per process, idempotent via Drizzle's journal)
 * and are a no-op when there's no DB. Also runnable standalone: `pnpm db:migrate`.
 *
 * The migration journal lives in the `hearthscale` schema so it never collides
 * with a co-tenant project sharing the same PlanetScale instance.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { getDb } from './client.js';

let done = false;

export async function ensureMigrations(): Promise<void> {
  if (done) return;
  const db = getDb();
  if (!db) {
    console.log('[db] no DATABASE_URL — skipping migrations, serving statically');
    done = true;
    return;
  }
  const here = path.dirname(fileURLToPath(import.meta.url));
  const migrationsFolder = path.resolve(here, '../../drizzle');
  await migrate(db, { migrationsFolder, migrationsSchema: 'hearthscale' });
  console.log('[db] migrations applied');
  done = true;
}

// Standalone runner (`pnpm db:migrate`).
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  ensureMigrations()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[db] migration failed:', err);
      process.exit(1);
    });
}
