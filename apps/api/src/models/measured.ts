import { sql } from 'drizzle-orm';
import {
  graphicsGroup,
  reportedModel,
  type MeasuredGraphics,
  type MeasuredSpeed,
  type MeasuredSpeedsAnswer,
} from '@hearthscale/contract';
import { modelPerformance as report } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import { REPORT_GPU, leftOutReports, scope } from '../dashboard/scope.js';
import { loadModels } from './store.js';

/**
 * The writing speeds the site publishes, from the daily performance reports:
 * for each model of Hearthscale's catalogue and quantization, the median
 * over the computers of one graphics group, where at least five computers
 * reported it in the last 30 days. A model outside the catalogue, such as a
 * private repository, is never published. The api reads them once an hour, so
 * a request never waits on PostHog, and leaves out the devices the usage
 * dashboard leaves out.
 */

const DAYS = 30;
const LEAST_COMPUTERS = 5;
const READ_MS = 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;

/** The name of a report's largest graphics card of its own, '' for none. */
const CARD = sql`coalesce((select d->>'name' from jsonb_array_elements(${report.devices}) d
  where not (d->>'unified')::boolean order by (d->>'memoryGb')::int desc limit 1), '')`;

/** The memory of a report's largest graphics card of its own, in GB. */
const CARD_GB = sql`coalesce((select max((d->>'memoryGb')::int) from jsonb_array_elements(${report.devices}) d
  where not (d->>'unified')::boolean), 0)`;

let held: MeasuredSpeedsAnswer | null = null;

/** The last speeds read, or none before the first read succeeds. */
export const measuredSpeeds = (): MeasuredSpeedsAnswer | null => held;

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

async function readMeasured(): Promise<MeasuredSpeedsAnswer> {
  const models = await loadModels();
  if (!models) throw Error('the model data is not read yet');
  const catalogue = new Set(
    models.rows.flatMap((row) =>
      row.variants.map((variant) => reportedModel({ ...row.base, ...variant })),
    ),
  );
  const excluded = await leftOutReports(await scope());
  // One row for each model, quantization and computer: a report names no
  // device, so a computer is its processor, memory and largest graphics
  // device.
  const { rows } = await getDb()!.execute<{
    model: string;
    quantization: string;
    card: string;
    card_gb: number;
    speed: number;
  }>(sql`select ${report.model} as model, coalesce(${report.quantization}, '') as quantization,
      (array_agg(${CARD} order by ${CARD_GB} desc))[1] as card,
      max(${CARD_GB}) as card_gb,
      percentile_cont(0.5) within group (order by (${report.answers}->>'answerPerSecond')::float) as speed
    from ${report}
    where ${report.day} > current_date - ${DAYS}::int and not ${excluded}
      and ${report.model} <> 'custom' and ${report.answers}->>'answerPerSecond' is not null
    group by ${report.model}, 2, coalesce(${report.cpu}, ''), ${report.memoryGb}, ${REPORT_GPU}`);
  const groups = new Map<
    string,
    { model: string; quantization: string; graphics: MeasuredGraphics; speeds: number[] }
  >();
  for (const { model, quantization, card, card_gb, speed } of rows) {
    if (!catalogue.has(model)) continue;
    const graphics: MeasuredGraphics[] = [graphicsGroup(card_gb)];
    if (card) graphics.push({ kind: 'card', name: card, gb: card_gb });
    for (const group of graphics) {
      const key = JSON.stringify([model, quantization, group]);
      const entry = groups.get(key) ?? { model, quantization, graphics: group, speeds: [] };
      entry.speeds.push(speed);
      groups.set(key, entry);
    }
  }
  const speeds: MeasuredSpeed[] = [...groups.values()]
    .filter((group) => group.speeds.length >= LEAST_COMPUTERS)
    .map(({ model, quantization, graphics, speeds }) => ({
      model,
      quantization,
      graphics,
      computers: speeds.length,
      answerPerSecond: Math.round(median(speeds) * 10) / 10,
    }));
  return { speeds };
}

/** Reads the speeds now and once an hour after, and five minutes after a read
 *  that fails, which keeps the speeds read before; the returned function
 *  stops it. */
export function startMeasuredSpeeds(): () => void {
  if (!getDb()) return () => undefined;
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  const next = (ms: number) => {
    if (stopped) return;
    timer = setTimeout(read, ms);
    timer.unref();
  };
  const read = () =>
    void readMeasured().then(
      (answer) => {
        held = answer;
        next(READ_MS);
      },
      (error: unknown) => {
        console.error('[models] measured speeds:', error instanceof Error ? error.message : error);
        next(RETRY_MS);
      },
    );
  read();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
