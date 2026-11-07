import type {
  FirstInstallModel,
  ModelsRecommendAnswer,
  ModelsRecommendAsk,
  OfferedModel,
} from '@hearthscale/contract';
import type { ModelBase, ModelRanking, ModelVariant } from '@hearthscale/db';

/** One row of the data, as the ranking reads it. */
export interface RankedRow {
  id: string;
  kind: string;
  base: ModelBase;
  variants: ModelVariant[];
  quality: number | null;
  released: string | null;
  params: number | null;
  activeParams: number | null;
  licenseName: string | null;
  licenseCommercial: boolean;
  pin: number | null;
  hidden: boolean;
  graphicsFloorMib: number | null;
}

/** The graphics memory the Server leaves to other programs, in MiB. */
const GRAPHICS_RESERVE_MIB = 512;
const MIB = 1024 * 1024;

const mibOf = (bytes: number): number => Math.floor(bytes / MIB);

/** What models may take of a graphics device, by the Server's memory rule: a
 *  shared memory counts only as system memory. */
const graphicsRoom = (ask: ModelsRecommendAsk): number =>
  ask.sharedMemory ? 0 : Math.max(0, ask.graphicsMib - GRAPHICS_RESERVE_MIB);

/** The memory a variant takes, in MiB, as the Server weighs it: every file, a
 *  projector taking a third more once loaded than its file. */
function memoryMib(variant: ModelVariant): number {
  const bytes = variant.files.reduce(
    (sum, file) => sum + (file.part === 'projector' ? (file.sizeBytes * 4) / 3 : file.sizeBytes),
    0,
  );
  return mibOf(bytes);
}

/** The Server's rule of a model it calls roomy: what the graphics device
 *  leaves of it takes at most half of the computer's memory. */
const fits = (ask: ModelsRecommendAsk, mib: number): boolean =>
  Math.max(0, mib - graphicsRoom(ask)) <= ask.systemMib / 2;

const isText = (role: string): boolean => role === 'chat' || role === 'utility';

/** The tokens a second a text model reaches, estimated from the parameters a
 *  token uses and the share of its memory on each kind of memory. */
export function tokensPerSecond(
  row: RankedRow,
  variant: ModelVariant,
  ask: ModelsRecommendAsk,
  ranking: ModelRanking,
): number | null {
  const params = row.activeParams ?? row.params;
  if (!params) return null;
  if (ask.sharedMemory) return ranking.rates.shared / params;
  const onGraphics = Math.min(1, graphicsRoom(ask) / Math.max(1, memoryMib(variant)));
  const seconds =
    (params * onGraphics) / ranking.rates.graphics +
    (params * (1 - onGraphics)) / ranking.rates.system;
  return 1 / seconds;
}

/** What a job's model may take of the computer's fastest memory, in MiB. */
const jobRoom = (ask: ModelsRecommendAsk, ranking: ModelRanking): number =>
  ask.sharedMemory ? ask.systemMib / 2 : graphicsRoom(ask) * ranking.jobShare;

/** The best variant of a row this computer runs: for a text model the best at
 *  the floor's speed; for any other the best its graphics device holds whole,
 *  else the best that fits at all. None where no variant does. */
function bestVariant(
  row: RankedRow,
  ask: ModelsRecommendAsk,
  ranking: ModelRanking,
): ModelVariant | undefined {
  const fitting = row.variants.filter((variant) => fits(ask, memoryMib(variant)));
  if (!isText(row.base.role)) {
    return fitting.find((variant) => memoryMib(variant) <= jobRoom(ask, ranking)) ?? fitting[0];
  }
  return fitting.find((variant) => {
    const speed = tokensPerSecond(row, variant, ask, ranking);
    return speed === null || speed >= ranking.floorTokensPerSecond;
  });
}

function offered(row: RankedRow, variant: ModelVariant): OfferedModel {
  return {
    ...row.base,
    ...variant,
    ...(row.licenseName && {
      license: { name: row.licenseName, commercial: row.licenseCommercial },
    }),
  };
}

/** A person's pin first, then the quality score, then the newest. */
function order(a: RankedRow, b: RankedRow): number {
  const pinned = (a.pin ?? Infinity) - (b.pin ?? Infinity);
  if (pinned) return pinned;
  const quality = (b.quality ?? -1) - (a.quality ?? -1);
  if (quality) return quality;
  return (b.released ?? '').localeCompare(a.released ?? '') || a.id.localeCompare(b.id);
}

/**
 * The answer for one computer: for each kind the rows it runs, best first.
 * Its first install offers the kind's best text model, the small text model
 * that also serves as the utility model, and, unticked, the best image model
 * its graphics device holds whole.
 */
export function recommend(
  rows: RankedRow[],
  ranking: ModelRanking,
  ask: ModelsRecommendAsk,
  version: string,
): Omit<ModelsRecommendAnswer, 'usualParts'> {
  const graphics = ask.sharedMemory ? ask.systemMib : ask.graphicsMib;
  const running = rows
    .filter(
      (row) =>
        !row.hidden &&
        ask.runtimes.includes(row.base.engine) &&
        (!ask.kinds || ask.kinds.includes(row.kind)) &&
        graphics >= (row.graphicsFloorMib ?? 0),
    )
    .flatMap((row) => {
      const variant = bestVariant(row, ask, ranking);
      return variant ? [{ row, variant }] : [];
    });
  const kinds: Record<string, OfferedModel[]> = {};
  for (const { row, variant } of running.sort((a, b) => order(a.row, b.row))) {
    const kind = (kinds[row.kind] ??= []);
    if (kind.length < ranking.limit) kind.push(offered(row, variant));
  }

  const small = ranking.small
    .map((id) => running.find(({ row }) => row.id === id))
    .find((held) => held !== undefined);
  if (small && !kinds.chat?.some((model) => model.id === small.row.id)) {
    (kinds.chat ??= []).push(offered(small.row, small.variant));
  }
  const firstInstall: FirstInstallModel[] = [];
  const big = kinds.chat?.[0];
  if (big) firstInstall.push({ role: 'chat', id: big.id, ticked: true });
  if (small ?? big) {
    firstInstall.push({ role: 'utility', id: (small?.row.id ?? big?.id)!, ticked: true });
  }
  const image = running.find(
    ({ row, variant }) => row.kind === 'image' && memoryMib(variant) <= jobRoom(ask, ranking),
  );
  if (image) firstInstall.push({ role: 'image', id: image.row.id, ticked: false });
  return { version, kinds, firstInstall };
}
