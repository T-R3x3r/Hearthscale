import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { session } from '@hearthscale/db';
import { DrizzleStore } from '../src/store/drizzle.js';
import { MemoryStore } from '../src/store/index.js';
import type { Store } from '../src/store/index.js';
import { connectTestDatabase, type TestDatabase } from './support/postgres.js';
import { DEFAULT_HARDWARE, DEFAULT_MODELS } from './fixtures.js';

/**
 * One contract, two implementations.
 *
 * `MemoryStore` and `DrizzleStore` are held to exactly the same assertions, so
 * a behavioural difference between "works in tests" and "works in production"
 * fails the build instead of surfacing later as a bug that only reproduces
 * against Postgres.
 */
interface Harness {
  store: Store;
  /** Devices are FK-bound to a user in Postgres; memory has no such constraint. */
  seedUser(userId: string): Promise<void>;
  seedSession(token: string, userId: string, expiresAt: Date): Promise<void>;
}

function runStoreContract(name: string, setup: () => Promise<Harness>): void {
  describe(`Store contract — ${name}`, () => {
    let h: Harness;

    beforeEach(async () => {
      h = await setup();
      await h.seedUser('user-1');
      await h.seedUser('user-2');
    });

    describe('devices', () => {
      it('creates a device and reads it back by id and by token hash', async () => {
        const created = await h.store.createDevice({
          userId: 'user-1',
          name: 'Mac mini',
          tokenHash: 'hash-1',
        });

        expect(created.userId).toBe('user-1');
        expect(created.name).toBe('Mac mini');
        expect(created.online).toBe(false);
        expect(created.models).toEqual([]);
        expect(created.hardware).toBeNull();
        expect(created.revokedAt).toBeNull();
        expect(created.lastSeenAt).toBeNull();

        expect(await h.store.getDevice(created.id)).toMatchObject({ id: created.id });
        expect(await h.store.getDeviceByTokenHash('hash-1')).toMatchObject({ id: created.id });
      });

      it('returns null for unknown ids and hashes rather than throwing', async () => {
        expect(await h.store.getDevice('00000000-0000-4000-8000-000000000000')).toBeNull();
        expect(await h.store.getDeviceByTokenHash('nope')).toBeNull();
      });

      it('lists only the calling account devices, oldest first', async () => {
        const first = await h.store.createDevice({ userId: 'user-1', name: 'A', tokenHash: 'h1' });
        const second = await h.store.createDevice({ userId: 'user-1', name: 'B', tokenHash: 'h2' });
        await h.store.createDevice({ userId: 'user-2', name: 'C', tokenHash: 'h3' });

        const listed = await h.store.listDevicesByUser('user-1');
        expect(listed.map((d) => d.id)).toEqual([first.id, second.id]);
      });

      it('mirrors presence, hardware and models on hello', async () => {
        const created = await h.store.createDevice({
          userId: 'user-1',
          name: null,
          tokenHash: 'hash-1',
        });
        const seen = new Date('2026-07-25T10:00:00.000Z');

        await h.store.updateDevicePresence(created.id, {
          online: true,
          lastSeenAt: seen,
          hardware: DEFAULT_HARDWARE,
          models: DEFAULT_MODELS,
          name: 'Renamed',
        });

        const stored = await h.store.getDevice(created.id);
        expect(stored?.online).toBe(true);
        expect(stored?.lastSeenAt?.toISOString()).toBe(seen.toISOString());
        expect(stored?.hardware).toEqual(DEFAULT_HARDWARE);
        expect(stored?.models).toEqual(DEFAULT_MODELS);
        expect(stored?.name).toBe('Renamed');
      });

      it('leaves hardware and models untouched on a bare heartbeat update', async () => {
        const created = await h.store.createDevice({
          userId: 'user-1',
          name: 'Mac',
          tokenHash: 'hash-1',
        });
        await h.store.updateDevicePresence(created.id, {
          online: true,
          lastSeenAt: new Date(),
          hardware: DEFAULT_HARDWARE,
          models: DEFAULT_MODELS,
        });

        // A heartbeat carries no hardware or models; it must not blank them.
        await h.store.updateDevicePresence(created.id, {
          online: true,
          lastSeenAt: new Date(),
        });

        const stored = await h.store.getDevice(created.id);
        expect(stored?.hardware).toEqual(DEFAULT_HARDWARE);
        expect(stored?.models).toEqual(DEFAULT_MODELS);
        expect(stored?.name).toBe('Mac');
      });

      it('marks every device offline, for a restart reconciling the mirror', async () => {
        const a = await h.store.createDevice({ userId: 'user-1', name: null, tokenHash: 'h1' });
        const b = await h.store.createDevice({ userId: 'user-2', name: null, tokenHash: 'h2' });
        const now = new Date();
        await h.store.updateDevicePresence(a.id, { online: true, lastSeenAt: now });
        await h.store.updateDevicePresence(b.id, { online: true, lastSeenAt: now });

        await h.store.markAllDevicesOffline();

        expect((await h.store.getDevice(a.id))?.online).toBe(false);
        expect((await h.store.getDevice(b.id))?.online).toBe(false);
      });

      it('revokes a device and takes it offline', async () => {
        const created = await h.store.createDevice({
          userId: 'user-1',
          name: null,
          tokenHash: 'hash-1',
        });
        await h.store.updateDevicePresence(created.id, { online: true, lastSeenAt: new Date() });
        const revokedAt = new Date('2026-07-25T11:00:00.000Z');

        await h.store.revokeDevice(created.id, revokedAt);

        const stored = await h.store.getDevice(created.id);
        expect(stored?.revokedAt?.toISOString()).toBe(revokedAt.toISOString());
        expect(stored?.online).toBe(false);
      });

      it('ignores presence and revocation writes for a device that does not exist', async () => {
        const missing = '00000000-0000-4000-8000-000000000000';
        await expect(
          h.store.updateDevicePresence(missing, { online: true, lastSeenAt: new Date() }),
        ).resolves.toBeUndefined();
        await expect(h.store.revokeDevice(missing, new Date())).resolves.toBeUndefined();
      });
    });

    describe('pairing codes', () => {
      const record = (overrides: Record<string, unknown> = {}) => ({
        code: 'ABC-DEF',
        status: 'pending' as const,
        userId: null,
        deviceName: null,
        createdAt: new Date('2026-07-25T10:00:00.000Z'),
        expiresAt: new Date('2026-07-25T10:10:00.000Z'),
        ...overrides,
      });

      it('round-trips a code', async () => {
        await h.store.createPairingCode(record());
        const stored = await h.store.getPairingCode('ABC-DEF');

        expect(stored?.status).toBe('pending');
        expect(stored?.userId).toBeNull();
        expect(stored?.expiresAt.toISOString()).toBe('2026-07-25T10:10:00.000Z');
      });

      it('returns null for an unknown code', async () => {
        expect(await h.store.getPairingCode('NOP-E00')).toBeNull();
      });

      it('applies a partial update without clearing untouched fields', async () => {
        await h.store.createPairingCode(record());

        await h.store.updatePairingCode('ABC-DEF', {
          status: 'confirmed',
          userId: 'user-1',
          deviceName: 'Studio Mac',
        });

        const stored = await h.store.getPairingCode('ABC-DEF');
        expect(stored?.status).toBe('confirmed');
        expect(stored?.userId).toBe('user-1');
        expect(stored?.deviceName).toBe('Studio Mac');
        expect(stored?.expiresAt.toISOString()).toBe('2026-07-25T10:10:00.000Z');
      });

      it('deletes a code, and deleting a missing one is a no-op', async () => {
        await h.store.createPairingCode(record());
        await h.store.deletePairingCode('ABC-DEF');

        expect(await h.store.getPairingCode('ABC-DEF')).toBeNull();
        await expect(h.store.deletePairingCode('ABC-DEF')).resolves.toBeUndefined();
      });
    });

    describe('sessions', () => {
      it('resolves a live session to its user', async () => {
        const expiresAt = new Date(Date.now() + 3_600_000);
        await h.seedSession('token-live', 'user-1', expiresAt);

        const found = await h.store.findSessionByToken('token-live');
        expect(found?.userId).toBe('user-1');
      });

      it('does not resolve an expired session', async () => {
        await h.seedSession('token-dead', 'user-1', new Date(Date.now() - 1000));
        expect(await h.store.findSessionByToken('token-dead')).toBeNull();
      });

      it('does not resolve an unknown token', async () => {
        expect(await h.store.findSessionByToken('token-nope')).toBeNull();
      });
    });
  });
}

runStoreContract('MemoryStore', async () => {
  const store = new MemoryStore();
  return {
    store,
    seedUser: async () => undefined,
    seedSession: async (token, userId, expiresAt) => {
      store.seedSession(token, { userId, expiresAt });
    },
  };
});

describe('DrizzleStore', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await connectTestDatabase();
  }, 60_000);

  afterAll(async () => {
    await database?.close();
  });

  runStoreContract('DrizzleStore', async () => {
    await database.truncate();
    return {
      store: new DrizzleStore(database.db),
      seedUser: (userId) => database.seedUser(userId),
      seedSession: async (token, userId, expiresAt) => {
        await database.db.insert(session).values({
          id: `sess-${token}`,
          token,
          userId,
          expiresAt,
        });
      },
    };
  });
});
