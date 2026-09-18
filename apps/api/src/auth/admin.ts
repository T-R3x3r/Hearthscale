import { eq } from 'drizzle-orm';
import { user, type UserRole } from '@hearthscale/db';
import type { Request, RequestHandler } from 'express';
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

/** Attached by `requireAdmin` so handlers don't resolve the actor twice. */
interface AdminRequest extends Request {
  actor?: AdminActor;
}

export const requireAdmin: RequestHandler = (req, res, next) => {
  void (async () => {
    if (!getDb()) return res.status(503).json({ ok: false, error: 'Database not configured' });

    const actor = await resolveActor(req);
    if (!actor) return res.status(401).json({ ok: false, error: 'Not signed in' });
    // 403, not 404: the existence of `/api/admin` is not a secret.
    if (!actor.admin) return res.status(403).json({ ok: false, error: 'Admin access required' });

    (req as AdminRequest).actor = actor;
    return next();
  })().catch(next);
};

export const actorOf = (req: unknown): AdminActor => (req as AdminRequest).actor!;
