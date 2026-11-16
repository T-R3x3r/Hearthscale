import {
  fitFiles,
  modelFit,
  type FirstInstallModel,
  type ModelsRecommendAnswer,
  type ModelsRecommendAsk,
  type OfferedModel,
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

const fitOf = (row: RankedRow, variant: ModelVariant, ask: ModelsRecommendAsk) =>
  modelFit(ask, fitFiles(variant.files), row.base.role);

const isText = (role: string): boolean => role === 'chat' || role === 'utility';

/** The tokens a second a text model reaches, estimated from the parameters a
 *  token uses and the share of its memory on each kind of memory. */
function tokensPerSecond(
  row: RankedRow,
  variant: ModelVariant,
  ask: ModelsRecommendAsk,
  ranking: ModelRanking,
): number | null {
  const params = row.activeParams ?? row.params;
  if (!params) return null;
  if (ask.sharedMemory) return ranking.rates.shared / params;
  const fit = fitOf(row, variant, ask);
  const onGraphics = Math.min(1, fit.graphicsMib / Math.max(1, fit.filesMib));
  const seconds =
    (params * onGraphics) / ranking.rates.graphics +
    (params * (1 - onGraphics)) / ranking.rates.system;
  return 1 / seconds;
}

/** Whether a variant reaches the floor's speed: only a text model has a speed. */
function fastEnough(
  row: RankedRow,
  variant: ModelVariant,
  ask: ModelsRecommendAsk,
  ranking: ModelRanking,
): boolean {
  if (!isText(row.base.role)) return true;
  const speed = tokensPerSecond(row, variant, ask, ranking);
  return speed === null || speed >= ranking.floorTokensPerSecond;
}

/** The best variant of a row the computer's fastest memory holds whole. */
function wholeVariant(
  row: RankedRow,
  ask: ModelsRecommendAsk,
  ranking: ModelRanking,
): ModelVariant | undefined {
  return row.variants.find(
    (variant) =>
      fitOf(row, variant, ask).kind === 'whole' && fastEnough(row, variant, ask, ranking),
  );
}

/** The variant of a row the same computer with no graphics device would be
 *  offered, on its processor and system memory alone: for a text model the best
 *  that reaches the floor there; for any other the smallest, since nothing
 *  estimates its speed and the largest is the slowest. */
function processorVariant(
  row: RankedRow,
  ask: ModelsRecommendAsk,
  ranking: ModelRanking,
): ModelVariant | undefined {
  const alone = { ...ask, graphicsMib: 0, sharedMemory: false };
  const fitting = row.variants.filter(
    (variant) =>
      fitOf(row, variant, alone).kind === 'processor' && fastEnough(row, variant, alone, ranking),
  );
  return isText(row.base.role) ? fitting[0] : fitting[fitting.length - 1];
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
 * The answer for one computer: for each kind the rows that suit it, best first,
 * each at the variant its graphics device holds whole, else at the one its
 * processor runs alone, as the same computer with no graphics device would be
 * offered it, its admin floor of graphics memory included. A graphics device
 * never takes away a row the computer would be offered without it, and each
 * text model it offers states its estimated speed. Its first
 * install offers the kind's best text model, the small text model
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
  const allowed = rows.filter((row) => !row.hidden && ask.runtimes.includes(row.base.engine));
  const running = allowed.flatMap((row) => {
    const floor = row.graphicsFloorMib ?? 0;
    const variant =
      (graphics >= floor ? wholeVariant(row, ask, ranking) : undefined) ??
      (floor <= 0 ? processorVariant(row, ask, ranking) : undefined);
    return variant ? [{ row, variant }] : [];
  });
  const kinds: Record<string, OfferedModel[]> = {};
  const estimatedSpeeds: Record<string, number> = {};
  const offer = (row: RankedRow, variant: ModelVariant): OfferedModel => {
    const speed = isText(row.base.role) ? tokensPerSecond(row, variant, ask, ranking) : null;
    if (speed !== null) estimatedSpeeds[row.id] = speed;
    return offered(row, variant);
  };
  for (const { row, variant } of running.sort((a, b) => order(a.row, b.row))) {
    const kind = (kinds[row.kind] ??= []);
    if (kind.length < ranking.limit) kind.push(offer(row, variant));
  }

  const small = ranking.small
    .map((id) => running.find(({ row }) => row.id === id))
    .find((held) => held !== undefined);
  if (small && !kinds.chat?.some((model) => model.id === small.row.id)) {
    (kinds.chat ??= []).push(offer(small.row, small.variant));
  }
  const firstInstall: FirstInstallModel[] = [];
  const big = kinds.chat?.[0];
  if (big) firstInstall.push({ role: 'chat', id: big.id, ticked: true });
  if (small ?? big) {
    firstInstall.push({ role: 'utility', id: (small?.row.id ?? big?.id)!, ticked: true });
  }
  const image = running.find(
    ({ row, variant }) => row.kind === 'image' && fitOf(row, variant, ask).kind === 'whole',
  );
  if (image) firstInstall.push({ role: 'image', id: image.row.id, ticked: false });
  return { version, kinds, firstInstall, contextTokens: ranking.contextTokens, estimatedSpeeds };
}
