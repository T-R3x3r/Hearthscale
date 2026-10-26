import { createHash } from 'node:crypto';
import { Router } from 'express';
import { eq, and } from 'drizzle-orm';
import { linkedDevice, liveLink, user } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import { usageIdOf } from '../telemetry/usage-id.js';

/**
 * The directory, read with a device token.
 * Discovery only: the listing carries public keys and names, never authority
 * — connecting to a listed device still passes its grant check and consent.
 * A link that was revoked or has ended reads nothing and is listed nowhere.
 */
export const directoryRouter: Router = Router();

interface Caller {
  id: string;
  userId: string;
  /** The name on the account the token's row belongs to. It travels with the
   *  caller because the listing carries it and no device stores it. */
  accountName: string;
}

async function resolveDevice(authorization: string | undefined): Promise<Caller | null> {
  const db = getDb();
  if (!db) return null;
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!token) return null;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const rows = await db
    .select({ id: linkedDevice.id, userId: linkedDevice.userId, accountName: user.name })
    .from(linkedDevice)
    .innerJoin(user, eq(user.id, linkedDevice.userId))
    .where(and(eq(linkedDevice.tokenHash, tokenHash), liveLink));
  return rows[0] ?? null;
}

directoryRouter.get('/directory/devices', async (req, res) => {
  const db = getDb();
  if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });
  const self = await resolveDevice(req.headers.authorization);
  if (!self) return res.status(401).json({ ok: false, error: 'Unknown device token' });

  const rows = await db
    .select()
    .from(linkedDevice)
    .where(and(eq(linkedDevice.userId, self.userId), liveLink))
    .orderBy(linkedDevice.createdAt);

  return res.json({
    ok: true,
    account: { id: await usageIdOf(db, self.userId), name: self.accountName },
    devices: rows.map((row) => ({
      endpointId: row.endpointId,
      kind: row.kind,
      name: row.name,
      self: row.id === self.id,
    })),
  });
});

directoryRouter.delete('/directory/device', async (req, res) => {
  const db = getDb();
  if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });
  const self = await resolveDevice(req.headers.authorization);
  if (!self) return res.status(401).json({ ok: false, error: 'Unknown device token' });
  await db.update(linkedDevice).set({ revokedAt: new Date() }).where(eq(linkedDevice.id, self.id));
  return res.status(204).end();
});
