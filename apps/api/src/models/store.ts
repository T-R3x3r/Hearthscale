import { createHash } from 'node:crypto';
import { asc, eq, sql } from 'drizzle-orm';
import type { UsualPart } from '@hearthscale/contract';
import {
  modelOffer,
  modelPart,
  modelSetting,
  type Database,
  type ModelRanking,
  type ModelRefreshRecord,
  type ModelSeeded,
} from '@hearthscale/db';
import { getDb } from '../db/client.js';
import firstData from './first-data.json' with { type: 'json' };
import type { RankedRow } from './rank.js';

/**
 * The data behind the recommendations, held in memory for a minute so a burst
 * of questions reads the database once. Each piece of the first data goes in by
 * its own key, again at each newer version.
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

/** An admin's ranking, which a newer version of the first data leaves as it is. */
export async function writeRanking(ranking: ModelRanking): Promise<void> {
  await getDb()!
    .insert(modelSetting)
    .values({ key: 'ranking', value: ranking, edited: true })
    .onConflictDoUpdate({
      target: modelSetting.key,
      set: { value: ranking, edited: true, updatedAt: new Date() },
    });
  forgetLoaded();
}

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
type FirstRow = (typeof firstData.rows)[number];
type FirstPart = (typeof firstData.parts)[number];

export const partKey = (part: { family: string; role: string; repo: string; path: string }) =>
  JSON.stringify([part.family, part.role, part.repo, part.path]);

async function readSeeded(db: Database | Transaction): Promise<ModelSeeded> {
  const [held] = await db
    .select({ value: modelSetting.value })
    .from(modelSetting)
    .where(eq(modelSetting.key, 'seeded'));
  return (held?.value ?? { rows: {}, parts: {}, ranking: 0 }) as ModelSeeded;
}

/** Whether a piece of the first data goes in at its version: one newer than the
 *  database took, where no piece an admin changed or deleted stands. */
const due = (version: number, taken: number, held: { edited: boolean } | undefined): boolean =>
  version > taken && (held ? !held.edited : taken === 0);

/** Puts in a row as the first data states it. Of a row it replaces, what a
 *  refresh reads stays until the refresh reads it again: the files of a row with
 *  a recipe, which keep their revisions while their bytes stay the same, the
 *  maker and canirun.ai's facts. */
async function putRow(
  tx: Transaction,
  { version: _version, ...row }: FirstRow,
  held: typeof modelOffer.$inferSelect | undefined,
): Promise<void> {
  const stated = row as typeof modelOffer.$inferInsert;
  if (!held) {
    await tx.insert(modelOffer).values(stated);
    return;
  }
  await tx.delete(modelOffer).where(eq(modelOffer.id, held.id));
  await tx.insert(modelOffer).values({
    ...stated,
    base: { ...(held.base.identity && { identity: held.base.identity }), ...stated.base },
    ...(stated.recipe && { variants: held.variants }),
    quality: held.quality,
    released: held.released,
    activeParams: held.activeParams,
    problem: held.problem,
  });
}

async function putPart(
  tx: Transaction,
  { version: _version, ...part }: FirstPart,
  held: typeof modelPart.$inferSelect | undefined,
): Promise<void> {
  if (held) await tx.delete(modelPart).where(eq(modelPart.id, held.id));
  await tx.insert(modelPart).values(part);
}

/** Puts in each piece of the first data whose version is newer than the one the
 *  database took in: each row by its id, each usual part by its file and the
 *  ranking by its key. A piece an admin changed stays as the admin left it, and
 *  a piece an admin deleted stays out. One seed runs at a time, across every
 *  process of the api. */
export async function seedModels(): Promise<void> {
  await getDb()!.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('hearthscale.model_seed'))`);
    const seeded = await readSeeded(tx);
    const rows = new Map((await tx.select().from(modelOffer)).map((row) => [row.id, row]));
    const parts = new Map((await tx.select().from(modelPart)).map((part) => [partKey(part), part]));
    const [ranking] = await tx.select().from(modelSetting).where(eq(modelSetting.key, 'ranking'));
    let took = 0;
    for (const row of firstData.rows) {
      const held = rows.get(row.id);
      if (!due(row.version, seeded.rows[row.id] ?? 0, held)) continue;
      await putRow(tx, row, held);
      seeded.rows[row.id] = row.version;
      took += 1;
    }
    for (const part of firstData.parts) {
      const key = partKey(part);
      const held = parts.get(key);
      if (!due(part.version, seeded.parts[key] ?? 0, held)) continue;
      await putPart(tx, part, held);
      seeded.parts[key] = part.version;
      took += 1;
    }
    if (due(firstData.ranking.version, seeded.ranking, ranking)) {
      const { version, ...value } = firstData.ranking;
      await tx
        .insert(modelSetting)
        .values({ key: 'ranking', value })
        .onConflictDoUpdate({ target: modelSetting.key, set: { value, updatedAt: new Date() } });
      seeded.ranking = version;
      took += 1;
    }
    if (took === 0) return;
    await tx
      .insert(modelSetting)
      .values({ key: 'seeded', value: seeded })
      .onConflictDoUpdate({
        target: modelSetting.key,
        set: { value: seeded, updatedAt: new Date() },
      });
  });
  forgetLoaded();
}

/** The pieces of the first data newer than the database holds, each kept out by
 *  an admin's change: the rows by id, the usual parts by `partKey` and whether
 *  the ranking. */
export async function newerFirstData(): Promise<{
  rows: Set<string>;
  parts: Set<string>;
  ranking: boolean;
}> {
  const seeded = await readSeeded(getDb()!);
  return {
    rows: new Set(
      firstData.rows.filter((row) => row.version > (seeded.rows[row.id] ?? 0)).map((row) => row.id),
    ),
    parts: new Set(
      firstData.parts
        .filter((part) => part.version > (seeded.parts[partKey(part)] ?? 0))
        .map(partKey),
    ),
    ranking: firstData.ranking.version > seeded.ranking,
  };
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
