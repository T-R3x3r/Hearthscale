import { createHash } from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createDatabase, createPool, migrateToLatest } from '../../../packages/db/src/index.ts';
import {
  E2E_BROKER_URL,
  E2E_DATABASE_URL,
  E2E_DEVICE,
  E2E_DEVICE_REPLY,
  E2E_NO_DEVICE_SESSION,
  E2E_NO_DEVICE_USER,
  E2E_OFFLINE_DEVICE,
  E2E_OFFLINE_SESSION,
  E2E_OFFLINE_USER,
  E2E_SESSION,
  E2E_USER,
} from './support/constants.ts';

const WORKSPACE_ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const FAKE_DEVICE_CLI = fileURLToPath(
  new URL('../../../packages/fake-device/dist/cli.js', import.meta.url),
);
const E2E_IDENTITIES = [
  { user: E2E_USER, session: E2E_SESSION },
  { user: E2E_NO_DEVICE_USER, session: E2E_NO_DEVICE_SESSION },
  { user: E2E_OFFLINE_USER, session: E2E_OFFLINE_SESSION },
] as const;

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
  let fakeDevice: ChildProcess | null = null;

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

    // Delete and recreate only these fixture identities. Never truncate a
    // developer's schema. The extra two users cover the root route's no-device
    // and all-offline branches without disturbing the live fake device.
    for (const identity of E2E_IDENTITIES) {
      await pool.query('delete from hearthscale."user" where id = $1 or email = $2', [
        identity.user.id,
        identity.user.email,
      ]);
      await pool.query(
        `insert into hearthscale."user"
          (id, name, email, email_verified, created_at, updated_at)
         values ($1, $2, $3, true, now(), now())`,
        [identity.user.id, identity.user.name, identity.user.email],
      );
      await pool.query(
        `insert into hearthscale.session
          (id, token, user_id, expires_at, created_at, updated_at)
         values ($1, $2, $3, now() + interval '1 hour', now(), now())`,
        [identity.session.id, identity.session.token, identity.user.id],
      );
    }

    await pool.query(
      `insert into hearthscale.device
        (id, user_id, name, token_hash, online, models, created_at)
       values ($1, $2, $3, $4, false, '[]'::jsonb, now())`,
      [
        E2E_DEVICE.id,
        E2E_USER.id,
        E2E_DEVICE.name,
        createHash('sha256').update(E2E_DEVICE.token, 'utf8').digest('hex'),
      ],
    );
    await pool.query(
      `insert into hearthscale.device
        (id, user_id, name, token_hash, online, models, created_at)
       values ($1, $2, $3, $4, false, '[]'::jsonb, now())`,
      [
        E2E_OFFLINE_DEVICE.id,
        E2E_OFFLINE_USER.id,
        E2E_OFFLINE_DEVICE.name,
        createHash('sha256').update(E2E_OFFLINE_DEVICE.token, 'utf8').digest('hex'),
      ],
    );

    // Playwright's webServer processes are ready before global setup runs.
    // Spawn the repo's real fixture against the real broker and wait for its
    // hello to reach the Postgres presence mirror.
    await waitForBroker();
    fakeDevice = spawn(
      process.execPath,
      [
        FAKE_DEVICE_CLI,
        '--broker',
        E2E_BROKER_URL,
        '--token',
        E2E_DEVICE.token,
        '--name',
        E2E_DEVICE.name,
        '--model',
        E2E_DEVICE.modelId,
        '--tps',
        '20',
        '--reply',
        E2E_DEVICE_REPLY,
      ],
      {
        cwd: WORKSPACE_ROOT,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    await waitForDeviceOnline(pool, fakeDevice);
  } catch (cause) {
    if (fakeDevice) await stopChild(fakeDevice);
    await pool.end();
    throw cause;
  }

  return async () => {
    try {
      if (fakeDevice) await stopChild(fakeDevice);
      for (const identity of E2E_IDENTITIES) {
        await pool.query('delete from hearthscale."user" where id = $1', [identity.user.id]);
      }
    } finally {
      await pool.end();
    }
  };
}

async function waitForBroker(): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${E2E_BROKER_URL}/healthz`);
      if (response.ok) return;
    } catch {
      // The web server may have reached the listen call but not accepted yet.
    }
    await delay(100);
  }
  throw new Error(`broker did not become ready at ${E2E_BROKER_URL}`);
}

async function waitForDeviceOnline(
  pool: ReturnType<typeof createPool>,
  child: ChildProcess,
): Promise<void> {
  let output = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    output = `${output}${chunk.toString('utf8')}`.slice(-4_000);
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    output = `${output}${chunk.toString('utf8')}`.slice(-4_000);
  });

  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`fake device exited with ${child.exitCode} before connecting:\n${output}`);
    }
    const result = await pool.query<{ online: boolean }>(
      'select online from hearthscale.device where id = $1',
      [E2E_DEVICE.id],
    );
    if (result.rows[0]?.online) return;
    await delay(100);
  }
  throw new Error(`fake device did not become online:\n${output}`);
}

async function stopChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGTERM');
  const stopped = await Promise.race([
    new Promise<true>((resolve) => child.once('exit', () => resolve(true))),
    delay(2_000).then(() => false),
  ]);
  if (!stopped) child.kill('SIGKILL');
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
