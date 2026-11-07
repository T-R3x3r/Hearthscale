import { createHash } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import type { UsualPart } from '@hearthscale/contract';
import {
  modelOffer,
  modelPart,
  modelSetting,
  type ModelRanking,
  type ModelRefreshRecord,
} from '@hearthscale/db';
import { getDb } from '../db/client.js';
import firstData from './first-data.json' with { type: 'json' };
import type { RankedRow } from './rank.js';

/**
 * The data behind the recommendations, held in memory for a minute so a burst
 * of questions reads the database once. The first data fills the tables once,
 * while they are empty.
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

export async function readRanking(): Promise<ModelRanking> {
  const [row] = await getDb()!
    .select({ value: modelSetting.value })
    .from(modelSetting)
    .where(eq(modelSetting.key, 'ranking'));
  return (row?.value ?? firstData.ranking) as ModelRanking;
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

/** Fills empty tables from the first data. */
export async function seedModels(): Promise<void> {
  const db = getDb();
  if (!db) return;
  const [heldPart] = await db.select({ id: modelPart.id }).from(modelPart).limit(1);
  if (!heldPart) await db.insert(modelPart).values(firstData.parts);
  const [held] = await db.select({ id: modelOffer.id }).from(modelOffer).limit(1);
  if (held) return;
  await db.insert(modelOffer).values(firstData.rows as (typeof modelOffer.$inferInsert)[]);
  await writeRanking(firstData.ranking);
}

export async function loadModels(): Promise<LoadedModels> {
  if (loaded && Date.now() - loaded.at < HOLD_MS) return loaded.data;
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
