import { Router } from 'express';
import { and, eq } from 'drizzle-orm';
import { device } from '@hearthscale/db';
import { config, hasBrokerCredentials } from '../config.js';
import { getDb } from '../db/client.js';
import { resolveUserId } from '../auth/session.js';

export const devicesRouter: Router = Router();

const INTERNAL_KEY_HEADER = 'x-hearthscale-internal-key';

/**
 * The device dashboard's data.
 *
 * Every route answers 503 without a database and 401 without a session, rather
 * than throwing — the same process serves the marketing site, and a missing
 * database must never take that down (`docs/ARCHITECTURE.md` §4).
 */
devicesRouter.get('/devices', async (req, res) => {
  const db = getDb();
  if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });

  const userId = await resolveUserId(req);
  if (!userId) return res.status(401).json({ ok: false, error: 'Not signed in' });

  const rows = await db
    .select()
    .from(device)
    .where(eq(device.userId, userId))
    .orderBy(device.createdAt);

  // The token hash never leaves the server, not even to its owner.
  return res.json({
    ok: true,
    devices: rows
      .filter((row) => row.revokedAt === null)
      .map((row) => ({
        id: row.id,
        name: row.name,
        online: row.online,
        lastSeenAt: row.lastSeenAt,
        hardware: row.hardware,
        models: row.models,
        agentFolders: row.agentFolders,
        mcpServers: row.mcpServers,
        agentSkills: row.agentSkills,
        agentMemoryNotes: row.agentMemoryNotes,
        createdAt: row.createdAt,
      })),
  });
});

devicesRouter.patch('/devices/:id', async (req, res) => {
  const db = getDb();
  if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });

  const userId = await resolveUserId(req);
  if (!userId) return res.status(401).json({ ok: false, error: 'Not signed in' });

  const name = (req.body as { name?: unknown } | undefined)?.name;
  if (typeof name !== 'string' || name.trim() === '' || name.length > 120) {
    return res.status(400).json({ ok: false, error: 'A name of 1–120 characters is required' });
  }

  // Ownership is enforced in the WHERE clause, so a device belonging to
  // somebody else is indistinguishable from one that does not exist.
  const updated = await db
    .update(device)
    .set({ name: name.trim() })
    .where(and(eq(device.id, req.params.id), eq(device.userId, userId)))
    .returning({ id: device.id });

  if (updated.length === 0) return res.status(404).json({ ok: false, error: 'Not found' });
  return res.json({ ok: true });
});

/**
 * Unpair a device.
 *
 * Order matters and is the whole design: set `revokedAt` **first**, so the
 * broker refuses the token at its next `device.hello` even if the call below
 * never lands; then ask the broker to drop the live socket, which is what makes
 * revocation immediate. A failed disconnect degrades to "revoked on next
 * connect" rather than "not revoked at all".
 */
devicesRouter.delete('/devices/:id', async (req, res) => {
  const db = getDb();
  if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });

  const userId = await resolveUserId(req);
  if (!userId) return res.status(401).json({ ok: false, error: 'Not signed in' });

  const revoked = await db
    .update(device)
    .set({ revokedAt: new Date(), online: false })
    .where(and(eq(device.id, req.params.id), eq(device.userId, userId)))
    .returning({ id: device.id });

  if (revoked.length === 0) return res.status(404).json({ ok: false, error: 'Not found' });

  const disconnected = await disconnectFromBroker(req.params.id);
  return res.json({ ok: true, disconnected });
});

/** Best-effort: the durable half of revocation has already been written. */
async function disconnectFromBroker(deviceId: string): Promise<boolean> {
  if (!hasBrokerCredentials()) return false;
  try {
    const response = await fetch(
      `${config.brokerUrl.replace(/\/+$/, '')}/internal/devices/${deviceId}/disconnect`,
      { method: 'POST', headers: { [INTERNAL_KEY_HEADER]: config.internalApiSecret } },
    );
    return response.ok;
  } catch {
    return false;
  }
}
