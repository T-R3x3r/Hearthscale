import { createHash } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { marketEntry, marketRating, marketScan, type MarketState } from '@hearthscale/db';
import type { MarketEntry, MarketRating } from '@hearthscale/contract';
import { getDb } from '../db/client.js';
import { requireAdmin } from '../auth/admin.js';
import { resolveUserId } from '../auth/session.js';
import {
  checkRelease,
  publisherLogin,
  rescan,
  submit,
  withheldForOlderMajor,
  type EntryRow,
} from '../market/registry.js';
import {
  appInstallUrl,
  canVerify,
  dispatchVerify,
  readVerifications,
  unmarked,
} from '../market/verify.js';
import { repoName } from '../market/github.js';
import type { PublishedEntry } from '../market/scan.js';

/**
 * The catalogue: the listed entries with their downloads and ratings, the
 * publisher's own rows under the session, the signed-in reader's rating of
 * an entry, and the admin's rows. The catalogue is public and every origin
 * may read it, since the desktop's renderer reads it too.
 */
export const marketRouter: Router = Router();

marketRouter.use('/market', (_req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  next();
});

/** The ratings of the entries named, or of every entry, by id: the mean
 *  to one decimal, and the count. */
async function ratings(ids?: string[]): Promise<Map<string, MarketRating>> {
  const rows = await getDb()!
    .select({
      id: marketRating.entryId,
      average: sql<string>`avg(${marketRating.stars})`,
      count: sql<number>`count(*)::int`,
    })
    .from(marketRating)
    .where(ids === undefined ? undefined : inArray(marketRating.entryId, ids))
    .groupBy(marketRating.entryId);
  return new Map(
    rows.map((r) => [r.id, { average: Math.round(Number(r.average) * 10) / 10, count: r.count }]),
  );
}

/** Every listed row, or the one of an id, as the catalogue answers it. */
async function listed(id?: string): Promise<MarketEntry[]> {
  const db = getDb();
  if (!db) return [];
  const rows = await db
    .select({ id: marketEntry.id, entry: marketEntry.entry, downloads: marketEntry.downloads })
    .from(marketEntry)
    .where(
      and(eq(marketEntry.state, 'listed'), id === undefined ? undefined : eq(marketEntry.id, id)),
    )
    .orderBy(asc(marketEntry.id));
  const rated = await ratings(id === undefined ? undefined : [id]);
  return rows.flatMap((row) => {
    const entry = row.entry as PublishedEntry | null;
    if (!entry) return [];
    const rating = rated.get(row.id);
    return [{ ...entry, downloads: row.downloads, ...(rating && { rating }) } as MarketEntry];
  });
}

/** Every listed entry, by name. */
export async function listedEntries(): Promise<MarketEntry[]> {
  return (await listed()).sort((a, b) => a.name.localeCompare(b.name));
}

/** One listed entry, or null. */
export async function listedEntry(id: string): Promise<MarketEntry | null> {
  return (await listed(id))[0] ?? null;
}

/** Every version of an entry a scan passed, newest first, by the day the
 *  scan passed it. */
export async function listedVersions(id: string): Promise<{ version: string; at: string }[]> {
  const rows = await getDb()!
    .select({ version: marketScan.version, at: marketScan.createdAt })
    .from(marketScan)
    .where(and(eq(marketScan.entryId, id), eq(marketScan.passed, true)))
    .orderBy(desc(marketScan.createdAt));
  const seen = new Set<string>();
  return rows
    .filter((r) => !seen.has(r.version) && seen.add(r.version))
    .map((r) => ({ version: r.version, at: r.at.toISOString() }));
}

marketRouter.get('/market', async (_req, res) => {
  const body = JSON.stringify({ entries: await listedEntries() });
  const etag = `"${createHash('sha256').update(body).digest('hex').slice(0, 32)}"`;
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Vary', 'Accept-Encoding');
  res.type('application/json');
  return res.send(body);
});

/** Runs a publisher's action; what GitHub or a scan throws is the answer. */
function attempt(res: Response, run: () => Promise<unknown>): void {
  run().catch((e: unknown) =>
    res.status(502).json({ ok: false, error: e instanceof Error ? e.message : String(e) }),
  );
}

// ---- The publisher's rows ---------------------------------------------

/** Every entry the signed-in publisher owns, each with its latest scan. */
marketRouter.get('/market/mine', async (req, res) => {
  const db = getDb();
  if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });
  const userId = await resolveUserId(req);
  if (!userId) return res.status(401).json({ ok: false, error: 'Not signed in' });
  const rows = await db
    .select()
    .from(marketEntry)
    .where(eq(marketEntry.ownerUserId, userId))
    .orderBy(asc(marketEntry.createdAt));
  // Each entry's latest scan, with the number of scans it has.
  const scans =
    rows.length === 0
      ? []
      : await db
          .selectDistinctOn([marketScan.entryId], {
            entryId: marketScan.entryId,
            version: marketScan.version,
            passed: marketScan.passed,
            findings: marketScan.findings,
            at: marketScan.createdAt,
            releases: sql<number>`count(*) over (partition by ${marketScan.entryId})::int`,
          })
          .from(marketScan)
          .where(
            inArray(
              marketScan.entryId,
              rows.map((row) => row.id),
            ),
          )
          .orderBy(marketScan.entryId, desc(marketScan.createdAt));
  const entries = rows.map((row) => {
    const scan = scans.find((s) => s.entryId === row.id);
    return {
      id: row.id,
      kind: row.kind,
      repo: row.repo,
      sourceRepo: row.sourceRepo,
      verifying: row.verifyTag,
      state: row.state,
      entry: row.entry,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      releases: scan?.releases ?? 0,
      scan: scan
        ? { version: scan.version, passed: scan.passed, findings: scan.findings, at: scan.at }
        : null,
    };
  });
  return res.json({
    ok: true,
    login: await publisherLogin(userId),
    entries,
    /** Where a publisher installs the App on a source repository; absent
     *  where this api cannot start a run. */
    ...(canVerify() && { appInstall: appInstallUrl() }),
  });
});

/** A repository, listed once; every release after it is a version. */
marketRouter.post('/market/submit', (req, res) =>
  attempt(res, async () => {
    const db = getDb();
    if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });
    const userId = await resolveUserId(req);
    if (!userId) return res.status(401).json({ ok: false, error: 'Not signed in' });
    const repo = (req.body as { repo?: unknown })?.repo;
    if (typeof repo !== 'string' || !repo.trim()) {
      return res.status(400).json({ ok: false, error: 'Name a repository' });
    }
    const outcome = await submit(userId, repo);
    return res.status(outcome.ok ? 200 : 400).json(outcome);
  }),
);

/** The signed-in publisher's own row, or the refusal. */
async function ownRow(req: Parameters<typeof resolveUserId>[0], id: string) {
  const db = getDb();
  if (!db) return { status: 503, error: 'Database not configured', row: null };
  const userId = await resolveUserId(req);
  if (!userId) return { status: 401, error: 'Not signed in', row: null };
  const [row] = await db.select().from(marketEntry).where(eq(marketEntry.id, id)).limit(1);
  if (!row || row.ownerUserId !== userId) return { status: 404, error: 'No such entry', row: null };
  const owned: EntryRow = { ...row, ownerUserId: userId };
  return { status: 200, error: null, row: owned };
}

/** Reads the repository's latest release now, without waiting for the poll. */
marketRouter.post('/market/:id/check', (req, res) =>
  attempt(res, async () => {
    const { status, error, row } = await ownRow(req, String(req.params.id));
    if (!row) return res.status(status).json({ ok: false, error });
    return res.json({ ok: true, outcome: await checkRelease(row) });
  }),
);

/** Scans the current release again. */
marketRouter.post('/market/:id/rescan', (req, res) =>
  attempt(res, async () => {
    const { status, error, row } = await ownRow(req, String(req.params.id));
    if (!row) return res.status(status).json({ ok: false, error });
    return res.json({ ok: true, scanned: await rescan(row) });
  }),
);

/** Links a source repository, on which the publisher installed the App,
 *  and starts a run for the listed version; an empty name unlinks it. */
marketRouter.post('/market/:id/source', async (req, res) => {
  const { status, error, row } = await ownRow(req, String(req.params.id));
  if (!row) return res.status(status).json({ ok: false, error });
  if (!canVerify())
    return res.status(503).json({ ok: false, error: 'Verification is not offered' });
  const given = (req.body as { repo?: unknown })?.repo;
  const named = typeof given === 'string' ? given.trim() : '';
  const source = named ? repoName(named) : null;
  if (named && !source) {
    return res.status(400).json({ ok: false, error: 'That is not a GitHub repository address' });
  }
  await getDb()!
    .update(marketEntry)
    .set({
      sourceRepo: source,
      ...(!source && { entry: unmarked() }),
      verifyTag: null,
      updatedAt: new Date(),
    })
    .where(eq(marketEntry.id, row.id));
  if (source) await dispatchVerify({ ...row, sourceRepo: source, verifyTag: null });
  return res.json({ ok: true, source });
});

/** Reads the outcome of the run in flight now, without waiting for the poll. */
marketRouter.post('/market/:id/verified', async (req, res) => {
  const { status, error, row } = await ownRow(req, String(req.params.id));
  if (!row) return res.status(status).json({ ok: false, error });
  await readVerifications();
  return res.json({ ok: true });
});

/** Takes the entry out of the catalogue, or puts it back. */
for (const [verb, state] of [
  ['archive', 'archived'],
  ['unarchive', 'listed'],
] as const) {
  marketRouter.post(`/market/:id/${verb}`, async (req, res) => {
    const { status, error, row } = await ownRow(req, String(req.params.id));
    if (!row) return res.status(status).json({ ok: false, error });
    if (row.state === 'removed') return res.status(403).json({ ok: false, error: 'Removed' });
    if (state === 'listed' && (await withheldForOlderMajor(row))) {
      return res.json({ ok: true, state: 'withheld' });
    }
    const next: MarketState = state === 'listed' && !row.entry ? 'withheld' : state;
    await getDb()!
      .update(marketEntry)
      .set({ state: next, updatedAt: new Date() })
      .where(eq(marketEntry.id, row.id));
    return res.json({ ok: true, state: next });
  });
}

marketRouter.get('/market/:id', async (req, res) => {
  const entry = await listedEntry(String(req.params.id));
  if (!entry) return res.status(404).json({ ok: false, error: 'No such entry' });
  res.setHeader('Cache-Control', 'no-cache');
  return res.json(entry);
});

/** The versions of a listed entry that passed the scan, newest first,
 *  each with the day it was listed. */
marketRouter.get('/market/:id/versions', async (req, res) => {
  const id = String(req.params.id);
  const entry = await listedEntry(id);
  if (!entry) return res.status(404).json({ ok: false, error: 'No such entry' });
  res.setHeader('Cache-Control', 'no-cache');
  return res.json({ versions: await listedVersions(id) });
});

// ---- The reader's rating --------------------------------------------------

/** The signed-in reader and whether they publish the listed entry, or the
 *  refusal. */
async function rater(
  req: Request,
  id: string,
): Promise<{ userId: string; publisher: boolean } | { status: number; error: string }> {
  const db = getDb();
  if (!db) return { status: 503, error: 'Database not configured' };
  const userId = await resolveUserId(req);
  if (!userId) return { status: 401, error: 'Not signed in' };
  const [row] = await db
    .select({ owner: marketEntry.ownerUserId })
    .from(marketEntry)
    .where(and(eq(marketEntry.id, id), eq(marketEntry.state, 'listed')))
    .limit(1);
  if (!row) return { status: 404, error: 'No such entry' };
  return { userId, publisher: row.owner === userId };
}

/** The reader's own stars for an entry, null while they gave none, and
 *  whether they publish it, which leaves it theirs to list, not to rate. */
marketRouter.get('/market/:id/rating', async (req, res) => {
  const id = String(req.params.id);
  const who = await rater(req, id);
  if ('error' in who) return res.status(who.status).json({ ok: false, error: who.error });
  const [own] = await getDb()!
    .select({ stars: marketRating.stars })
    .from(marketRating)
    .where(and(eq(marketRating.entryId, id), eq(marketRating.userId, who.userId)))
    .limit(1);
  res.setHeader('Cache-Control', 'no-store');
  return res.json({ ok: true, stars: own?.stars ?? null, publisher: who.publisher });
});

/** Sets the reader's stars, one to five, and answers the entry's rating. */
marketRouter.put('/market/:id/rating', async (req, res) => {
  const id = String(req.params.id);
  const who = await rater(req, id);
  if ('error' in who) return res.status(who.status).json({ ok: false, error: who.error });
  if (who.publisher) {
    return res.status(403).json({ ok: false, error: 'A publisher rates no entry of their own' });
  }
  const stars = (req.body as { stars?: unknown } | undefined)?.stars;
  if (!Number.isInteger(stars) || (stars as number) < 1 || (stars as number) > 5) {
    return res.status(400).json({ ok: false, error: 'stars is a whole number from 1 to 5' });
  }
  await getDb()!
    .insert(marketRating)
    .values({ entryId: id, userId: who.userId, stars: stars as number })
    .onConflictDoUpdate({
      target: [marketRating.entryId, marketRating.userId],
      set: { stars: stars as number, updatedAt: new Date() },
    });
  return res.json({ ok: true, rating: (await ratings([id])).get(id) ?? null });
});

/** Takes the reader's stars back, and answers the entry's rating. */
marketRouter.delete('/market/:id/rating', async (req, res) => {
  const id = String(req.params.id);
  const who = await rater(req, id);
  if ('error' in who) return res.status(who.status).json({ ok: false, error: who.error });
  await getDb()!
    .delete(marketRating)
    .where(and(eq(marketRating.entryId, id), eq(marketRating.userId, who.userId)));
  return res.json({ ok: true, rating: (await ratings([id])).get(id) ?? null });
});

// ---- The admin's rows ---------------------------------------------------

/** Marks an entry as drawn large above the grid, or not. Only an entry
 *  with a cover can be marked. */
marketRouter.put('/admin/market/:id/featured', requireAdmin, async (req, res) => {
  const db = getDb()!;
  const id = String(req.params.id);
  const featured = (req.body as { featured?: unknown })?.featured;
  if (typeof featured !== 'boolean') {
    return res.status(400).json({ ok: false, error: '"featured" must be a boolean' });
  }
  if (featured) {
    const [row] = await db
      .select({ entry: marketEntry.entry })
      .from(marketEntry)
      .where(eq(marketEntry.id, id));
    if (!row) return res.status(404).json({ ok: false, error: 'No such entry' });
    if ((row.entry as PublishedEntry | null)?.cover === undefined) {
      return res.status(409).json({
        ok: false,
        error: 'The listing has no cover: its repository needs cover.webp, cover.png or cover.jpg',
      });
    }
  }
  const changed = await db
    .update(marketEntry)
    .set({
      featured,
      entry: featured
        ? sql`jsonb_set(${marketEntry.entry}, '{featured}', 'true')`
        : sql`${marketEntry.entry} - 'featured'`,
      updatedAt: new Date(),
    })
    .where(eq(marketEntry.id, id))
    .returning({ id: marketEntry.id });
  if (changed.length === 0) return res.status(404).json({ ok: false, error: 'No such entry' });
  return res.json({ ok: true });
});

/** Takes an entry out of the catalogue; an installed copy keeps working. */
marketRouter.delete('/admin/market/:id', requireAdmin, async (req, res) => {
  const db = getDb()!;
  const state: MarketState = 'removed';
  const changed = await db
    .update(marketEntry)
    .set({ state, updatedAt: new Date() })
    .where(eq(marketEntry.id, String(req.params.id)))
    .returning({ id: marketEntry.id });
  if (changed.length === 0) return res.status(404).json({ ok: false, error: 'No such entry' });
  return res.json({ ok: true });
});
