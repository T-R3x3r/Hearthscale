import { eq } from 'drizzle-orm';
import { user, type UserRole } from '@hearthscale/db';
import type { Request, RequestHandler, Response } from 'express';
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

/** Why a caller is turned away: no database to read the role from (503),
 *  no session (401), or an account that is not an admin (403). */
export type AdminRefusal = 503 | 401 | 403;

/** Lets an admin through with the actor attached, and answers every other
 *  caller with `refuse`. */
export function admitAdmin(
  refuse: (req: Request, res: Response, status: AdminRefusal) => void,
): RequestHandler {
  return async (req, res, next) => {
    if (!getDb()) return refuse(req, res, 503);

    const actor = await resolveActor(req);
    if (!actor) return refuse(req, res, 401);
    if (!actor.admin) return refuse(req, res, 403);

    (req as AdminRequest).actor = actor;
    return next();
  };
}

const REFUSALS: Record<AdminRefusal, string> = {
  503: 'Database not configured',
  401: 'Not signed in',
  // 403, not 404: the existence of `/api/admin` is not a secret.
  403: 'Admin access required',
};

/** The gate of the `/api/admin` routes, which refuse in JSON. */
export const requireAdmin = admitAdmin((_req, res, status) =>
  res.status(status).json({ ok: false, error: REFUSALS[status] }),
);

export const actorOf = (req: unknown): AdminActor => (req as AdminRequest).actor!;
