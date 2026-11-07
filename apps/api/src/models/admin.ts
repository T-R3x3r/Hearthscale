import { and, eq, min } from 'drizzle-orm';
import { modelOffer } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import type { Change } from '../market/admin.js';
import { readRowFiles, refreshModels } from './refresh.js';
import { forgetLoaded, readRanking, writeRanking } from './store.js';

/**
 * What an admin changes on the recommended models from the dashboard. Each
 * answers what happened in the words the dashboard shows.
 */

async function rowOf(id: string) {
  const [row] = await getDb()!.select().from(modelOffer).where(eq(modelOffer.id, id));
  return row ?? null;
}

async function setRow(
  id: string,
  change: Partial<typeof modelOffer.$inferInsert>,
  words: (name: string) => string,
): Promise<Change> {
  const row = await rowOf(id);
  if (!row) return { ok: false, words: `There is no model ${id}.` };
  await getDb()!
    .update(modelOffer)
    .set({ ...change, updatedAt: new Date() })
    .where(eq(modelOffer.id, id));
  forgetLoaded();
  return { ok: true, words: words(row.base.name) };
}

/** Puts a model above every other of its kind. */
export async function pinFirst(id: string): Promise<Change> {
  const row = await rowOf(id);
  if (!row) return { ok: false, words: `There is no model ${id}.` };
  const [first] = await getDb()!
    .select({ pin: min(modelOffer.pin) })
    .from(modelOffer)
    .where(eq(modelOffer.kind, row.kind));
  return setRow(id, { pin: (first?.pin ?? 1) - 1 }, (name) => `${name} ranks first.`);
}

export const unpin = (id: string): Promise<Change> =>
  setRow(id, { pin: null }, (name) => `${name} is no longer pinned.`);

export const hide = (id: string): Promise<Change> =>
  setRow(id, { hidden: true }, (name) => `${name} is hidden.`);

export const show = (id: string): Promise<Change> =>
  setRow(id, { hidden: false }, (name) => `${name} is offered again.`);

/** Turns over whether a model's licence limits commercial use. */
export async function flipLicense(id: string): Promise<Change> {
  const row = await rowOf(id);
  if (!row) return { ok: false, words: `There is no model ${id}.` };
  return setRow(id, { licenseCommercial: !row.licenseCommercial }, (name) =>
    row.licenseCommercial
      ? `${name} is marked as limiting commercial use.`
      : `${name} is marked as open for commercial use.`,
  );
}

/** Removes a row a person or the first data added. */
export async function deleteRow(id: string): Promise<Change> {
  const row = await rowOf(id);
  if (!row) return { ok: false, words: `There is no model ${id}.` };
  await getDb()!
    .delete(modelOffer)
    .where(and(eq(modelOffer.id, id), eq(modelOffer.origin, 'data')));
  forgetLoaded();
  return { ok: true, words: `${row.base.name} is deleted.` };
}

/** The graphics memory a computer must have to be offered a model. */
export function setGraphicsFloor(id: string, mib: string): Promise<Change> {
  const value = mib.trim() === '' ? null : Number(mib);
  if (value !== null && (!Number.isInteger(value) || value < 0)) {
    return Promise.resolve({ ok: false, words: 'A floor is a whole number of MiB.' });
  }
  return setRow(id, { graphicsFloorMib: value }, (name) =>
    value === null
      ? `${name} has no floor of graphics memory.`
      : `${name} needs ${value} MiB of graphics memory.`,
  );
}

export async function setSpeedFloor(floor: string): Promise<Change> {
  const value = Number(floor);
  if (!Number.isFinite(value) || value < 0) {
    return { ok: false, words: 'A floor is a number of tokens a second.' };
  }
  await writeRanking({ ...(await readRanking()), floorTokensPerSecond: value });
  return { ok: true, words: `A text model must reach ${value} tokens a second.` };
}

export async function refreshNow(): Promise<Change> {
  const record = await refreshModels();
  return record.failure
    ? { ok: false, words: record.failure }
    : { ok: true, words: `Read ${record.read} models and the files of ${record.resolved} rows.` };
}

/** Adds a row for a model canirun.ai does not list, and reads its files. */
export async function addRow(form: Record<string, unknown>): Promise<Change> {
  const words = (name: string) => (typeof form[name] === 'string' ? form[name].trim() : '');
  const [kind, name, repo] = [words('kind'), words('name'), words('repo')];
  const owner = repo.split('/')[0]?.toLowerCase();
  const slug = repo.split('/')[1]?.toLowerCase();
  if (!kind || !name || !owner || !slug) {
    return { ok: false, words: 'A model needs a kind, a name and a repository as owner/name.' };
  }
  const id = `${owner}/${slug}`;
  if (await rowOf(id)) return { ok: false, words: `There is a model ${id} already.` };
  const projector = words('projector');
  const quants = words('quants')
    .split(',')
    .map((quant) => quant.trim())
    .filter(Boolean);
  await getDb()!
    .insert(modelOffer)
    .values({
      id,
      kind,
      origin: 'data',
      recipe: {
        repo,
        ...(quants.length > 0 && { quants }),
        ...(projector && { projector }),
      },
      base: {
        id,
        name,
        publisher: owner,
        role: kind,
        engine: words('runtime') || 'llama.cpp',
        format: 'gguf',
        capabilities: { vision: projector !== '' },
      },
      variants: [],
      params: words('params') ? Number(words('params')) : null,
      licenseName: words('licence') || null,
      licenseCommercial: form.limited === undefined,
    });
  await readRowFiles(id);
  const added = await rowOf(id);
  return added?.problem
    ? { ok: false, words: `${name} is added, and its files could not be read: ${added.problem}` }
    : { ok: true, words: `${name} is added.` };
}
