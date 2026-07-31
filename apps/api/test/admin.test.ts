import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { makeSignature } from 'better-auth/crypto';
import { eq } from 'drizzle-orm';
import {
  conversation,
  createDatabase,
  createPool,
  device,
  message,
  migrateToLatest,
  session,
  user,
} from '@hearthscale/db';
import type { Database, DbPool } from '@hearthscale/db';

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5433/hearthscale';

process.env.DATABASE_URL = DATABASE_URL;
process.env.PUBLIC_URL = 'http://localhost:5173';
process.env.BETTER_AUTH_SECRET = 'test-better-auth-secret-0123456789abcdef';
process.env.GOOGLE_CLIENT_ID = 'google-client-id.apps.googleusercontent.com';
process.env.GOOGLE_CLIENT_SECRET = 'google-client-secret';
// The bootstrap allowlist, exercised by its own test below. Padded and
// mixed-case on purpose: it is pasted by hand into a secret store. The account
// it names keeps `role = 'user'` in the database.
process.env.ADMIN_EMAILS = ' Bootstrap@Example.test , ';

const { createApp } = await import('../src/app.js');

const ADMIN_EMAIL = 'admin@example.test';
const PLAIN_EMAIL = 'plain@example.test';
const BOOTSTRAP_EMAIL = 'bootstrap@example.test';

async function cookieFor(token: string): Promise<string> {
  const signature = await makeSignature(token, process.env.BETTER_AUTH_SECRET!);
  return `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
}

const ADMIN_COOKIE = await cookieFor('session-token-admin');
const PLAIN_COOKIE = await cookieFor('session-token-plain');
const BOOTSTRAP_COOKIE = await cookieFor('session-token-bootstrap');

describe('admin routes', () => {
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
      'truncate table hearthscale."user", hearthscale.device, hearthscale.conversation, hearthscale.message, hearthscale.session restart identity cascade',
    );
    await db.insert(user).values([
      { id: 'admin-1', name: 'Admin One', email: ADMIN_EMAIL, role: 'admin' },
      { id: 'plain-1', name: 'Plain One', email: PLAIN_EMAIL },
      { id: 'boot-1', name: 'Bootstrap One', email: BOOTSTRAP_EMAIL },
    ]);
    const expiresAt = new Date(Date.now() + 3_600_000);
    await db.insert(session).values([
      { id: 'sess-admin', token: 'session-token-admin', userId: 'admin-1', expiresAt },
      { id: 'sess-plain', token: 'session-token-plain', userId: 'plain-1', expiresAt },
      { id: 'sess-boot', token: 'session-token-bootstrap', userId: 'boot-1', expiresAt },
    ]);
  });

  const get = (path: string, cookie = ADMIN_COOKIE) =>
    fetch(`${baseUrl}${path}`, { headers: { cookie } });

  const seedChat = async (userId: string, content: string) => {
    const deviceId = randomUUID();
    const conversationId = randomUUID();
    await db.insert(device).values({
      id: deviceId,
      userId,
      name: 'Studio',
      tokenHash: `hash-${deviceId}`,
      online: true,
      lastSeenAt: new Date(),
    });
    await db.insert(conversation).values({
      id: conversationId,
      userId,
      deviceId,
      model: 'llama-3.1-8b',
      title: 'A very private conversation title',
      nextSequence: 1,
    });
    await db.insert(message).values({
      id: randomUUID(),
      conversationId,
      role: 'user',
      content,
      sequence: 0,
    });
    return { deviceId, conversationId };
  };

  describe('the gate', () => {
    const ADMIN_PATHS = [
      '/api/admin/overview',
      '/api/admin/users',
      '/api/admin/devices',
      '/api/admin/activity',
    ];

    it('answers 401 without a session', async () => {
      for (const path of ADMIN_PATHS) {
        expect((await get(path, 'theme=dark')).status).toBe(401);
      }
    });

    it('answers 403 for a signed-in non-admin', async () => {
      for (const path of ADMIN_PATHS) {
        const response = await get(path, PLAIN_COOKIE);
        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ ok: false, error: 'Admin access required' });
      }
    });

    it('answers 200 for an admin', async () => {
      for (const path of ADMIN_PATHS) {
        expect((await get(path)).status).toBe(200);
      }
    });

    // The role is re-read per request rather than trusted from the session, so
    // a demotion takes effect immediately instead of at next sign-in.
    it('locks out an admin demoted mid-session', async () => {
      expect((await get('/api/admin/overview')).status).toBe(200);
      await pool.query(`update hearthscale."user" set role = 'user' where id = 'admin-1'`);
      expect((await get('/api/admin/overview')).status).toBe(403);
    });

    it('grants access through the ADMIN_EMAILS bootstrap without touching the row', async () => {
      expect((await get('/api/admin/overview', BOOTSTRAP_COOKIE)).status).toBe(200);

      const [row] = await db.select().from(user).where(eq(user.id, 'boot-1'));
      expect(row?.role).toBe('user');
    });

    it('reports access to any signed-in user without a 403', async () => {
      const plain = await get('/api/admin/access', PLAIN_COOKIE);
      expect(plain.status).toBe(200);
      expect(await plain.json()).toMatchObject({ ok: true, admin: false, email: PLAIN_EMAIL });

      const admin = await get('/api/admin/access');
      expect(await admin.json()).toMatchObject({ ok: true, admin: true });

      expect((await get('/api/admin/access', 'theme=dark')).status).toBe(401);
    });
  });

  describe('what it reports', () => {
    it('counts users, devices, conversations and messages', async () => {
      await seedChat('plain-1', 'hello');

      const body = (await (await get('/api/admin/overview')).json()) as {
        totals: Record<string, number>;
        lastSevenDays: Record<string, number>;
        daily: { day: string; messages: number }[];
      };

      expect(body.totals).toMatchObject({
        users: 3,
        admins: 1,
        devices: 1,
        devicesOnline: 1,
        devicesRevoked: 0,
        conversations: 1,
        messages: 1,
        activeSessions: 3,
      });
      expect(body.lastSevenDays).toMatchObject({ users: 3, conversations: 1, messages: 1 });
    });

    // A gap-free calendar is the point of the generate_series: a chart that
    // skips quiet days draws a slope where there was a flat line.
    it('returns a dense 30-day series ending today', async () => {
      await seedChat('plain-1', 'hello');
      const body = (await (await get('/api/admin/overview')).json()) as {
        daily: { day: string; users: number; conversations: number; messages: number }[];
      };

      expect(body.daily).toHaveLength(30);
      const days = body.daily.map((entry) => entry.day);
      expect([...days].sort()).toEqual(days);
      expect(days.at(-1)).toBe(new Date().toISOString().slice(0, 10));
      expect(body.daily.at(-1)).toMatchObject({ conversations: 1, messages: 1 });
      expect(body.daily[0]).toMatchObject({ users: 0, conversations: 0, messages: 0 });
    });

    it('summarises each account without joining its counts together', async () => {
      await seedChat('plain-1', 'one');
      await seedChat('plain-1', 'two');

      const body = (await (await get('/api/admin/users')).json()) as {
        users: {
          id: string;
          email: string;
          devices: number;
          conversations: number;
          messages: number;
        }[];
      };

      const plain = body.users.find((row) => row.id === 'plain-1');
      // Two devices × two conversations × two messages is exactly the shape a
      // three-way join would inflate; these must stay 2, 2, 2.
      expect(plain).toMatchObject({ devices: 2, conversations: 2, messages: 2 });
      expect(body.users).toHaveLength(3);
    });

    it('filters users by email or name, case-insensitively', async () => {
      const body = (await (await get('/api/admin/users?q=PLAIN')).json()) as {
        users: { id: string }[];
      };
      expect(body.users.map((row) => row.id)).toEqual(['plain-1']);

      const byName = (await (await get('/api/admin/users?q=bootstrap one')).json()) as {
        users: { id: string }[];
      };
      expect(byName.users.map((row) => row.id)).toEqual(['boot-1']);
    });

    it('lists devices with their owner, and never their token hash', async () => {
      await seedChat('plain-1', 'hello');
      const response = await get('/api/admin/devices');
      const text = await response.text();

      expect(text).not.toContain('tokenHash');
      expect(text).not.toContain('hash-');
      const body = JSON.parse(text) as { devices: { userEmail: string; online: boolean }[] };
      expect(body.devices).toHaveLength(1);
      expect(body.devices[0]).toMatchObject({ userEmail: PLAIN_EMAIL, online: true });
    });

    // The line this whole surface is built around: an operator sees that a
    // conversation happened and how big it was, never what was in it.
    it('never returns message content or conversation titles', async () => {
      await seedChat('plain-1', 'the secret contents of a private chat');

      for (const path of ['/api/admin/overview', '/api/admin/users', '/api/admin/activity']) {
        const text = await (await get(path)).text();
        expect(text).not.toContain('the secret contents');
        expect(text).not.toContain('A very private conversation title');
      }

      const body = (await (await get('/api/admin/activity')).json()) as {
        conversations: { userEmail: string; messages: number; model: string }[];
      };
      expect(body.conversations[0]).toMatchObject({
        userEmail: PLAIN_EMAIL,
        messages: 1,
        model: 'llama-3.1-8b',
      });
    });

    it('clamps an absurd or unparseable limit instead of rejecting it', async () => {
      for (const limit of ['0', '-5', '9999', 'banana']) {
        expect((await get(`/api/admin/users?limit=${limit}`)).status).toBe(200);
      }
    });
  });

  describe('role changes', () => {
    const patchRole = (id: string, role: unknown, cookie = ADMIN_COOKIE) =>
      fetch(`${baseUrl}/api/admin/users/${id}`, {
        method: 'PATCH',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ role }),
      });

    it('promotes and demotes another account', async () => {
      expect((await patchRole('plain-1', 'admin')).status).toBe(200);
      expect((await get('/api/admin/overview', PLAIN_COOKIE)).status).toBe(200);

      expect((await patchRole('plain-1', 'user')).status).toBe(200);
      expect((await get('/api/admin/overview', PLAIN_COOKIE)).status).toBe(403);
    });

    // No in-product way back from this one: on a single-admin deployment it
    // would take a psql session against production to undo.
    it('refuses to let an admin demote themselves', async () => {
      const response = await patchRole('admin-1', 'user');
      expect(response.status).toBe(400);
      expect((await get('/api/admin/overview')).status).toBe(200);
    });

    it('rejects an unknown role and an unknown user', async () => {
      expect((await patchRole('plain-1', 'superuser')).status).toBe(400);
      expect((await patchRole('plain-1', null)).status).toBe(400);
      expect((await patchRole('nobody', 'admin')).status).toBe(404);
    });

    it('refuses a role change from a non-admin', async () => {
      expect((await patchRole('plain-1', 'admin', PLAIN_COOKIE)).status).toBe(403);
    });
  });
});
