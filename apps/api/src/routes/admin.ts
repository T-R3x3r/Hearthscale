import { Router, type Request, type RequestHandler } from 'express';
import { count, desc, eq, sql } from 'drizzle-orm';
import { session, user } from '@hearthscale/db';
import { resolveActor, type AdminActor } from '../auth/admin.js';
import { getDb } from '../db/client.js';

export const adminRouter: Router = Router();

/**
 * The operator surface behind `/admin`: accounts and roles, nothing else.
 * Whether a zero-knowledge product should have an operator console at all is
 * an open decision (`docs/PLATFORM.md` §14); until it is made, this reports
 * on accounts, never on activity or content.
 *
 * **Every route is gated server-side.** `requireAdmin` is the control, and it
 * re-reads the role from Postgres on every request.
 */

/** Attached by `requireAdmin` so handlers don't resolve the actor twice. */
interface AdminRequest extends Request {
  actor?: AdminActor;
}

const requireAdmin: RequestHandler = (req, res, next) => {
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

const actorOf = (req: unknown): AdminActor => (req as AdminRequest).actor!;

/**
 * Whether the caller may see the admin surface at all.
 *
 * Session-gated but NOT admin-gated, deliberately: a client asks this to
 * decide whether to render the entry, and a 403 for every ordinary user
 * would bury the real ones in the logs.
 */
adminRouter.get('/admin/access', async (req, res) => {
  if (!getDb()) return res.status(503).json({ ok: false, error: 'Database not configured' });

  const actor = await resolveActor(req);
  if (!actor) return res.status(401).json({ ok: false, error: 'Not signed in' });
  return res.json({ ok: true, admin: actor.admin, email: actor.email, name: actor.name });
});

adminRouter.get('/admin/overview', requireAdmin, async (_req, res) => {
  const db = getDb()!;
  const since = new Date(Date.now() - 7 * 86_400_000);

  const [[users], [admins], [sessions], [newUsers]] = await Promise.all([
    db.select({ value: count() }).from(user),
    db.select({ value: count() }).from(user).where(eq(user.role, 'admin')),
    db
      .select({ value: count() })
      .from(session)
      .where(sql`${session.expiresAt} > now()`),
    db
      .select({ value: count() })
      .from(user)
      .where(sql`${user.createdAt} >= ${since}`),
  ]);

  return res.json({
    ok: true,
    totals: {
      users: users?.value ?? 0,
      admins: admins?.value ?? 0,
      activeSessions: sessions?.value ?? 0,
    },
    lastSevenDays: { users: newUsers?.value ?? 0 },
  });
});

adminRouter.get('/admin/users', requireAdmin, async (req, res) => {
  const db = getDb()!;
  const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const limit = clampLimit(req.query.limit);

  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
    })
    .from(user)
    .where(
      query === ''
        ? undefined
        : sql`lower(${user.email}) like ${`%${query}%`}
      or lower(${user.name}) like ${`%${query}%`}`,
    )
    .orderBy(desc(user.createdAt))
    .limit(limit);

  return res.json({ ok: true, users: rows });
});

/**
 * Promote or demote an account.
 *
 * Self-demotion is refused. It is the one mistake here with no in-product
 * recovery: on a single-admin deployment it locks everybody out of `/admin`
 * and the way back is a psql session against production.
 */
adminRouter.patch('/admin/users/:id', requireAdmin, async (req, res) => {
  const db = getDb()!;
  const actor = actorOf(req);
  const role = (req.body as { role?: unknown } | undefined)?.role;
  // Mounting behind `requireAdmin` costs Express's path-param inference, so
  // this reads as optional even though a matched route always has it.
  const targetId = req.params.id ?? '';

  if (role !== 'admin' && role !== 'user') {
    return res.status(400).json({ ok: false, error: "Role must be 'admin' or 'user'" });
  }
  if (targetId === actor.id && role !== 'admin') {
    return res.status(400).json({ ok: false, error: 'You cannot remove your own admin access' });
  }

  const updated = await db
    .update(user)
    .set({ role, updatedAt: new Date() })
    .where(eq(user.id, targetId))
    .returning({ id: user.id, email: user.email, role: user.role });

  if (updated.length === 0) return res.status(404).json({ ok: false, error: 'Not found' });
  return res.json({ ok: true, user: updated[0] });
});

/** 1–200, defaulting to 50. A bad value is clamped, not rejected. */
function clampLimit(raw: unknown): number {
  const parsed = Number(typeof raw === 'string' ? raw : NaN);
  if (!Number.isFinite(parsed)) return 50;
  return Math.min(200, Math.max(1, Math.trunc(parsed)));
}
