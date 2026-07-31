import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { makeSignature } from 'better-auth/crypto';
import {
  createDatabase,
  createPool,
  device,
  migrateToLatest,
  session,
  user,
} from '@hearthscale/db';
import type { Database, DbPool } from '@hearthscale/db';

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5433/hearthscale';

// The app reads config at import time, so the environment has to be set before
// the module graph loads.
process.env.DATABASE_URL = DATABASE_URL;
process.env.INTERNAL_API_SECRET = 'test-internal-secret-0123456789';
// Point the broker at a port nothing is listening on: unpairing must still
// succeed on the durable half when the broker is unreachable.
process.env.BROKER_URL = 'http://127.0.0.1:9';
process.env.PUBLIC_URL = 'http://localhost:5173';
process.env.BETTER_AUTH_SECRET = 'test-better-auth-secret-0123456789abcdef';
process.env.GOOGLE_CLIENT_ID = 'google-client-id.apps.googleusercontent.com';
process.env.GOOGLE_CLIENT_SECRET = 'google-client-secret';
process.env.CLIENT_DMG_PATH = fileURLToPath(
  new URL('./fixtures/hearth-client.fixture', import.meta.url),
);
process.env.CLIENT_WINDOWS_EXE_PATH = fileURLToPath(
  new URL('./fixtures/hearth-client-windows.fixture', import.meta.url),
);

const { createApp } = await import('../src/app.js');

const SESSION_TOKEN = 'session-token-api';
const signature = await makeSignature(SESSION_TOKEN, process.env.BETTER_AUTH_SECRET);
const COOKIE = `better-auth.session_token=${encodeURIComponent(`${SESSION_TOKEN}.${signature}`)}`;

describe('device + pairing routes', () => {
  let pool: DbPool;
  let db: Database;
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    pool = createPool({ connectionString: DATABASE_URL, max: 4 });
    try {
      await pool.query('select 1');
    } catch (cause) {
      throw new Error(
        `cannot reach Postgres at ${DATABASE_URL}. Start one with: docker compose up -d postgres`,
        { cause },
      );
    }
    db = createDatabase(pool);
    await migrateToLatest(db);

    server = createApp().listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }, 60_000);

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    const { closeDb } = await import('../src/db/client.js');
    await closeDb();
    await pool.end();
  });

  beforeEach(async () => {
    await pool.query(
      'truncate table hearthscale."user", hearthscale.device, hearthscale.pairing_code, hearthscale.session restart identity cascade',
    );
    await db.insert(user).values({ id: 'user-1', name: 'One', email: `${randomUUID()}@test.test` });
    await db.insert(user).values({ id: 'user-2', name: 'Two', email: `${randomUUID()}@test.test` });
    await db.insert(session).values({
      id: 'sess-1',
      token: SESSION_TOKEN,
      userId: 'user-1',
      expiresAt: new Date(Date.now() + 3_600_000),
    });
  });

  const addDevice = async (userId: string, name: string) => {
    const id = randomUUID();
    await db.insert(device).values({ id, userId, name, tokenHash: `hash-${id}` });
    return id;
  };

  const get = (path: string, cookie = COOKIE) =>
    fetch(`${baseUrl}${path}`, { headers: { cookie } });

  it('serves health without a session, reporting what is configured', async () => {
    const response = await fetch(`${baseUrl}/api/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      db: 'configured',
      auth: 'configured',
    });
  });

  it('serves the browser-safe relay URL without requiring a session', async () => {
    const response = await fetch(`${baseUrl}/api/config`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      brokerWebSocketUrl: 'ws://127.0.0.1:8080/ws/browser',
    });
  });

  it('serves the Better Auth session endpoint from the signed cookie', async () => {
    const response = await get('/api/auth/get-session');
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      session: { token: SESSION_TOKEN, userId: 'user-1' },
      user: { id: 'user-1' },
    });
  });

  it('serves the macOS client as a non-cacheable attachment to a signed-in user', async () => {
    const response = await get('/api/downloads/macos');

    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toContain('filename="Hearthscale.dmg"');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.text()).toBe('signed-dmg-test-fixture\n');
  });

  it('does not expose the macOS client without a valid session', async () => {
    const response = await get('/api/downloads/macos', 'theme=dark');

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ ok: false, error: 'Not signed in' });
  });

  it('serves the Windows client as a non-cacheable attachment to a signed-in user', async () => {
    const response = await get('/api/downloads/windows');

    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toContain('filename="Hearthscale-setup.exe"');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.text()).toBe('windows-installer-test-fixture\n');
  });

  it('does not expose the Windows client without a valid session', async () => {
    const response = await get('/api/downloads/windows', 'theme=dark');

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ ok: false, error: 'Not signed in' });
  });

  it('starts the Google OAuth flow with the configured callback', async () => {
    const response = await fetch(`${baseUrl}/api/auth/sign-in/social`, {
      method: 'POST',
      headers: {
        origin: 'http://localhost:5173',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        provider: 'google',
        callbackURL: 'http://localhost:5173/',
        disableRedirect: true,
      }),
    });

    expect(response.status).toBe(200);
    const body = (await response.json()) as { url?: string };
    expect(body.url).toContain('accounts.google.com');
  });

  // The broker's revocation story rests on this: it rechecks the session and
  // closes the relay socket when it is gone. A sign-out that only cleared the
  // browser cookie would leave the row usable by anyone holding a copy of it,
  // and would look identical from the browser.
  it('deletes the database session on sign-out, not just the cookie', async () => {
    const response = await fetch(`${baseUrl}/api/auth/sign-out`, {
      method: 'POST',
      headers: { cookie: COOKIE, 'content-type': 'application/json' },
    });
    expect(response.status).toBe(200);

    expect(await db.select().from(session)).toHaveLength(0);

    // The old cookie must not work even though the browser was told to drop it.
    expect((await get('/api/devices')).status).toBe(401);
  });

  it('lists only the signed-in account devices', async () => {
    const mine = await addDevice('user-1', 'Mine');
    await addDevice('user-2', 'Theirs');

    const body = (await (await get('/api/devices')).json()) as {
      devices: { id: string; name: string }[];
    };

    expect(body.devices).toHaveLength(1);
    expect(body.devices[0]).toMatchObject({ id: mine, name: 'Mine' });
  });

  it('never exposes the token hash', async () => {
    await addDevice('user-1', 'Mine');
    const text = await (await get('/api/devices')).text();
    expect(text).not.toContain('hash-');
    expect(text).not.toContain('tokenHash');
  });

  it('rejects an unauthenticated request', async () => {
    expect((await get('/api/devices', 'theme=dark')).status).toBe(401);
  });

  it('rejects a tampered session cookie', async () => {
    expect((await get('/api/devices', `${COOKIE}x`)).status).toBe(401);
  });

  it('renames a device the caller owns', async () => {
    const id = await addDevice('user-1', 'Before');

    const response = await fetch(`${baseUrl}/api/devices/${id}`, {
      method: 'PATCH',
      headers: { cookie: COOKIE, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'After' }),
    });

    expect(response.status).toBe(200);
    const [row] = await db.select().from(device);
    expect(row?.name).toBe('After');
  });

  it("answers 404 — not 403 — when renaming someone else's device", async () => {
    const theirs = await addDevice('user-2', 'Theirs');

    const response = await fetch(`${baseUrl}/api/devices/${theirs}`, {
      method: 'PATCH',
      headers: { cookie: COOKIE, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Stolen' }),
    });

    // Indistinguishable from "does not exist", so ownership can't be probed.
    expect(response.status).toBe(404);
    const [row] = await db.select().from(device);
    expect(row?.name).toBe('Theirs');
  });

  it('rejects an empty or oversized name', async () => {
    const id = await addDevice('user-1', 'Mine');
    for (const name of ['', '   ', 'x'.repeat(200)]) {
      const response = await fetch(`${baseUrl}/api/devices/${id}`, {
        method: 'PATCH',
        headers: { cookie: COOKIE, 'content-type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      expect(response.status).toBe(400);
    }
  });

  it('revokes on unpair even though the broker is unreachable', async () => {
    const id = await addDevice('user-1', 'Mine');

    const response = await fetch(`${baseUrl}/api/devices/${id}`, {
      method: 'DELETE',
      headers: { cookie: COOKIE },
    });

    expect(response.status).toBe(200);
    // The durable half must land regardless — that is the whole ordering rule.
    expect(await response.json()).toMatchObject({ ok: true, disconnected: false });
    const [row] = await db.select().from(device);
    expect(row?.revokedAt).not.toBeNull();
    expect(row?.online).toBe(false);
  });

  it('hides revoked devices from the dashboard', async () => {
    const id = await addDevice('user-1', 'Mine');
    await fetch(`${baseUrl}/api/devices/${id}`, { method: 'DELETE', headers: { cookie: COOKIE } });

    const body = (await (await get('/api/devices')).json()) as { devices: unknown[] };
    expect(body.devices).toHaveLength(0);
  });

  it('refuses to unpair a device belonging to someone else', async () => {
    const theirs = await addDevice('user-2', 'Theirs');

    const response = await fetch(`${baseUrl}/api/devices/${theirs}`, {
      method: 'DELETE',
      headers: { cookie: COOKIE },
    });

    expect(response.status).toBe(404);
    const [row] = await db.select().from(device);
    expect(row?.revokedAt).toBeNull();
  });

  it('reports a helpful error when the broker cannot be reached for pairing', async () => {
    const response = await fetch(`${baseUrl}/api/pair`, {
      method: 'POST',
      headers: { cookie: COOKIE, 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'ABC-DEF' }),
    });

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ ok: false });
  });

  it('rejects pairing without a session or without a code', async () => {
    const noSession = await fetch(`${baseUrl}/api/pair`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'ABC-DEF' }),
    });
    expect(noSession.status).toBe(401);

    const noCode = await fetch(`${baseUrl}/api/pair`, {
      method: 'POST',
      headers: { cookie: COOKIE, 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(noCode.status).toBe(400);
  });

  it('does not accept an expired session', async () => {
    await db.delete(session);
    await db.insert(session).values({
      id: 'sess-old',
      token: SESSION_TOKEN,
      userId: 'user-1',
      expiresAt: new Date(Date.now() - 1000),
    });

    expect((await get('/api/devices')).status).toBe(401);
  });
});
