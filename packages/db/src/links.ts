import { and, gt, isNull, sql } from 'drizzle-orm';
import { linkedDevice } from './schema.js';

/** The rows of the device links that stand: not revoked, and not ended. */
export const liveLink = and(isNull(linkedDevice.revokedAt), gt(linkedDevice.expiresAt, sql`now()`));
