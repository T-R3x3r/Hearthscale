import { createHash } from 'node:crypto';
import { Router, type Response } from 'express';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { marketEntry, marketScan, type MarketState } from '@hearthscale/db';
import type { MarketEntry } from '@hearthscale/contract';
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

/**
 * The catalogue: the listed entries, the publisher's own rows under the
 * session, and the admin's rows. The catalogue is public and every origin
 * may read it, since the desktop's renderer reads it too.
 */
export const marketRouter: Router = Router();

marketRouter.use('/market', (_req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  next();
});

/** Every listed entry, by name. */
export async function listedEntries(): Promise<MarketEntry[]> {
  const db = getDb();
  if (!db) return [];
  const rows = await db
    .select({ entry: marketEntry.entry })
    .from(marketEntry)
    .where(eq(marketEntry.state, 'listed'))
    .orderBy(asc(marketEntry.id));
  return rows
    .map((row) => row.entry as MarketEntry | null)
    .filter((entry): entry is MarketEntry => entry !== null)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** One listed entry, or null. */
export async function listedEntry(id: string): Promise<MarketEntry | null> {
  const db = getDb();
  if (!db) return null;
  const [row] = await db
    .select({ entry: marketEntry.entry })
    .from(marketEntry)
    .where(and(eq(marketEntry.id, id), eq(marketEntry.state, 'listed')))
    .limit(1);
  return (row?.entry as MarketEntry | undefined) ?? null;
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

// ---- The admin's rows ---------------------------------------------------

/** Marks an entry as drawn large above the grid, or not. */
marketRouter.put('/admin/market/:id/featured', requireAdmin, async (req, res) => {
  const db = getDb()!;
  const id = String(req.params.id);
  const featured = (req.body as { featured?: unknown })?.featured;
  if (typeof featured !== 'boolean') {
    return res.status(400).json({ ok: false, error: '"featured" must be a boolean' });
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
