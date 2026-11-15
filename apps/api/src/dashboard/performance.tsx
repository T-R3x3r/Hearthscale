import { sql } from 'drizzle-orm';
import { Bento, Figures } from '@hearthscale/ui/server';
import { modelPerformance as row } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import { hogql } from './read.js';
import {
  GPU_NAME,
  Table,
  count,
  dayWords,
  decimal,
  gigabytes,
  num,
  text,
  type Page,
} from './parts.js';
import { quoted, scope } from './scope.js';

/** How many days of reports the page reads, today included. */
const DAYS_READ = 30;

/** How many rows each table shows, the most reported first. */
const ROWS = 50;

/** The name of a row's graphics device with the most memory, '' for none. */
const GPU = sql`coalesce((select d->>'name' from jsonb_array_elements(${row.devices}) d
  order by (d->>'memoryGb')::int desc limit 1), '')`;

/** The memory of a row's graphics device with the most memory, in GB. */
const GPU_GB = sql`coalesce((select max((d->>'memoryGb')::int) from jsonb_array_elements(${row.devices}) d), 0)`;

/** The median of a number in a jsonb column, over the rows that hold it. */
const median = (column: unknown, key: string) =>
  sql`percentile_cont(0.5) within group (order by (${column}->>${key})::float)`;

/**
 * How models ran on the Servers whose person shares usage data, from the
 * daily performance reports of the last 30 days: text models by graphics
 * device, media jobs and runtime builds. A report names no device, so a
 * row counts unless its processor, memory and largest graphics device are
 * those an excluded device's Server started with last.
 */
export async function performance(): Promise<Page> {
  const db = getDb()!;
  const known = await scope();
  const out = [...known.byHand, ...known.byAdmin];
  const hardware =
    out.length === 0
      ? []
      : await hogql(`SELECT
            argMax(properties.cpu, timestamp),
            argMax(toInt(properties.memory_gb), timestamp),
            argMax(${GPU_NAME}, timestamp)
          FROM (${known.all})
          WHERE event = 'server_started' AND device IN (${quoted(out)})
          GROUP BY device`);
  const excluded =
    hardware.length === 0
      ? sql`false`
      : sql`(coalesce(${row.cpu}, ''), ${row.memoryGb}, ${GPU}) in (${sql.join(
          hardware.map(
            ([cpu, memory, gpu]) => sql`(${text(cpu)}, ${num(memory)}::int, ${text(gpu)})`,
          ),
          sql`, `,
        )})`;
  const recent = sql`${row.day} > current_date - ${DAYS_READ}::int`;
  const counted = sql`${recent} and not ${excluded}`;

  const [totals, texts, jobs, builds] = await Promise.all([
    db.execute(sql`select
        count(*) filter (where ${counted}) as model_days,
        count(distinct ${row.model}) filter (where ${counted}) as models,
        count(distinct nullif(${GPU}, '')) filter (where ${counted}) as gpus,
        max(${row.day}) filter (where ${counted}) as last_day,
        count(*) filter (where ${recent} and ${excluded}) as excluded
      from ${row}`),
    db.execute(sql`select ${row.model} as model, coalesce(${row.quantization}, '') as quantization,
        ${GPU} as gpu, ${GPU_GB} as gpu_gb,
        count(*) as model_days,
        sum((${row.loads}->>'ok')::int) as loads, sum((${row.loads}->>'failed')::int) as failed,
        ${median(row.loads, 'seconds')} as seconds, ${median(row.loads, 'context')} as context,
        ${median(row.loads, 'deviceMib')} as device_mib,
        ${median(row.answers, 'promptPerSecond')} as prompt,
        ${median(row.answers, 'answerPerSecond')} as answer
      from ${row}
      where ${counted} and (${row.loads} is not null or ${row.answers} is not null)
      group by 1, 2, 3, 4
      order by model_days desc, 1, 3
      limit ${ROWS}`),
    db.execute(sql`select ${row.model} as model, j->>'kind' as kind, ${GPU} as gpu,
        ${GPU_GB} as gpu_gb, count(*) as model_days,
        sum((j->>'ok')::int) as jobs, sum((j->>'failed')::int) as failed,
        percentile_cont(0.5) within group (order by (j->>'seconds')::float) as seconds
      from ${row}, jsonb_array_elements(${row.jobs}) j
      where ${counted}
      group by 1, 2, 3, 4
      order by model_days desc, 1, 2, 3
      limit ${ROWS}`),
    db.execute(sql`select ${row.build} as build, count(*) as model_days,
        sum((${row.loads}->>'ok')::int) as loads, sum((${row.loads}->>'failed')::int) as failed
      from ${row}
      where ${counted}
      group by 1
      order by model_days desc, 1
      limit ${ROWS}`),
  ]);
  /** The rows of an answer, each its columns in the order the query names
   *  them. */
  const cells = (result: { rows: Record<string, unknown>[] }) => result.rows.map(Object.values);
  const [measured, models, devices, last, left] = cells(totals)[0] ?? [];
  const gpuWords = (gpu: unknown, memory: unknown) =>
    text(gpu) ? `${text(gpu)}, ${gigabytes(memory)}` : 'None';
  const speed = (value: unknown) => (value === null ? '' : decimal(value));

  return {
    title: 'Model performance',
    body: (
      <Bento>
        <Figures
          figures={[
            {
              label: 'Model days in 30 days',
              value: count(measured),
              tip: 'One model on one Server on one day, from a daily performance report.',
            },
            { label: 'Models', value: count(models) },
            { label: 'Graphics devices', value: count(devices) },
            { label: 'Last report', value: last ? dayWords(text(last)) : 'None' },
            {
              label: 'Excluded model days',
              value: count(left),
              tip: 'Rows whose processor, memory and largest graphics device match an excluded device. A report names no device.',
            },
          ]}
        />
        <Table
          title="Text models, last 30 days"
          label="Loads and speeds of text models by the Server's graphics device with the most memory, medians of the model days"
          columns={[
            { label: 'Model' },
            { label: 'Quantization' },
            { label: 'Graphics device' },
            { label: 'Model days', numeric: true },
            { label: 'Loads', numeric: true },
            { label: 'Failed', numeric: true },
            { label: 'Load seconds', numeric: true },
            { label: 'Context', numeric: true },
            { label: 'Graphics MiB', numeric: true },
            { label: 'Prompt tokens a second', numeric: true },
            { label: 'Answer tokens a second', numeric: true },
          ]}
          rows={cells(texts).map(
            ([
              model,
              quantization,
              gpu,
              gpuGb,
              days,
              ok,
              failed,
              seconds,
              context,
              mib,
              prompt,
              answer,
            ]) => ({
              key: `${text(model)} ${text(quantization)} ${text(gpu)} ${num(gpuGb)}`,
              cells: [
                text(model),
                text(quantization),
                gpuWords(gpu, gpuGb),
                count(days),
                count(ok),
                count(failed),
                speed(seconds),
                context === null ? '' : count(context),
                mib === null ? '' : count(mib),
                speed(prompt),
                speed(answer),
              ],
            }),
          )}
          empty="No text model was reported in the last 30 days"
        />
        <Table
          title="Media jobs, last 30 days"
          span={7}
          label="Media jobs by model, kind and the Server's graphics device with the most memory"
          columns={[
            { label: 'Model' },
            { label: 'Kind' },
            { label: 'Graphics device' },
            { label: 'Jobs', numeric: true },
            { label: 'Failed', numeric: true },
            { label: 'Median seconds', numeric: true },
          ]}
          rows={cells(jobs).map(([model, kind, gpu, gpuGb, , ok, failed, seconds]) => ({
            key: `${text(model)} ${text(kind)} ${text(gpu)} ${num(gpuGb)}`,
            cells: [
              text(model),
              text(kind),
              gpuWords(gpu, gpuGb),
              count(ok),
              count(failed),
              speed(seconds),
            ],
          }))}
          empty="No media job was reported in the last 30 days"
        />
        <Table
          title="Runtime builds, last 30 days"
          span={5}
          label="Model days and loads by the runtime build that ran the model"
          columns={[
            { label: 'Build' },
            { label: 'Model days', numeric: true },
            { label: 'Loads', numeric: true },
            { label: 'Failed', numeric: true },
          ]}
          rows={cells(builds).map(([build, days, ok, failed]) => ({
            key: text(build),
            cells: [text(build), count(days), count(ok), count(failed)],
          }))}
          empty="No model was reported in the last 30 days"
        />
      </Bento>
    ),
  };
}
