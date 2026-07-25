import { createDatabase, createPool, migrateToLatest } from '../../../packages/db/src/index.ts';
import { E2E_DATABASE_URL, E2E_SESSION, E2E_USER } from './support/constants.ts';

/**
 * Seed the same user/session rows Better Auth creates after OAuth.
 *
 * The production app remains untouched: browser authentication still passes
 * through Better Auth's real session endpoint and signature validation. The
 * fixture only replaces Google's external redirect/code exchange, which cannot
 * run deterministically in CI.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  const pool = createPool({ connectionString: E2E_DATABASE_URL, max: 2 });

  try {
    await pool.query('select 1');
  } catch (cause) {
    await pool.end();
    throw new Error(
      `cannot reach Postgres at ${E2E_DATABASE_URL}. Start one with: docker compose up -d postgres`,
      { cause },
    );
  }

  try {
    await migrateToLatest(createDatabase(pool));

    // Delete only this fixture's identity. Never truncate a developer's schema.
    await pool.query('delete from hearthscale."user" where id = $1 or email = $2', [
      E2E_USER.id,
      E2E_USER.email,
    ]);
    await pool.query(
      `insert into hearthscale."user"
        (id, name, email, email_verified, created_at, updated_at)
       values ($1, $2, $3, true, now(), now())`,
      [E2E_USER.id, E2E_USER.name, E2E_USER.email],
    );
    await pool.query(
      `insert into hearthscale.session
        (id, token, user_id, expires_at, created_at, updated_at)
       values ($1, $2, $3, now() + interval '1 hour', now(), now())`,
      [E2E_SESSION.id, E2E_SESSION.token, E2E_USER.id],
    );
  } catch (cause) {
    await pool.end();
    throw cause;
  }

  return async () => {
    try {
      await pool.query('delete from hearthscale."user" where id = $1', [E2E_USER.id]);
    } finally {
      await pool.end();
    }
  };
}
