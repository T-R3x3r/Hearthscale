import { eq } from 'drizzle-orm';
import { user, type UserRole } from '@hearthscale/db';
import type { Request } from 'express';
import { config } from '../config.js';
import { getDb } from '../db/client.js';
import { resolveUserId } from './session.js';

export interface AdminActor {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  /** True via the row's `role`, or via the `ADMIN_EMAILS` bootstrap. */
  admin: boolean;
}

/**
 * Who is calling, and may they see the admin surface?
 *
 * The role is read from Postgres rather than the Better Auth session object:
 * `role` is not one of the adapter's declared fields, so what the session
 * carries is whatever the adapter happened to select. One indexed primary-key
 * lookup per admin request is cheap, and it means revoking an admin takes
 * effect on their next request rather than on their next sign-in.
 *
 * Returns null when there is no session at all — callers turn that into 401,
 * and a non-admin actor into 403.
 */
export async function resolveActor(req: Request): Promise<AdminActor | null> {
  const db = getDb();
  if (!db) return null;

  const userId = await resolveUserId(req);
  if (!userId) return null;

  const [row] = await db
    .select({ id: user.id, email: user.email, name: user.name, role: user.role })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!row) return null;

  return {
    ...row,
    admin: row.role === 'admin' || config.adminEmails.includes(row.email.toLowerCase()),
  };
}
