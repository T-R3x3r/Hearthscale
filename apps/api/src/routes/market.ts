import { createHash } from 'node:crypto';
import { Router } from 'express';
import { and, asc, eq } from 'drizzle-orm';
import { marketEntry, type MarketState } from '@hearthscale/db';
import type { MarketConnectorEntry, MarketEntry } from '@hearthscale/contract';
import { getDb } from '../db/client.js';
import { requireAdmin } from '../auth/admin.js';

/**
 * The catalogue (`docs/launch/13-marketplace.md` D2): every listed entry,
 * live from Postgres, for the daemon's conditional GET and the site's
 * pages; one entry by id; and the admin's own rows — a connector, which
 * has no repository behind it, and the `featured` flag. The catalogue is
 * public and every origin may read it, since the desktop's renderer reads
 * it too.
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

marketRouter.get('/market', async (req, res) => {
  const body = JSON.stringify({ entries: await listedEntries() });
  const etag = `"${createHash('sha256').update(body).digest('hex').slice(0, 32)}"`;
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Vary', 'Accept-Encoding');
  if (req.get('if-none-match') === etag) return res.status(304).end();
  res.type('application/json');
  return res.send(body);
});

marketRouter.get('/market/:id', async (req, res) => {
  const entry = await listedEntry(String(req.params.id));
  if (!entry) return res.status(404).json({ ok: false, error: 'No such entry' });
  res.setHeader('Cache-Control', 'no-cache');
  return res.json(entry);
});

// ---- The admin's rows ---------------------------------------------------

const ID = /^[a-z0-9][a-z0-9-]*$/;

/** Writes a connector row as the seed holds one: the whole entry, as given. */
marketRouter.put('/admin/market/connector', requireAdmin, async (req, res) => {
  const db = getDb()!;
  const entry = req.body as MarketConnectorEntry;
  if (
    entry?.kind !== 'connector' ||
    typeof entry.id !== 'string' ||
    !ID.test(entry.id) ||
    typeof entry.name !== 'string' ||
    typeof entry.description !== 'string' ||
    typeof entry.config?.transport?.kind !== 'string' ||
    typeof entry.source?.publisher !== 'string'
  ) {
    return res.status(400).json({ ok: false, error: 'Malformed connector entry' });
  }
  const [existing] = await db
    .select({ kind: marketEntry.kind })
    .from(marketEntry)
    .where(eq(marketEntry.id, entry.id))
    .limit(1);
  if (existing && existing.kind !== 'connector') {
    return res.status(409).json({ ok: false, error: `${entry.id} is a ${existing.kind}` });
  }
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
