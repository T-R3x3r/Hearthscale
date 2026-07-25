import { randomUUID } from 'node:crypto';
import {
  createDatabase,
  createPool,
  migrateToLatest,
  user,
  type Database,
  type DbPool,
} from '@hearthscale/db';

/**
 * Where the store tests find Postgres. `docker compose up -d postgres` serves
 * this locally; CI provides it as a service container.
 *
 * Port 5433, not 5432, so a Postgres already running for another project can't
 * be silently written to.
 */
export const TEST_DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5433/hearthscale';

export interface TestDatabase {
  db: Database;
  pool: DbPool;
  /** Devices and pairing codes are FK-bound to `user`, so tests need real rows. */
  seedUser(userId: string): Promise<void>;
  truncate(): Promise<void>;
  close(): Promise<void>;
}

/**
 * Connect, migrate, and hand back a handle.
 *
 * Deliberately throws rather than skipping when Postgres is absent: the whole
 * point of these tests is that the Postgres adapter behaves identically to the
 * in-memory one, and a suite that quietly skips that proves nothing. The error
 * says how to fix it.
 */
export async function connectTestDatabase(): Promise<TestDatabase> {
  const pool = createPool({ connectionString: TEST_DATABASE_URL, max: 4 });

  try {
    await pool.query('select 1');
  } catch (cause) {
    await pool.end().catch(() => undefined);
    throw new Error(
      `cannot reach Postgres at ${TEST_DATABASE_URL}.\n` +
        'The store contract tests run against a real database on purpose.\n' +
        'Start one with:  docker compose up -d postgres',
      { cause },
    );
  }

  const db = createDatabase(pool);
  await migrateToLatest(db);

  return {
    db,
    pool,
    async seedUser(userId: string) {
      await db
        .insert(user)
        .values({
          id: userId,
          name: `Test ${userId}`,
          email: `${userId}-${randomUUID()}@example.test`,
        })
        .onConflictDoNothing();
    },
    async truncate() {
      // One statement, so FK order doesn't matter and nothing is left behind
      // between tests.
      await pool.query(
        'truncate table hearthscale."user", hearthscale.device, hearthscale.pairing_code, hearthscale.session restart identity cascade',
      );
    },
    async close() {
      await pool.end();
    },
  };
}
