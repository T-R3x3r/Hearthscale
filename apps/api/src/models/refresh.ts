import { eq } from 'drizzle-orm';
import type { OfferedFile } from '@hearthscale/contract';
import {
  modelOffer,
  modelSetting,
  type ModelRanking,
  type ModelRecipe,
  type ModelRefreshRecord,
  type ModelVariant,
} from '@hearthscale/db';
import { getDb } from '../db/client.js';
import { openForCommercialUse } from './license.js';
import { makerOf, type HubCard } from './maker.js';
import { forgetLoaded, readRanking, seedModels } from './store.js';

/**
 * The job that fills the data: it reads canirun.ai's models and their quality
 * scores, makes a row of each text model whose GGUF it finds on Hugging Face,
 * and reads again the files of every row that has a recipe. A row's revision
 * moves only when one of its files changes, so an installed model is offered a
 * new revision only for new bytes. What an admin set stays as it is.
 */

const CANIRUN = 'https://canirun.ai';
export const HUGGING_FACE = 'https://huggingface.co';
const DAY_MS = 86_400_000;
/** The requests a refresh runs at once: few, since Hugging Face and canirun.ai
 *  both limit how fast a caller reads. */
const AT_ONCE = 2;

interface CanirunSummary {
  id: string;
  name: string;
  useCase: string[];
  url: string;
  license: string | null;
  releaseDate: string | null;
  paramsBillions: number;
}

interface CanirunDetail extends CanirunSummary {
  activeParams: string | null;
  tools?: boolean;
  thinking?: boolean;
  supersededBy: string | null;
  intelligenceIndex: number | null;
}

interface HubFile {
  rfilename: string;
  size?: number;
  lfs?: { sha256: string };
}

interface HubRepository {
  id: string;
  sha: string;
  gated: boolean | string;
  siblings: HubFile[];
  tags?: string[];
  cardData?: HubCard;
}

async function json<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: { 'user-agent': 'hearthscale-api' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return (await response.json()) as T;
}

/** Runs `work` over `items`, a few at a time. */
async function each<T>(items: T[], work: (item: T) => Promise<void>): Promise<void> {
  const left = [...items];
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let item = left.shift(); item !== undefined; item = left.shift()) await work(item);
    }),
  );
}

export const hub = (repo: string): Promise<HubRepository> =>
  json<HubRepository>(`${HUGGING_FACE}/api/models/${repo}?blobs=true`);

/** The name a GGUF's quantization goes by, read from the end of its file's name:
 *  the type, the capitalised words joined before it and the words after it. */
const QUANTIZATION =
  /[-_.]((?:[A-Z]+-)*(?:[Ii]?[Qq]\d[A-Za-z0-9_]*|[Bb][Ff]16|[Ff]16|[Ff]32)(?:-[A-Za-z][A-Za-z0-9]*)*)(?:-\d{5}-of-\d{5})?\.gguf$/;

/** The name the shards of one file share. */
const stemOf = (path: string): string => path.replace(/(-\d{5}-of-\d{5})?\.gguf$/i, '');

/** The bits of a quantization's name: its first number. */
const bitsOf = (quantization: string): number => Number(/\d+/.exec(quantization)?.[0] ?? 0);

const fileOf = (file: HubFile, part: string): OfferedFile | null =>
  file.lfs?.sha256
    ? { path: file.rfilename, part, sizeBytes: file.size ?? 0, sha256: file.lfs.sha256 }
    : null;

/** Whether a file holds a model's weights: not the vision part beside them, the
 *  draft weights or the quantizer's importance matrix. */
const holdsWeights = (path: string): boolean =>
  !/(^|[/._-])(mmproj|mtp|imatrix)([._-]|$)/i.test(path);

/** The file that reads pictures for a model: the one the recipe names, else the
 *  16-bit one, else the first. */
function projectorOf(repository: HubRepository, recipe: ModelRecipe): HubFile | undefined {
  const projectors = repository.siblings.filter((file) =>
    /(^|\/)mmproj[^/]*\.gguf$/i.test(file.rfilename),
  );
  if (recipe.projector) return projectors.find((file) => file.rfilename === recipe.projector);
  return projectors.find((file) => /f16/i.test(file.rfilename)) ?? projectors[0];
}

/** Every quantization a recipe offers, the largest first, which is the best of
 *  one model's. Files without a published checksum are never offered, nor weights
 *  under half of what the model's parameters take at their bits, which a file
 *  with a misleading name would be. */
function variantsOf(
  repository: HubRepository,
  recipe: ModelRecipe,
  ranking: Pick<ModelRanking, 'leastBits'>,
  vision: boolean,
  params: number | null,
  companions: OfferedFile[],
): ModelVariant[] {
  const groups = new Map<string, { quantization: string; weights: HubFile[] }>();
  for (const file of repository.siblings) {
    const quantization = QUANTIZATION.exec(file.rfilename)?.[1];
    if (!quantization || !holdsWeights(file.rfilename)) continue;
    const bits = bitsOf(quantization);
    if (bits > 8 || bits < ranking.leastBits) continue;
    if (
      recipe.quants &&
      !recipe.quants.some((named) => named.toLowerCase() === quantization.toLowerCase())
    ) {
      continue;
    }
    const stem = stemOf(file.rfilename);
    groups.set(stem, { quantization, weights: [...(groups.get(stem)?.weights ?? []), file] });
  }
  const projector = vision ? projectorOf(repository, recipe) : undefined;
  const source = { type: 'huggingface' as const, repo: repository.id, revision: repository.sha };
  const variants: ModelVariant[] = [];
  for (const { quantization, weights } of groups.values()) {
    const part = weights.length > 1 ? 'shard' : (recipe.part ?? 'weights');
    const made = weights.map((file) => fileOf(file, part));
    const shown = projector ? fileOf(projector, 'projector') : null;
    if (made.some((file) => file === null) || (projector && !shown)) continue;
    variants.push({
      quantization,
      source,
      files: [...(made as OfferedFile[]), ...(shown ? [shown] : []), ...companions],
    });
  }
  const size = (variant: ModelVariant) =>
    variant.files.reduce((sum, file) => sum + file.sizeBytes, 0);
  return variants
    .filter(({ quantization, files }) => {
      const weights = files.filter(
        (file) => file.part === (recipe.part ?? 'weights') || file.part === 'shard',
      );
      const least = ((params ?? 0) * 1e9 * bitsOf(quantization)) / 8 / 2;
      return weights.reduce((sum, file) => sum + file.sizeBytes, 0) >= least;
    })
    .sort((a, b) => size(b) - size(a));
}

/** The variants as a refresh leaves them: one whose files are the same keeps
 *  its revision, so the row does not change for a repository's other commits. */
function keepingRevisions(next: ModelVariant[], last: ModelVariant[]): ModelVariant[] {
  const bytes = (variant: ModelVariant) =>
    variant.files
      .map((file) => `${file.path}:${file.sha256}`)
      .sort()
      .join();
  return next.map((variant) => last.find((held) => bytes(held) === bytes(variant)) ?? variant);
}

/** The companions a recipe names, each pinned to its own repository. */
async function companionsOf(recipe: ModelRecipe): Promise<OfferedFile[]> {
  return Promise.all(
    (recipe.companions ?? []).map(async ({ part, repo, path }) => {
      const repository = await hub(repo);
      const file = repository.siblings.find((sibling) => sibling.rfilename === path);
      const made = file && fileOf(file, part);
      if (!made) throw new Error(`${repo} publishes no checksummed file ${path}`);
      return {
        ...made,
        source: { type: 'huggingface' as const, repo: repository.id, revision: repository.sha },
      };
    }),
  );
}

/** The repository that holds a text model's GGUF: the one canirun.ai names where
 *  it names a GGUF repository, else the most downloaded repository that bears
 *  exactly the model's name with `-GGUF` behind it. */
async function ggufRepository(model: CanirunSummary): Promise<string | null> {
  const named = /huggingface\.co\/([^/]+\/[^/?#]+)/.exec(model.url)?.[1];
  if (!named) return null;
  if (/-gguf$/i.test(named)) return named;
  const stem = named.slice(named.indexOf('/') + 1);
  const found = await json<{ id: string }[]>(
    `${HUGGING_FACE}/api/models?search=${encodeURIComponent(stem)}&filter=gguf&sort=downloads&limit=100`,
  );
  const wanted = `${stem}-gguf`.toLowerCase();
  return (
    found.find(
      (repository) => repository.id.slice(repository.id.indexOf('/') + 1).toLowerCase() === wanted,
    )?.id ?? null
  );
}

const isTextModel = (useCase: string[]): boolean =>
  !useCase.some((use) => use === 'image' || use === 'video') &&
  useCase.some((use) => ['chat', 'code', 'reasoning', 'rag', 'multilingual'].includes(use));

const billions = (params: string | null): number | null => {
  const found = /([\d.]+)\s*([BMT])/i.exec(params ?? '');
  if (!found) return null;
  const scale = { B: 1, M: 0.001, T: 1000 }[found[2]!.toUpperCase() as 'B' | 'M' | 'T'];
  return Number(found[1]) * scale;
};

/** Reads canirun.ai's models and updates, or makes, the row of each. */
async function readCanirun(record: ModelRefreshRecord, ranking: ModelRanking): Promise<void> {
  const db = getDb()!;
  const list = await json<{ models: CanirunSummary[] }>(`${CANIRUN}/api/models`);
  record.read = list.models.length;
  const rows = await db.select().from(modelOffer);
  await each(list.models, async (summary) => {
    try {
      const model = await json<CanirunDetail>(`${CANIRUN}/api/models/${summary.id}`);
      const facts = {
        quality: model.intelligenceIndex,
        released: model.releaseDate,
        params: model.paramsBillions,
        activeParams: billions(model.activeParams),
      };
      const vision = model.useCase.includes('vision');
      const held = rows.find((row) => row.canirunId === model.id);
      if (held) {
        if (held.origin === 'canirun' && model.supersededBy && held.pin === null) {
          await db.delete(modelOffer).where(eq(modelOffer.id, held.id));
        } else {
          await db
            .update(modelOffer)
            .set({
              ...facts,
              ...(held.origin === 'canirun' && { recipe: { ...held.recipe!, vision } }),
            })
            .where(eq(modelOffer.id, held.id));
        }
        return;
      }
      if (model.supersededBy) return;
      if (!isTextModel(model.useCase)) {
        if (model.useCase.some((use) => use === 'image' || use === 'video')) {
          record.unresolved.push({ id: model.id, words: 'Needs a recipe with its companions' });
        }
        return;
      }
      const repo = await ggufRepository(model);
      if (!repo) {
        record.unresolved.push({ id: model.id, words: 'No GGUF repository by its name' });
        return;
      }
      const publisher = /huggingface\.co\/([^/]+)/.exec(model.url)![1]!.toLowerCase();
      await db
        .insert(modelOffer)
        .values({
          id: `${publisher}/${model.id}`,
          kind: 'chat',
          origin: 'canirun',
          canirunId: model.id,
          recipe: { repo, vision },
          base: {
            id: `${publisher}/${model.id}`,
            name: model.name,
            publisher,
            role: 'chat',
            engine: 'llama.cpp',
            format: 'gguf',
            capabilities: {
              vision,
              tools: model.tools === true,
              ...(model.thinking && { reasoning: 'on' }),
            },
            defaults: { load: { flashAttention: true } },
          },
          variants: [],
          licenseName: model.license,
          licenseCommercial: openForCommercialUse(model.license, ranking.limitingLicenses),
          graphicsFloorMib: Math.round(
            (facts.activeParams ?? facts.params) * ranking.graphicsMibPerBillion,
          ),
          ...facts,
        })
        .onConflictDoNothing();
    } catch (error) {
      record.unresolved.push({
        id: summary.id,
        words: error instanceof Error ? error.message : String(error),
      });
    }
  });
}

/** Reads again the files of the rows that have a recipe, and answers how many
 *  it read. */
async function readFiles(
  rows: (typeof modelOffer.$inferSelect)[],
  ranking: ModelRanking,
): Promise<number> {
  const db = getDb()!;
  let read = 0;
  await each(
    rows.filter((row) => row.recipe !== null),
    async (row) => {
      try {
        const recipe = row.recipe!;
        const repository = await hub(recipe.repo);
        if (repository.gated) throw new Error(`${recipe.repo} asks for an account to download`);
        const seeing = recipe.vision === true && projectorOf(repository, recipe) !== undefined;
        const made = variantsOf(
          repository,
          recipe,
          ranking,
          seeing,
          row.params,
          await companionsOf(recipe),
        );
        const variants = keepingRevisions(made, row.variants);
        const identity = row.base.identity ?? (await makerOf(recipe.repo, hub));
        await db
          .update(modelOffer)
          .set({
            variants,
            base: {
              ...row.base,
              identity,
              capabilities: { ...row.base.capabilities, vision: seeing },
            },
            problem: made.length > 0 ? null : 'No file of this repository can be offered',
            ...(JSON.stringify(variants) !== JSON.stringify(row.variants) && {
              updatedAt: new Date(),
            }),
          })
          .where(eq(modelOffer.id, row.id));
        read += 1;
      } catch (error) {
        await db
          .update(modelOffer)
          .set({ problem: error instanceof Error ? error.message : String(error) })
          .where(eq(modelOffer.id, row.id));
      }
    },
  );
  return read;
}

/** Names the maker of each row with no recipe, which the Hub says once. */
async function readMakers(rows: (typeof modelOffer.$inferSelect)[]): Promise<void> {
  const db = getDb()!;
  await each(
    rows.filter((row) => row.recipe === null && !row.base.identity && row.variants[0]),
    async (row) => {
      try {
        const identity = await makerOf(row.variants[0]!.source.repo, hub);
        await db
          .update(modelOffer)
          .set({ base: { ...row.base, identity } })
          .where(eq(modelOffer.id, row.id));
      } catch (error) {
        console.error(
          `[models] the maker of ${row.id}:`,
          error instanceof Error ? error.message : error,
        );
      }
    },
  );
}

/** Reads the files of one row a person just added. */
export async function readRowFiles(id: string): Promise<void> {
  const db = getDb()!;
  const rows = await db.select().from(modelOffer).where(eq(modelOffer.id, id));
  await readFiles(rows, await readRanking());
  forgetLoaded();
}

async function keepRecord(record: ModelRefreshRecord): Promise<void> {
  await getDb()!
    .insert(modelSetting)
    .values({ key: 'refresh', value: record })
    .onConflictDoUpdate({
      target: modelSetting.key,
      set: { value: record, updatedAt: new Date() },
    });
  forgetLoaded();
}

/** One refresh of the whole data, after the first data the database lacks: the
 *  files of the rows a person or the first data added, then canirun.ai's rows
 *  and their files. Its record is kept once the first rows' files are read and
 *  again at its end. A source that does not answer leaves the rows as they are. */
export async function refreshModels(): Promise<ModelRefreshRecord> {
  await seedModels();
  const ranking = await readRanking();
  const db = getDb()!;
  const record: ModelRefreshRecord = {
    at: new Date().toISOString(),
    read: 0,
    resolved: 0,
    unresolved: [],
  };
  record.resolved = await readFiles(
    await db.select().from(modelOffer).where(eq(modelOffer.origin, 'data')),
    ranking,
  );
  await keepRecord(record);
  try {
    await readCanirun(record, ranking);
  } catch (error) {
    record.failure = error instanceof Error ? error.message : String(error);
  }
  const rows = await db.select().from(modelOffer);
  record.resolved += await readFiles(
    rows.filter((row) => row.origin !== 'data'),
    ranking,
  );
  await readMakers(rows);
  await keepRecord(record);
  return record;
}

/** The refresh, once the database holds the schema and once a day after it. */
export function startModelRefresh(): () => void {
  if (!getDb()) return () => undefined;
  const run = () =>
    void refreshModels().catch((error: unknown) =>
      console.error('[models] refresh:', error instanceof Error ? error.message : error),
    );
  run();
  const timer = setInterval(run, DAY_MS);
  timer.unref();
  return () => clearInterval(timer);
}
