// Temporary manual-verification seed — not part of the suite. Seeds the e2e
// user/session plus a device row for a REAL hearthd (run with --token), and
// prints the signed session cookie for a hand-driven browser.
import { createHash } from 'node:crypto';
import { makeSignature } from 'better-auth/crypto';
import { createDatabase, createPool, migrateToLatest } from '../../../../packages/db/src/index.ts';
import { E2E_AUTH_SECRET, E2E_DATABASE_URL, E2E_SESSION, E2E_USER } from './constants.ts';

const REAL_DEVICE = {
  id: '00000000-0000-4000-8000-000000000003',
  token: 'tok_real_hearthd_device',
  name: 'Real Windows Box',
};

const pool = createPool({ connectionString: E2E_DATABASE_URL, max: 1 });
await migrateToLatest(createDatabase(pool));

await pool.query('delete from hearthscale."user" where id = $1 or email = $2', [
  E2E_USER.id,
  E2E_USER.email,
]);
await pool.query(
  `insert into hearthscale."user" (id, name, email, email_verified, created_at, updated_at)
   values ($1, $2, $3, true, now(), now())`,
  [E2E_USER.id, E2E_USER.name, E2E_USER.email],
);
await pool.query(
  `insert into hearthscale.session (id, token, user_id, expires_at, created_at, updated_at)
   values ($1, $2, $3, now() + interval '12 hours', now(), now())`,
  [E2E_SESSION.id, E2E_SESSION.token, E2E_USER.id],
);
await pool.query(
  `insert into hearthscale.device (id, user_id, name, token_hash, online, models, created_at)
   values ($1, $2, $3, $4, false, '[]'::jsonb, now())
   on conflict (id) do update set token_hash = excluded.token_hash, user_id = excluded.user_id`,
  [
    REAL_DEVICE.id,
    E2E_USER.id,
    REAL_DEVICE.name,
    createHash('sha256').update(REAL_DEVICE.token, 'utf8').digest('hex'),
  ],
);
await pool.end();

const signature = await makeSignature(E2E_SESSION.token, E2E_AUTH_SECRET);
console.log(`COOKIE=${E2E_SESSION.token}.${signature}`);
console.log(`DEVICE_TOKEN=${REAL_DEVICE.token}`);
