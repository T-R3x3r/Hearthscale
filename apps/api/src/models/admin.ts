import { createHash } from 'node:crypto';
import { and, desc, eq, lt, max, min } from 'drizzle-orm';
import { modelOffer, modelPart, modelSetting } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import type { Change } from '../market/admin.js';
import { licenseNameOf, openForCommercialUse } from './license.js';
import { HUGGING_FACE, hub, readRowFiles, refreshModels } from './refresh.js';
import { forgetLoaded, readRanking, seedModels, writeRanking } from './store.js';

/**
 * What an admin changes on the recommended models from the dashboard. Each
 * answers what happened in the words the dashboard shows. A row, a part or the
 * ranking an admin changed is marked `edited`, which a newer version of the
 * first data leaves as it is until the admin gives it back.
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
    .set({ ...change, edited: true, updatedAt: new Date() })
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
  if (floor.trim() === '' || !Number.isFinite(value) || value < 0) {
    return { ok: false, words: 'A floor is a number of tokens a second.' };
  }
  await writeRanking({ ...(await readRanking()), floorTokensPerSecond: value });
  return { ok: true, words: `A text model must reach ${value} tokens a second.` };
}

/** The context a chat model must hold, which every answer states. */
export async function setContextTokens(tokens: string): Promise<Change> {
  const value = Number(tokens);
  if (tokens.trim() === '' || !Number.isInteger(value) || value <= 0) {
    return { ok: false, words: 'A context is a whole number of tokens.' };
  }
  await writeRanking({ ...(await readRanking()), contextTokens: value });
  return { ok: true, words: `A recommended chat model must hold ${value} tokens of context.` };
}

/** Gives a row back to the first data, whose newer version replaces it. */
export async function takeFirstRow(id: string): Promise<Change> {
  const row = await rowOf(id);
  if (!row) return { ok: false, words: `There is no model ${id}.` };
  await getDb()!.update(modelOffer).set({ edited: false }).where(eq(modelOffer.id, id));
  await seedModels();
  await readRowFiles(id);
  return { ok: true, words: `${row.base.name} matches the first data.` };
}

/** Gives a usual part back to the first data, whose newer version replaces it. */
export async function takeFirstPart(id: string): Promise<Change> {
  const part = await partOf(id);
  if (!part) return { ok: false, words: `There is no part ${id}.` };
  await getDb()!.update(modelPart).set({ edited: false }).where(eq(modelPart.id, part.id));
  await seedModels();
  return { ok: true, words: `${part.path} matches the first data.` };
}

/** Gives the ranking back to the first data, whose newer version replaces it. */
export async function takeFirstRanking(): Promise<Change> {
  await getDb()!.update(modelSetting).set({ edited: false }).where(eq(modelSetting.key, 'ranking'));
  await seedModels();
  return { ok: true, words: 'The ranking matches the first data.' };
}

export async function refreshNow(): Promise<Change> {
  const record = await refreshModels();
  return record.failure
    ? { ok: false, words: record.failure }
    : { ok: true, words: `Read ${record.read} models and the files of ${record.resolved} rows.` };
}

/** The most bytes the api reads of a file whose repository publishes no sha256. */
const PLAIN_FILE_MOST = 16 << 20;

/** Adds a usual part behind the others of its family's role, pinned to the
 *  repository's revision today, with the licence its card states unless the form
 *  names one. A gated repository is refused: a person with no token could not
 *  download the file. */
export async function addPart(form: Record<string, unknown>): Promise<Change> {
  const words = (name: string) => (typeof form[name] === 'string' ? form[name].trim() : '');
  const [family, role, repo, path] = [words('family'), words('role'), words('repo'), words('file')];
  if (!family || !role || !/^[\w.-]+\/[\w.-]+$/.test(repo) || !path) {
    return {
      ok: false,
      words: 'A part needs a family, a role, a repository as owner/name and a file.',
    };
  }
  const read = await hub(repo).catch((error: Error) => error);
  if (read instanceof Error) return { ok: false, words: `${repo} could not be read.` };
  if (read.gated) return { ok: false, words: `${repo} is gated, so a person needs a token.` };
  const file = read.siblings.find((entry) => entry.rfilename === path);
  if (!file) return { ok: false, words: `${repo} publishes no file named ${path}.` };
  let sha256 = file.lfs?.sha256;
  if (!sha256 && (file.size ?? Infinity) <= PLAIN_FILE_MOST) {
    const bytes = await fetch(`${HUGGING_FACE}/${repo}/resolve/${read.sha}/${path}`);
    if (bytes.ok) {
      sha256 = createHash('sha256')
        .update(Buffer.from(await bytes.arrayBuffer()))
        .digest('hex');
    }
  }
  if (!sha256) return { ok: false, words: `${path} has no checksum the api can read.` };
  const licenseName = words('licence') || licenseNameOf(read.cardData);
  const licenseCommercial =
    form.limited === undefined &&
    openForCommercialUse(licenseName, (await readRanking()).limitingLicenses);
  const db = getDb()!;
  const [last] = await db
    .select({ rank: max(modelPart.rank) })
    .from(modelPart)
    .where(and(eq(modelPart.family, family), eq(modelPart.role, role)));
  await db
    .insert(modelPart)
    .values({
      family,
      role,
      rank: (last?.rank ?? 0) + 1,
      repo,
      path,
      revision: read.sha,
      sizeBytes: file.size ?? 0,
      sha256,
      licenseName,
      licenseCommercial,
      edited: true,
    })
    .onConflictDoUpdate({
      target: [modelPart.family, modelPart.role, modelPart.repo, modelPart.path],
      set: {
        revision: read.sha,
        sizeBytes: file.size ?? 0,
        sha256,
        licenseName,
        licenseCommercial,
        edited: true,
        updatedAt: new Date(),
      },
    });
  forgetLoaded();
  return { ok: true, words: `${path} is a usual part of ${family}.` };
}

async function partOf(id: string) {
  const [part] = await getDb()!
    .select()
    .from(modelPart)
    .where(eq(modelPart.id, Number(id)));
  return part ?? null;
}

/** Moves a usual part above the one before it in its family's role. */
export async function raisePart(id: string): Promise<Change> {
  const part = await partOf(id);
  if (!part) return { ok: false, words: `There is no part ${id}.` };
  const db = getDb()!;
  const [above] = await db
    .select()
    .from(modelPart)
    .where(
      and(
        eq(modelPart.family, part.family),
        eq(modelPart.role, part.role),
        lt(modelPart.rank, part.rank),
      ),
    )
    .orderBy(desc(modelPart.rank))
    .limit(1);
  if (!above) return { ok: true, words: `${part.path} ranks first already.` };
  await db
    .update(modelPart)
    .set({ rank: above.rank, edited: true })
    .where(eq(modelPart.id, part.id));
  await db
    .update(modelPart)
    .set({ rank: part.rank, edited: true })
    .where(eq(modelPart.id, above.id));
  forgetLoaded();
  return { ok: true, words: `${part.path} ranks above ${above.path}.` };
}

/** Turns over whether a usual part's licence limits commercial use. */
export async function flipPartLicense(id: string): Promise<Change> {
  const part = await partOf(id);
  if (!part) return { ok: false, words: `There is no part ${id}.` };
  await getDb()!
    .update(modelPart)
    .set({ licenseCommercial: !part.licenseCommercial, edited: true, updatedAt: new Date() })
    .where(eq(modelPart.id, part.id));
  forgetLoaded();
  return {
    ok: true,
    words: part.licenseCommercial
      ? `${part.path} is marked as limiting commercial use.`
      : `${part.path} is marked as open for commercial use.`,
  };
}

export async function deletePart(id: string): Promise<Change> {
  const part = await partOf(id);
  if (!part) return { ok: false, words: `There is no part ${id}.` };
  await getDb()!.delete(modelPart).where(eq(modelPart.id, part.id));
  forgetLoaded();
  return { ok: true, words: `${part.path} is no longer a usual part of ${part.family}.` };
}

/** Adds a row for a model canirun.ai does not list, and reads its files. */
export async function addRow(form: Record<string, unknown>): Promise<Change> {
  const words = (name: string) => (typeof form[name] === 'string' ? form[name].trim() : '');
  const [kind, name, runtime, repo] = [
    words('kind'),
    words('name'),
    words('runtime'),
    words('repo'),
  ];
  const owner = repo.split('/')[0]?.toLowerCase();
  const slug = repo.split('/')[1]?.toLowerCase();
  if (!kind || !name || !runtime || !owner || !slug) {
    return {
      ok: false,
      words: 'A model needs a kind, a name, a runtime and a repository as owner/name.',
    };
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
        ...(projector && { vision: true, projector }),
      },
      base: {
        id,
        name,
        publisher: owner,
        role: kind,
        engine: runtime,
        format: 'gguf',
        capabilities: { vision: projector !== '' },
      },
      variants: [],
      params: words('params') ? Number(words('params')) : null,
      licenseName: words('licence') || null,
      licenseCommercial: form.limited === undefined,
      edited: true,
    });
  await readRowFiles(id);
  const added = await rowOf(id);
  return added?.problem
    ? { ok: false, words: `${name} is added, and its files could not be read: ${added.problem}` }
    : { ok: true, words: `${name} is added.` };
}
