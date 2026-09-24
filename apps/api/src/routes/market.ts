import { createHash } from 'node:crypto';
import { Router, type Response } from 'express';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { marketEntry, marketScan, type MarketState } from '@hearthscale/db';
import type { MarketConnectorEntry, MarketEntry } from '@hearthscale/contract';
import { getDb } from '../db/client.js';
import { requireAdmin } from '../auth/admin.js';
import { resolveUserId } from '../auth/session.js';
import { checkRelease, latestScan, publisherLogin, rescan, submit } from '../market/registry.js';
import {
  appInstallUrl,
  canVerify,
  dispatchVerify,
  readVerifications,
  unverified,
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
  const entries = [];
  for (const row of rows) {
    const scan = await latestScan(row.id);
    const [count] = await db
      .select({ value: sql<number>`count(*)::int` })
      .from(marketScan)
      .where(eq(marketScan.entryId, row.id));
    entries.push({
      id: row.id,
      kind: row.kind,
      repo: row.repo,
      sourceRepo: row.sourceRepo,
      verifying: row.verifyTag,
      state: row.state,
      entry: row.entry,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      releases: count?.value ?? 0,
      scan: scan && {
        version: scan.version,
        passed: scan.passed,
        findings: scan.findings,
        at: scan.createdAt,
      },
    });
  }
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
  return { status: 200, error: null, row };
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
      ...(!source && { entry: unverified(row.entry as MarketEntry | null) }),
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

const ID = /^[a-z0-9][a-z0-9-]*$/;

/** Writes a connector row as the seed holds one, from the named fields of
 *  the body; the row's own `featured` flag stays. */
marketRouter.put('/admin/market/connector', requireAdmin, async (req, res) => {
  const db = getDb()!;
  const given = req.body as MarketConnectorEntry;
  if (
    given?.kind !== 'connector' ||
    typeof given.id !== 'string' ||
    !ID.test(given.id) ||
    typeof given.name !== 'string' ||
    typeof given.description !== 'string' ||
    typeof given.homepage !== 'string' ||
    !('http' in given) ||
    typeof given.http?.url !== 'string' ||
    typeof given.source?.publisher !== 'string'
  ) {
    return res.status(400).json({ ok: false, error: 'Malformed connector entry' });
  }
  const [existing] = await db
    .select({ kind: marketEntry.kind, featured: marketEntry.featured })
    .from(marketEntry)
    .where(eq(marketEntry.id, given.id))
    .limit(1);
  if (existing && existing.kind !== 'connector') {
    return res.status(409).json({ ok: false, error: `${given.id} is a ${existing.kind}` });
  }
  const now = new Date().toISOString();
  const entry: MarketConnectorEntry = {
    kind: 'connector',
    id: given.id,
    name: given.name,
    description: given.description,
    homepage: given.homepage,
    http: given.http,
    source: { publisher: given.source.publisher },
    publishedAt: given.publishedAt ?? now,
    updatedAt: now,
    ...(existing?.featured && { featured: true }),
    ...(given.recommendedAtFirstRun && { recommendedAtFirstRun: true }),
  };
  await db
    .insert(marketEntry)
    .values({ id: entry.id, kind: 'connector', state: 'listed', entry })
    .onConflictDoUpdate({
      target: marketEntry.id,
      set: { entry, state: 'listed', updatedAt: new Date() },
    });
  return res.json({ ok: true });
});

/** Marks an entry as drawn large above the grid, or not. */
marketRouter.put('/admin/market/:id/featured', requireAdmin, async (req, res) => {
  const db = getDb()!;
  const id = String(req.params.id);
  const featured = (req.body as { featured?: unknown })?.featured;
  if (typeof featured !== 'boolean') {
    return res.status(400).json({ ok: false, error: '"featured" must be a boolean' });
  }
  const [row] = await db
    .select({ entry: marketEntry.entry })
    .from(marketEntry)
    .where(eq(marketEntry.id, id))
    .limit(1);
  if (!row) return res.status(404).json({ ok: false, error: 'No such entry' });
  const entry = row.entry as Record<string, unknown> | null;
  await db
    .update(marketEntry)
    .set({
      featured,
      ...(entry && { entry: featured ? { ...entry, featured: true } : omitFeatured(entry) }),
      updatedAt: new Date(),
    })
    .where(eq(marketEntry.id, id));
  return res.json({ ok: true });
});

/** Marks an entry as one the onboarding offers on a first run, or not. */
marketRouter.put('/admin/market/:id/first-run', requireAdmin, async (req, res) => {
  const db = getDb()!;
  const id = String(req.params.id);
  const on = (req.body as { on?: unknown })?.on;
  if (typeof on !== 'boolean') {
    return res.status(400).json({ ok: false, error: '"on" must be a boolean' });
  }
  const [row] = await db
    .select({ entry: marketEntry.entry })
    .from(marketEntry)
    .where(eq(marketEntry.id, id))
    .limit(1);
  if (!row?.entry) return res.status(404).json({ ok: false, error: 'No such entry' });
  const { recommendedAtFirstRun: _held, ...rest } = row.entry as Record<string, unknown>;
  await db
    .update(marketEntry)
    .set({ entry: on ? { ...rest, recommendedAtFirstRun: true } : rest, updatedAt: new Date() })
    .where(eq(marketEntry.id, id));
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

function omitFeatured(entry: Record<string, unknown>): Record<string, unknown> {
  const { featured: _featured, ...rest } = entry;
  return rest;
}
