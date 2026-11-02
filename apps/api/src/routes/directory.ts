import { Router } from 'express';
import { and, eq, inArray } from 'drizzle-orm';
import { linkedDevice, liveLink } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import { resolveDevice } from '../auth/device.js';
import { resolveUser } from '../auth/session.js';
import { config } from '../config.js';
import { usageIdOf } from '../telemetry/usage-id.js';

/**
 * The account's devices, read two ways: by a device with its token
 * (`/directory`), and by the signed-in person on the site (`/account`),
 * who removes a computer there.
 * The listing carries public keys and names; a Server lets in every device
 * listed on its own account, and any other device only with its grant.
 * A link that was revoked or has ended reads nothing and is listed nowhere.
 * A read writes nothing. A device's partner is the other program of its
 * computer: the device whose row names it while its own row names that
 * device.
 */
export const directoryRouter: Router = Router();

directoryRouter.use('/account', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

type Db = NonNullable<ReturnType<typeof getDb>>;
type Row = typeof linkedDevice.$inferSelect;

/** The account's live devices, oldest first, each with its partner. */
async function devicesOf(db: Db, userId: string): Promise<{ row: Row; partner: Row | null }[]> {
  const rows = await db
    .select()
    .from(linkedDevice)
    .where(and(eq(linkedDevice.userId, userId), liveLink))
    .orderBy(linkedDevice.createdAt);
  const byId = new Map(rows.map((row) => [row.id, row]));
  return rows.map((row) => {
    const named = row.partnerId === null ? undefined : byId.get(row.partnerId);
    return {
      row,
      partner: named?.partnerId === row.id ? named : null,
    };
  });
}

directoryRouter.get('/directory/devices', async (req, res) => {
  const db = getDb();
  if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });
  const self = await resolveDevice(req.headers.authorization);
  if (!self) return res.status(401).json({ ok: false, error: 'Unknown device token' });

  return res.json({
    ok: true,
    account: { id: await usageIdOf(db, self.userId), name: self.accountName },
    devices: (await devicesOf(db, self.userId)).map(({ row, partner }) => ({
      endpointId: row.endpointId,
      kind: row.kind,
      name: row.name,
      self: row.id === self.id,
      partner: partner?.endpointId ?? null,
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
    .set({ revokedAt: new Date(), partnerId: null })
    .where(eq(linkedDevice.id, self.id));
  return res.status(204).end();
});

/** The signed-in person's computers: the account's live devices, a device
 *  and its partner as one computer, oldest first. */
directoryRouter.get('/account/devices', async (req, res) => {
  const db = getDb();
  if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });
  const user = await resolveUser(req);
  if (!user) return res.status(401).json({ ok: false, error: 'Sign in to see your computers' });

  const devices = await devicesOf(db, user.id);
  const placed = new Set<string>();
  const computers: {
    devices: { endpointId: string; kind: string; name: string }[];
  }[] = [];
  for (const { row, partner } of devices) {
    if (placed.has(row.id)) continue;
    const members = partner ? [row, partner] : [row];
    for (const member of members) placed.add(member.id);
    computers.push({
      devices: members.map((member) => ({
        endpointId: member.endpointId,
        kind: member.kind,
        name: member.name,
      })),
    });
  }
  return res.json({ ok: true, computers });
});

/** Removes one of the person's computers: the device of the endpoint id and
 *  its partner. The Origin check refuses a request that another site makes
 *  from the visitor's browser. */
directoryRouter.delete('/account/devices/:endpointId', async (req, res) => {
  if (!config.trustedOrigins.includes(req.get('origin') ?? '')) {
    return res.status(403).json({ ok: false, error: 'Open the account page to remove a computer' });
  }
  const db = getDb();
  if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });
  const user = await resolveUser(req);
  if (!user) return res.status(401).json({ ok: false, error: 'Sign in to remove a computer' });

  const endpointId = req.params.endpointId.toLowerCase();
  const found = (await devicesOf(db, user.id)).find(({ row }) => row.endpointId === endpointId);
  if (!found)
    return res.status(404).json({ ok: false, error: 'This computer is not on your account' });
  const ids = found.partner ? [found.row.id, found.partner.id] : [found.row.id];
  await db
    .update(linkedDevice)
    .set({ revokedAt: new Date(), partnerId: null })
    .where(and(inArray(linkedDevice.id, ids), eq(linkedDevice.userId, user.id), liveLink));
  return res.json({ ok: true });
});
