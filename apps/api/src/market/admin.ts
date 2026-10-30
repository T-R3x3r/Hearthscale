import { eq, sql } from 'drizzle-orm';
import { marketEntry, type MarketState } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import { rescan, withheldForOlderMajor, type EntryRow } from './registry.js';
import type { PublishedEntry } from './scan.js';

/**
 * What an admin changes on a listing from the dashboard: whether it is
 * featured, whether it is in the catalogue, and a fresh scan of its
 * release. Each answers what happened in words the dashboard shows.
 */
export type Change = { ok: true; words: string } | { ok: false; words: string };

async function rowOf(id: string) {
  const [row] = await getDb()!.select().from(marketEntry).where(eq(marketEntry.id, id));
  return row ?? null;
}

const name = (row: { id: string; entry: unknown }) =>
  (row.entry as PublishedEntry | null)?.name ?? row.id;

/** Marks a listing as drawn large at the top of the store, or not. Only a
 *  listed entry with a cover can be marked. */
export async function setFeatured(id: string, featured: boolean): Promise<Change> {
  const row = await rowOf(id);
  if (!row) return { ok: false, words: `There is no listing ${id}.` };
  if (featured && row.state !== 'listed') {
    return { ok: false, words: `${name(row)} is not in the catalogue, so it cannot be featured.` };
  }
  if (featured && (row.entry as PublishedEntry | null)?.cover === undefined) {
    return {
      ok: false,
      words: `${name(row)} has no cover: its repository needs cover.webp, cover.png or cover.jpg.`,
    };
  }
  await getDb()!
    .update(marketEntry)
    .set({
      featured,
      entry: featured
        ? sql`jsonb_set(${marketEntry.entry}, '{featured}', 'true')`
        : sql`${marketEntry.entry} - 'featured'`,
      updatedAt: new Date(),
    })
    .where(eq(marketEntry.id, id));
  return { ok: true, words: `${name(row)} is ${featured ? 'featured' : 'no longer featured'}.` };
}

/** Takes a listing out of the catalogue; an installed copy keeps working. */
export async function removeListing(id: string): Promise<Change> {
  const row = await rowOf(id);
  if (!row) return { ok: false, words: `There is no listing ${id}.` };
  const state: MarketState = 'removed';
  await getDb()!
    .update(marketEntry)
    .set({
      state,
      featured: false,
      entry: sql`${marketEntry.entry} - 'featured'`,
      updatedAt: new Date(),
    })
    .where(eq(marketEntry.id, id));
  return { ok: true, words: `${name(row)} is removed from the Marketplace.` };
}

/** Puts a removed listing back: listed where a version passed the scan
 *  and no newer major withholds it, else withheld. A listing whose
 *  publisher's account is gone stays removed. */
export async function restoreListing(id: string): Promise<Change> {
  const row = await rowOf(id);
  if (!row) return { ok: false, words: `There is no listing ${id}.` };
  if (row.state !== 'removed') return { ok: false, words: `${name(row)} is not removed.` };
  if (row.ownerUserId === null) {
    return { ok: false, words: `${name(row)} has no publisher any more, so it stays removed.` };
  }
  const state: MarketState =
    row.entry && !(await withheldForOlderMajor(row)) ? 'listed' : 'withheld';
  await getDb()!
    .update(marketEntry)
    .set({ state, updatedAt: new Date() })
    .where(eq(marketEntry.id, id));
  return {
    ok: true,
    words: `${name(row)} is ${state === 'listed' ? 'listed' : 'withheld'} again.`,
  };
}

/** Scans the listing's current release again. */
export async function scanAgain(id: string): Promise<Change> {
  const row = await rowOf(id);
  if (!row) return { ok: false, words: `There is no listing ${id}.` };
  if (row.ownerUserId === null) {
    return { ok: false, words: `${name(row)} has no publisher, so there is nothing to scan.` };
  }
  const scanned = await rescan(row as EntryRow);
  return scanned
    ? { ok: true, words: `${name(row)} was scanned again.` }
    : { ok: false, words: `${name(row)}'s release could not be read from GitHub.` };
}
