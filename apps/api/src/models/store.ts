import { createHash } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import type { UsualPart } from '@hearthscale/contract';
import {
  modelOffer,
  modelPart,
  modelSetting,
  type ModelRanking,
  type ModelRefreshRecord,
  type ModelSeeded,
} from '@hearthscale/db';
import { getDb } from '../db/client.js';
import firstData from './first-data.json' with { type: 'json' };
import type { RankedRow } from './rank.js';

/**
 * The data behind the recommendations, held in memory for a minute so a burst
 * of questions reads the database once. Each piece of the first data goes in
 * once, by its own key.
 */

const HOLD_MS = 60_000;

export interface LoadedModels {
  rows: RankedRow[];
  ranking: ModelRanking;
  usualParts: UsualPart[];
  /** Changes whenever anything an answer depends on changes. */
  version: string;
}

let loaded: { at: number; data: LoadedModels } | null = null;

export function forgetLoaded(): void {
  loaded = null;
}

/** The ranking the first data put in, as an admin left it. */
export async function readRanking(): Promise<ModelRanking> {
  const [row] = await getDb()!
    .select({ value: modelSetting.value })
    .from(modelSetting)
    .where(eq(modelSetting.key, 'ranking'));
  if (!row) throw new Error('The ranking of the first data is not in the database yet.');
  return row.value as ModelRanking;
}

export async function readRefresh(): Promise<ModelRefreshRecord | null> {
  const [row] = await getDb()!
    .select({ value: modelSetting.value })
    .from(modelSetting)
    .where(eq(modelSetting.key, 'refresh'));
  return (row?.value ?? null) as ModelRefreshRecord | null;
}

export async function writeRanking(ranking: ModelRanking): Promise<void> {
  await getDb()!
    .insert(modelSetting)
    .values({ key: 'ranking', value: ranking })
    .onConflictDoUpdate({
      target: modelSetting.key,
      set: { value: ranking, updatedAt: new Date() },
    });
  forgetLoaded();
}

const partKey = (part: { family: string; role: string; repo: string; path: string }): string =>
  JSON.stringify([part.family, part.role, part.repo, part.path]);

/** Puts in each piece of the first data the database never took in: each row
 *  by its id, each usual part by its file and the ranking by its key. A piece
 *  an admin deleted is not put in again. */
export async function seedModels(): Promise<void> {
  await getDb()!.transaction(async (tx) => {
    const [held] = await tx
      .select({ value: modelSetting.value })
      .from(modelSetting)
      .where(eq(modelSetting.key, 'seeded'));
    const seeded = (held?.value ?? { rows: [], parts: [], ranking: false }) as ModelSeeded;
    const rows = firstData.rows.filter((row) => !seeded.rows.includes(row.id));
    const parts = firstData.parts.filter((part) => !seeded.parts.includes(partKey(part)));
    if (rows.length > 0) {
      await tx
        .insert(modelOffer)
        .values(rows as (typeof modelOffer.$inferInsert)[])
        .onConflictDoNothing();
    }
    if (parts.length > 0) await tx.insert(modelPart).values(parts).onConflictDoNothing();
    if (!seeded.ranking) {
      await tx
        .insert(modelSetting)
        .values({ key: 'ranking', value: firstData.ranking })
        .onConflictDoNothing();
    }
    const value: ModelSeeded = {
      rows: [...seeded.rows, ...rows.map((row) => row.id)],
      parts: [...seeded.parts, ...parts.map(partKey)],
      ranking: true,
    };
    await tx
      .insert(modelSetting)
      .values({ key: 'seeded', value })
      .onConflictDoUpdate({ target: modelSetting.key, set: { value, updatedAt: new Date() } });
  });
  forgetLoaded();
}

/** The data of an answer, once a refresh has read the files of the first data;
 *  null before. */
export async function loadModels(): Promise<LoadedModels | null> {
  if (loaded && Date.now() - loaded.at < HOLD_MS) return loaded.data;
  if (!(await readRefresh())) return null;
  const db = getDb()!;
  const [rows, ranking, parts] = await Promise.all([
    db.select().from(modelOffer),
    readRanking(),
    db
      .select({
        family: modelPart.family,
        role: modelPart.role,
        repo: modelPart.repo,
        path: modelPart.path,
        revision: modelPart.revision,
        sizeBytes: modelPart.sizeBytes,
        sha256: modelPart.sha256,
        licenseName: modelPart.licenseName,
        licenseCommercial: modelPart.licenseCommercial,
      })
      .from(modelPart)
      .orderBy(asc(modelPart.family), asc(modelPart.role), asc(modelPart.rank), asc(modelPart.id)),
  ]);
  const shaped: RankedRow[] = rows
    .map((row) => ({
      id: row.id,
      kind: row.kind,
      base: row.base,
      variants: row.variants,
      quality: row.quality,
      released: row.released,
      params: row.params,
      activeParams: row.activeParams,
      licenseName: row.licenseName,
      licenseCommercial: row.licenseCommercial,
      pin: row.pin,
      hidden: row.hidden,
      graphicsFloorMib: row.graphicsFloorMib,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const usualParts: UsualPart[] = parts.map(({ licenseName, licenseCommercial, ...part }) => ({
    ...part,
    ...(licenseName && { license: { name: licenseName, commercial: licenseCommercial } }),
  }));
  const version = createHash('sha256')
    .update(JSON.stringify([shaped, ranking, usualParts]))
    .digest('hex')
    .slice(0, 16);
  const data = { rows: shaped, ranking, usualParts, version };
  loaded = { at: Date.now(), data };
  return data;
}
