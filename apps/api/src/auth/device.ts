import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { linkedDevice, liveLink, user, type LinkedDeviceKind } from '@hearthscale/db';
import { getDb } from '../db/client.js';

export interface LinkedCaller {
  id: string;
  userId: string;
  endpointId: string;
  kind: LinkedDeviceKind;
  /** That row may no longer name the caller. */
  partnerId: string | null;
  accountName: string;
}

export async function resolveDevice(
  authorization: string | undefined,
): Promise<LinkedCaller | null> {
  const db = getDb();
  if (!db) return null;
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!token) return null;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const rows = await db
    .select({
      id: linkedDevice.id,
      userId: linkedDevice.userId,
      endpointId: linkedDevice.endpointId,
      kind: linkedDevice.kind,
      partnerId: linkedDevice.partnerId,
      accountName: user.name,
    })
    .from(linkedDevice)
    .innerJoin(user, eq(user.id, linkedDevice.userId))
    .where(and(eq(linkedDevice.tokenHash, tokenHash), liveLink));
  return rows[0] ?? null;
}
