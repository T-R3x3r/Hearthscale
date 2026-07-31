/**
 * Seed a local development session — the way in when Google sign-in is not
 * available on this machine.
 *
 * It writes the same `user` + `session` rows Better Auth writes after a real
 * OAuth round trip, then prints the signed cookie value. Nothing is bypassed:
 * the API still verifies that cookie through Better Auth, still checks expiry
 * and revocation in Postgres, and product routes still answer 401 without it.
 * This is the Playwright fixture's trick (`apps/web/e2e/global-setup.ts`),
 * hoisted into something a human can run — and, like that fixture, it adds no
 * code to the production path.
 *
 * The one thing it cannot fake is Google's external callback and token
 * exchange; that stays in `docs/DEPLOY.md`'s manual checklist.
 *
 *   pnpm dev:session                 # seed a session, print the cookie
 *   pnpm dev:session --device        # also seed a device for `fake-device`
 *
 * Refuses to run against a non-local database.
 */
import { createHash } from 'node:crypto';
import { makeSignature } from 'better-auth/crypto';
import { createDatabase, createPool, migrateToLatest } from '@hearthscale/db';

const USER = {
  id: 'local-dev-user',
  name: 'Local Dev',
  email: 'local-dev@hearthscale.test',
};
const SESSION = { id: 'local-dev-session', token: 'local-dev-session-token' };
const DEVICE = {
  id: '00000000-0000-4000-8000-0000000000aa',
  token: 'tok_local_dev_fake_device_token',
  name: 'Fake Mac mini',
};
const COOKIE_NAME = 'better-auth.session_token';

const databaseUrl = process.env.DATABASE_URL ?? '';
const secret = process.env.BETTER_AUTH_SECRET ?? '';
const withDevice = process.argv.includes('--device');

function fail(message) {
  console.error(`dev:session — ${message}`);
  process.exit(1);
}

if (!databaseUrl) fail('DATABASE_URL is not set. Copy .env.example to .env first.');
if (!secret) fail('BETTER_AUTH_SECRET is not set. Copy .env.example to .env first.');

// A signed cookie for a seeded user is a master key. Keep it impossible to
// point this at anything but a database on this machine.
const host = new URL(databaseUrl).hostname;
if (!['localhost', '127.0.0.1', '::1', 'postgres'].includes(host)) {
  fail(`refusing to seed a session into a non-local database (${host}).`);
}

const pool = createPool({ connectionString: databaseUrl, max: 2 });

try {
  await pool.query('select 1');
} catch (cause) {
  await pool.end();
  throw new Error(
    `cannot reach Postgres at ${databaseUrl}. Start one with: docker compose up -d postgres`,
    { cause },
  );
}

try {
  await migrateToLatest(createDatabase(pool));

  // Recreate only this identity — never truncate a developer's schema.
  await pool.query('delete from hearthscale."user" where id = $1 or email = $2', [
    USER.id,
    USER.email,
  ]);
  await pool.query(
    `insert into hearthscale."user" (id, name, email, email_verified, created_at, updated_at)
     values ($1, $2, $3, true, now(), now())`,
    [USER.id, USER.name, USER.email],
  );
  await pool.query(
    `insert into hearthscale.session (id, token, user_id, expires_at, created_at, updated_at)
     values ($1, $2, $3, now() + interval '30 days', now(), now())`,
    [SESSION.id, SESSION.token, USER.id],
  );

  if (withDevice) {
    await pool.query(
      `insert into hearthscale.device (id, user_id, name, token_hash, online, models, created_at)
       values ($1, $2, $3, $4, false, '[]'::jsonb, now())`,
      [
        DEVICE.id,
        USER.id,
        DEVICE.name,
        createHash('sha256').update(DEVICE.token, 'utf8').digest('hex'),
      ],
    );
  }

  const value = `${SESSION.token}.${await makeSignature(SESSION.token, secret)}`;
  const publicUrl = process.env.PUBLIC_URL ?? 'http://localhost:5173';

  console.log(`Seeded ${USER.email} — session valid for 30 days.\n`);
  console.log('Paste this into the browser console at %s, then reload:\n', publicUrl);
  console.log(`  document.cookie = '${COOKIE_NAME}=${value}; path=/'\n`);
  if (withDevice) {
    console.log('Bring its device online (pairing already done for you):\n');
    console.log(
      `  node packages/fake-device/dist/cli.js --broker ${process.env.BROKER_URL ?? 'http://127.0.0.1:8080'} --token ${DEVICE.token} --name "${DEVICE.name}" --tps 4\n`,
    );
  }
  if (!process.env.GOOGLE_CLIENT_ID) {
    console.log(
      'Note: GOOGLE_CLIENT_ID is empty, so the API mounts no auth routes at all and\n' +
        'this cookie will not resolve. Put any placeholder in .env — the seeded session\n' +
        'never reaches Google, it only needs Better Auth to be constructed.\n',
    );
  }
} finally {
  await pool.end();
}
