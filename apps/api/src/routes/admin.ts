import { Router, type Request, type RequestHandler } from 'express';
import { and, count, desc, eq, isNull, isNotNull, sql } from 'drizzle-orm';
import { conversation, device, message, session, user } from '@hearthscale/db';
import { resolveActor, type AdminActor } from '../auth/admin.js';
import { getDb } from '../db/client.js';

export const adminRouter: Router = Router();

/**
 * The operator surface behind `/admin`.
 *
 * Two rules shape everything below.
 *
 * **It reports on activity, not content.** No route returns a message body, a
 * conversation title, or a device token — only counts, timestamps and the
 * account they belong to. The product's whole claim is that a chat runs on the
 * user's own hardware; an admin panel that renders other people's chats would
 * quietly retract it. Growing this file is fine, but not past that line.
 *
 * **Every route is gated server-side.** The web app hides the nav item from
 * non-admins, which is a courtesy, not a control — `requireAdmin` is the
 * control, and it re-reads the role from Postgres on every request.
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
    // 403, not 404: unlike a device id, the existence of `/api/admin` is not a
    // secret — it is linked from the app for the accounts that hold it.
    if (!actor.admin) return res.status(403).json({ ok: false, error: 'Admin access required' });

    (req as AdminRequest).actor = actor;
    return next();
  })().catch(next);
};

const actorOf = (req: unknown): AdminActor => (req as AdminRequest).actor!;

/**
 * Whether the caller may see the admin surface at all.
 *
 * Session-gated but NOT admin-gated, deliberately: the SPA asks this on every
 * load to decide whether to render the nav entry, and a 403 for every ordinary
 * user would bury the real ones in the logs.
 */
adminRouter.get('/admin/access', async (req, res) => {
  if (!getDb()) return res.status(503).json({ ok: false, error: 'Database not configured' });

  const actor = await resolveActor(req);
  if (!actor) return res.status(401).json({ ok: false, error: 'Not signed in' });
  return res.json({ ok: true, admin: actor.admin, email: actor.email, name: actor.name });
});

/** How many days of history the overview's chart covers. */
const ACTIVITY_DAYS = 30;

adminRouter.get('/admin/overview', requireAdmin, async (_req, res) => {
  const db = getDb()!;
  const since = new Date(Date.now() - 7 * 86_400_000);

  // One round trip each, all independent — the panel is not hot enough to
  // justify hand-rolling this into a single union.
  const [
    [users],
    [admins],
    [devices],
    [devicesOnline],
    [devicesRevoked],
    [conversations],
    [messages],
    [sessions],
    [newUsers],
    [newConversations],
    [newMessages],
    daily,
  ] = await Promise.all([
    db.select({ value: count() }).from(user),
    db.select({ value: count() }).from(user).where(eq(user.role, 'admin')),
    db.select({ value: count() }).from(device).where(isNull(device.revokedAt)),
    db
      .select({ value: count() })
      .from(device)
      .where(and(isNull(device.revokedAt), eq(device.online, true))),
    db.select({ value: count() }).from(device).where(isNotNull(device.revokedAt)),
    db.select({ value: count() }).from(conversation),
    db.select({ value: count() }).from(message),
    db
      .select({ value: count() })
      .from(session)
      .where(sql`${session.expiresAt} > now()`),
    db
      .select({ value: count() })
      .from(user)
      .where(sql`${user.createdAt} >= ${since}`),
    db
      .select({ value: count() })
      .from(conversation)
      .where(sql`${conversation.createdAt} >= ${since}`),
    db
      .select({ value: count() })
      .from(message)
      .where(sql`${message.createdAt} >= ${since}`),
    dailyActivity(),
  ]);

  return res.json({
    ok: true,
    totals: {
      users: users?.value ?? 0,
      admins: admins?.value ?? 0,
      devices: devices?.value ?? 0,
      devicesOnline: devicesOnline?.value ?? 0,
      devicesRevoked: devicesRevoked?.value ?? 0,
      conversations: conversations?.value ?? 0,
      messages: messages?.value ?? 0,
      activeSessions: sessions?.value ?? 0,
    },
    lastSevenDays: {
      users: newUsers?.value ?? 0,
      conversations: newConversations?.value ?? 0,
      messages: newMessages?.value ?? 0,
    },
    daily,
  });

  /**
   * A dense day-by-day series: `generate_series` supplies the calendar so a
   * day with no activity is a zero rather than a gap the chart has to guess
   * at. Bucketed in UTC, which is what every timestamp here is stored in.
   */
  async function dailyActivity(): Promise<
    { day: string; users: number; conversations: number; messages: number }[]
  > {
    const result = await db.execute<{
      day: string;
      users: string | number;
      conversations: string | number;
      messages: string | number;
    }>(sql`
      with days as (
        select generate_series(
          date_trunc('day', now() at time zone 'utc') - make_interval(days => ${ACTIVITY_DAYS - 1}),
          date_trunc('day', now() at time zone 'utc'),
          interval '1 day'
        )::date as day
      )
      select
        to_char(days.day, 'YYYY-MM-DD') as day,
        (select count(*) from hearthscale."user" u
          where (u.created_at at time zone 'utc')::date = days.day) as users,
        (select count(*) from hearthscale.conversation c
          where (c.created_at at time zone 'utc')::date = days.day) as conversations,
        (select count(*) from hearthscale.message m
          where (m.created_at at time zone 'utc')::date = days.day) as messages
      from days
      order by days.day
    `);

    return result.rows.map((row) => ({
      day: row.day,
      users: Number(row.users),
      conversations: Number(row.conversations),
      messages: Number(row.messages),
    }));
  }
});

/**
 * The outer `user` row, written out by hand.
 *
 * Interpolating `${user.id}` into a raw fragment emits a bare `"id"`, which
 * every correlated subquery below resolves against its own table first —
 * Postgres calls that ambiguous and the whole query fails.
 */
const USER_ID = sql.raw('hearthscale."user"."id"');
const USER_CREATED_AT = sql.raw('hearthscale."user"."created_at"');
const CONVERSATION_ID = sql.raw('hearthscale."conversation"."id"');

adminRouter.get('/admin/users', requireAdmin, async (req, res) => {
  const db = getDb()!;
  const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const limit = clampLimit(req.query.limit);

  // Correlated subqueries rather than joins: three left joins onto the same
  // user row multiply each other's cardinality, and the counts silently come
  // back wrong rather than failing.
  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
      devices: sql<number>`(
        select count(*) from hearthscale.device d
        where d.user_id = ${USER_ID} and d.revoked_at is null
      )`,
      devicesOnline: sql<number>`(
        select count(*) from hearthscale.device d
        where d.user_id = ${USER_ID} and d.revoked_at is null and d.online
      )`,
      conversations: sql<number>`(
        select count(*) from hearthscale.conversation c where c.user_id = ${USER_ID}
      )`,
      messages: sql<number>`(
        select count(*) from hearthscale.message m
        join hearthscale.conversation c on c.id = m.conversation_id
        where c.user_id = ${USER_ID}
      )`,
      /** Newest of: a chat turn, a device check-in, the account itself. */
      lastActiveAt: sql<string | null>`greatest(
        (select max(m.created_at) from hearthscale.message m
          join hearthscale.conversation c on c.id = m.conversation_id
          where c.user_id = ${USER_ID}),
        (select max(d.last_seen_at) from hearthscale.device d where d.user_id = ${USER_ID}),
        ${USER_CREATED_AT}
      )`,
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

  return res.json({
    ok: true,
    users: rows.map((row) => ({
      ...row,
      devices: Number(row.devices),
      devicesOnline: Number(row.devicesOnline),
      conversations: Number(row.conversations),
      messages: Number(row.messages),
    })),
  });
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

adminRouter.get('/admin/devices', requireAdmin, async (req, res) => {
  const db = getDb()!;
  const limit = clampLimit(req.query.limit);

  const rows = await db
    .select({
      id: device.id,
      name: device.name,
      online: device.online,
      lastSeenAt: device.lastSeenAt,
      hardware: device.hardware,
      models: device.models,
      revokedAt: device.revokedAt,
      createdAt: device.createdAt,
      userId: user.id,
      userEmail: user.email,
    })
    .from(device)
    .innerJoin(user, eq(user.id, device.userId))
    // Online first, then by recency of contact: the rows an operator is
    // looking for are the ones that just changed state.
    .orderBy(desc(device.online), desc(device.lastSeenAt), desc(device.createdAt))
    .limit(limit);

  // `tokenHash` is not in the projection above and must never be added.
  return res.json({ ok: true, devices: rows });
});

/**
 * The activity feed: one row per conversation, newest first, with its owner
 * and its size. Titles are omitted on purpose (see the header note) — a
 * conversation is shown as a shape, not as its contents.
 */
adminRouter.get('/admin/activity', requireAdmin, async (req, res) => {
  const db = getDb()!;
  const limit = clampLimit(req.query.limit);

  const rows = await db
    .select({
      id: conversation.id,
      model: conversation.model,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
      archived: sql<boolean>`${conversation.archivedAt} is not null`,
      userEmail: user.email,
      deviceName: device.name,
      messages: sql<number>`(
        select count(*) from hearthscale.message m where m.conversation_id = ${CONVERSATION_ID}
      )`,
      errors: sql<number>`(
        select count(*) from hearthscale.message m
        where m.conversation_id = ${CONVERSATION_ID} and m.status = 'error'
      )`,
    })
    .from(conversation)
    .innerJoin(user, eq(user.id, conversation.userId))
    .leftJoin(device, eq(device.id, conversation.deviceId))
    .orderBy(desc(conversation.updatedAt))
    .limit(limit);

  return res.json({
    ok: true,
    conversations: rows.map((row) => ({
      ...row,
      messages: Number(row.messages),
      errors: Number(row.errors),
    })),
  });
});

/** 1–200, defaulting to 50. A bad value is clamped, not rejected. */
function clampLimit(raw: unknown): number {
  const parsed = Number(typeof raw === 'string' ? raw : NaN);
  if (!Number.isFinite(parsed)) return 50;
  return Math.min(200, Math.max(1, Math.trunc(parsed)));
}
