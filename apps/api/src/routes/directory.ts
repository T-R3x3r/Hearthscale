import { createHash } from 'node:crypto';
import { Router } from 'express';
import { eq, and, isNull } from 'drizzle-orm';
import { linkedDevice } from '@hearthscale/db';
import { getDb } from '../db/client.js';

/**
 * The directory, read with a device token (`docs/mvp/11-device-linking.md`).
 * Discovery only: the listing carries public keys and names, never authority
 * — connecting to a listed device still passes its grant check and consent.
 */
export const directoryRouter: Router = Router();

type DeviceRow = typeof linkedDevice.$inferSelect;

async function resolveDevice(authorization: string | undefined): Promise<DeviceRow | null> {
  const db = getDb();
  if (!db) return null;
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!token) return null;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const rows = await db
    .select()
    .from(linkedDevice)
    .where(and(eq(linkedDevice.tokenHash, tokenHash), isNull(linkedDevice.revokedAt)));
  return rows[0] ?? null;
}

directoryRouter.get('/directory/devices', async (req, res) => {
  const db = getDb();
  if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });
  const self = await resolveDevice(req.headers.authorization);
  if (!self) return res.status(401).json({ ok: false, error: 'Unknown device token' });

  await db
    .update(linkedDevice)
    .set({ lastSeenAt: new Date() })
    .where(eq(linkedDevice.id, self.id));

  const rows = await db
    .select()
    .from(linkedDevice)
    .where(and(eq(linkedDevice.userId, self.userId), isNull(linkedDevice.revokedAt)))
    .orderBy(linkedDevice.createdAt);

  return res.json({
    ok: true,
    devices: rows.map((row) => ({
      endpointId: row.endpointId,
      name: row.name,
      lastSeenAt: row.lastSeenAt,
      self: row.id === self.id,
    })),
  });
});

directoryRouter.delete('/directory/device', async (req, res) => {
  const db = getDb();
  if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });
  const self = await resolveDevice(req.headers.authorization);
  if (!self) return res.status(401).json({ ok: false, error: 'Unknown device token' });
  await db
    .update(linkedDevice)
    .set({ revokedAt: new Date() })
    .where(eq(linkedDevice.id, self.id));
  return res.status(204).end();
});
