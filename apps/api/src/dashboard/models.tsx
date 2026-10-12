import { Figures } from '@hearthscale/ui/server';
import { hogql } from './read.js';
import {
  LAST_30_DAYS,
  Section,
  Table,
  count,
  decimal,
  named,
  num,
  percent,
  text,
  type Page,
} from './parts.js';

/** Each model download of the last 30 days, once. */
const DOWNLOADS = `SELECT uuid,
    any(distinct_id) AS server,
    any(properties.model) AS model,
    any(properties.format) AS format,
    any(properties.outcome) AS outcome,
    any(toFloat(properties.size_gb)) AS size
  FROM events
  WHERE event = 'model_download_finished' AND ${LAST_30_DAYS}
  GROUP BY uuid`;

/** Each model load of the last 30 days, once. */
const LOADS = `SELECT uuid,
    any(distinct_id) AS server,
    any(properties.model) AS model,
    any(properties.quantization) AS quantization,
    any(properties.outcome) AS outcome,
    any(toFloat(properties.seconds)) AS seconds
  FROM events
  WHERE event = 'model_load_finished' AND ${LAST_30_DAYS}
  GROUP BY uuid`;

/** Each hour of a model's chat requests on a Server in the last 30 days,
 *  once. The speeds are the hour's medians. */
const USAGE = `SELECT uuid,
    any(distinct_id) AS server,
    any(properties.model) AS model,
    any(toFloat(properties.requests)) AS requests,
    any(toFloat(properties.answer_per_second)) AS answer,
    any(toFloat(properties.prompt_per_second)) AS prompt
  FROM events
  WHERE event = 'model_usage' AND ${LAST_30_DAYS}
  GROUP BY uuid`;

/** Each Server's first graphics device, its name and memory, as its last
 *  start told it: JSONExtract counts the devices from 1, and gives '' and 0
 *  for a Server with none. `known` is 1 for every Server that sent a
 *  start. */
const GRAPHICS = `SELECT distinct_id,
    1 AS known,
    argMax(JSONExtractString(properties, 'gpus', 1, 'name'), timestamp) AS gpu,
    argMax(JSONExtractFloat(properties, 'gpus', 1, 'memory_gb'), timestamp) AS gpu_memory
  FROM events
  WHERE event = 'server_started'
  GROUP BY distinct_id`;

/** Medians of hours, each weighed by its requests: the sum of speed times
 *  requests, over the requests of the hours that measured a speed. */
const SPEEDS = `sumIf(answer * requests, answer > 0), sumIf(requests, answer > 0),
  sumIf(prompt * requests, prompt > 0), sumIf(requests, prompt > 0)`;

const STEPS: Record<string, string> = {
  model_download_finished: 'Download',
  model_load_finished: 'Load',
};

/** Model downloads, loads and their speeds, by model and by hardware. */
export async function models(): Promise<Page> {
  const [
    [downloads = []],
    [loads = []],
    downloaded,
    loaded,
    byDevice,
    byMemory,
    byQuantization,
    failures,
    speeds,
    deviceSpeeds,
  ] = await Promise.all([
    hogql(`SELECT countIf(outcome = 'completed'), countIf(outcome = 'failed'),
        countIf(outcome = 'cancelled'), sumIf(size, outcome = 'completed')
      FROM (${DOWNLOADS})`),
    hogql(`SELECT countIf(outcome = 'completed'), countIf(outcome = 'failed') FROM (${LOADS})`),
    hogql(`SELECT model, format, countIf(outcome = 'completed'), countIf(outcome = 'failed'),
        countIf(outcome = 'cancelled'), count(DISTINCT server)
      FROM (${DOWNLOADS})
      GROUP BY model, format
      ORDER BY count() DESC, model, format
      LIMIT 20`),
    hogql(`SELECT model, countIf(outcome = 'completed'), countIf(outcome = 'failed'),
        avgIf(seconds, outcome = 'completed'), count(DISTINCT server)
      FROM (${LOADS})
      GROUP BY model
      ORDER BY count() DESC, model
      LIMIT 20`),
    hogql(`SELECT graphics.known, graphics.gpu, graphics.gpu_memory,
        countIf(loads.outcome = 'completed'), countIf(loads.outcome = 'failed')
      FROM (${LOADS}) AS loads
      LEFT JOIN (${GRAPHICS}) AS graphics ON loads.server = graphics.distinct_id
      GROUP BY graphics.known, graphics.gpu, graphics.gpu_memory
      ORDER BY count() DESC, graphics.gpu
      LIMIT 20`),
    hogql(`SELECT graphics.known, graphics.gpu_memory,
        countIf(loads.outcome = 'completed'), countIf(loads.outcome = 'failed')
      FROM (${LOADS}) AS loads
      LEFT JOIN (${GRAPHICS}) AS graphics ON loads.server = graphics.distinct_id
      GROUP BY graphics.known, graphics.gpu_memory
      ORDER BY graphics.gpu_memory DESC, graphics.known
      LIMIT 20`),
    hogql(`SELECT quantization, countIf(outcome = 'completed'), countIf(outcome = 'failed')
      FROM (${LOADS})
      GROUP BY quantization
      ORDER BY count() DESC, quantization
      LIMIT 20`),
    hogql(`SELECT event, properties.error_kind AS kind, count(DISTINCT uuid) AS failures,
        count(DISTINCT distinct_id)
      FROM events
      WHERE event IN ('model_download_finished', 'model_load_finished')
        AND properties.outcome = 'failed' AND ${LAST_30_DAYS}
      GROUP BY event, kind
      ORDER BY failures DESC, event, kind
      LIMIT 20`),
    hogql(`SELECT model, sum(requests) AS total, ${SPEEDS}, count(DISTINCT server)
      FROM (${USAGE})
      GROUP BY model
      ORDER BY total DESC, model
      LIMIT 20`),
    hogql(`SELECT graphics.known, graphics.gpu, graphics.gpu_memory, sum(requests) AS total,
        ${SPEEDS}
      FROM (${USAGE}) AS hours
      LEFT JOIN (${GRAPHICS}) AS graphics ON hours.server = graphics.distinct_id
      GROUP BY graphics.known, graphics.gpu, graphics.gpu_memory
      ORDER BY total DESC, graphics.gpu
      LIMIT 20`),
  ]);

  const gigabytes = (value: unknown) => `${count(value)} GB`;
  /** A graphics device's words: none where the Server has none, and not
   *  known where no start of the Server was seen. */
  const device = (known: unknown, gpu: unknown) =>
    num(known) === 0 ? 'Not known' : named(gpu, 'None');
  const speed = (sum: unknown, weight: unknown) =>
    num(weight) === 0 ? '' : decimal(num(sum) / num(weight));
  const success = (completed: unknown, failed: unknown) =>
    percent(num(completed), num(completed) + num(failed));
  const outcomes = [
    { label: 'Completed', numeric: true },
    { label: 'Failed', numeric: true },
    { label: 'Completed share', numeric: true },
  ];

  return {
    title: 'Models and hardware',
    body: (
      <>
        <Section title="Last 30 days" first>
          <Figures
            figures={[
              { label: 'Downloads completed', value: count(downloads[0]) },
              { label: 'Downloads failed', value: count(downloads[1]) },
              { label: 'Downloads cancelled', value: count(downloads[2]) },
              { label: 'Gigabytes downloaded', value: count(downloads[3]) },
              { label: 'Loads completed', value: count(loads[0]) },
              { label: 'Loads failed', value: count(loads[1]) },
            ]}
          />
        </Section>
        <Section title="Downloads by model">
          <Table
            label="Model downloads by model"
            columns={[
              { label: 'Model' },
              { label: 'Format' },
              { label: 'Completed', numeric: true },
              { label: 'Failed', numeric: true },
              { label: 'Cancelled', numeric: true },
              { label: 'Servers', numeric: true },
            ]}
            rows={downloaded.map(([model, format, done, failed, cancelled, n]) => ({
              key: `${text(model)} ${text(format)}`,
              cells: [
                text(model),
                text(format),
                count(done),
                count(failed),
                count(cancelled),
                count(n),
              ],
            }))}
            empty="No model download ended in the last 30 days"
          />
        </Section>
        <Section title="Loads by model">
          <Table
            label="Model loads by model"
            columns={[
              { label: 'Model' },
              ...outcomes,
              { label: 'Seconds to load', numeric: true },
              { label: 'Servers', numeric: true },
            ]}
            rows={loaded.map(([model, done, failed, seconds, n]) => ({
              key: text(model),
              cells: [
                text(model),
                count(done),
                count(failed),
                success(done, failed),
                num(done) === 0 ? '' : decimal(seconds),
                count(n),
              ],
            }))}
            empty="No model load ended in the last 30 days"
          />
        </Section>
        <Section title="Loads by graphics device">
          <Table
            label="Model loads by the Server's first graphics device"
            columns={[
              { label: 'Graphics device' },
              { label: 'Graphics memory', numeric: true },
              ...outcomes,
            ]}
            rows={byDevice.map(([known, gpu, memory, done, failed]) => ({
              key: `${num(known)} ${text(gpu)} ${num(memory)}`,
              cells: [
                device(known, gpu),
                text(gpu) ? gigabytes(memory) : '',
                count(done),
                count(failed),
                success(done, failed),
              ],
            }))}
            empty="No model load ended in the last 30 days"
          />
        </Section>
        <Section title="Loads by graphics memory">
          <Table
            label="Model loads by the memory of the Server's first graphics device"
            columns={[{ label: 'Graphics memory' }, ...outcomes]}
            rows={byMemory.map(([known, memory, done, failed]) => ({
              key: `${num(known)} ${num(memory)}`,
              cells: [
                num(known) === 0 ? 'Not known' : num(memory) === 0 ? 'None' : gigabytes(memory),
                count(done),
                count(failed),
                success(done, failed),
              ],
            }))}
            empty="No model load ended in the last 30 days"
          />
        </Section>
        <Section title="Loads by quantization">
          <Table
            label="Model loads by quantization"
            columns={[{ label: 'Quantization' }, ...outcomes]}
            rows={byQuantization.map(([quantization, done, failed]) => ({
              key: text(quantization),
              cells: [
                named(quantization, 'None given'),
                count(done),
                count(failed),
                success(done, failed),
              ],
            }))}
            empty="No model load ended in the last 30 days"
          />
        </Section>
        <Section title="Failures by kind">
          <Table
            label="Failed downloads and loads by kind of error"
            columns={[
              { label: 'Step' },
              { label: 'Kind' },
              { label: 'Failures', numeric: true },
              { label: 'Servers', numeric: true },
            ]}
            rows={failures.map(([event, kind, n, servers]) => ({
              key: `${text(event)} ${text(kind)}`,
              cells: [
                STEPS[text(event)] ?? text(event),
                named(kind, 'Not given'),
                count(n),
                count(servers),
              ],
            }))}
            empty="No download or load failed in the last 30 days"
          />
        </Section>
        <Section title="Speeds by model">
          <Table
            label="Tokens a second by model, the hourly medians weighed by their requests"
            columns={[
              { label: 'Model' },
              { label: 'Requests', numeric: true },
              { label: 'Answer tokens a second', numeric: true },
              { label: 'Prompt tokens a second', numeric: true },
              { label: 'Servers', numeric: true },
            ]}
            rows={speeds.map(
              ([model, requests, answer, answerWeight, prompt, promptWeight, n]) => ({
                key: text(model),
                cells: [
                  text(model),
                  count(requests),
                  speed(answer, answerWeight),
                  speed(prompt, promptWeight),
                  count(n),
                ],
              }),
            )}
            empty="No Server answered a request in the last 30 days"
          />
        </Section>
        <Section title="Speeds by graphics device">
          <Table
            label="Tokens a second by the Server's first graphics device, the hourly medians weighed by their requests"
            columns={[
              { label: 'Graphics device' },
              { label: 'Graphics memory', numeric: true },
              { label: 'Requests', numeric: true },
              { label: 'Answer tokens a second', numeric: true },
              { label: 'Prompt tokens a second', numeric: true },
            ]}
            rows={deviceSpeeds.map(
              ([known, gpu, memory, requests, answer, answerWeight, prompt, promptWeight]) => ({
                key: `${num(known)} ${text(gpu)} ${num(memory)}`,
                cells: [
                  device(known, gpu),
                  text(gpu) ? gigabytes(memory) : '',
                  count(requests),
                  speed(answer, answerWeight),
                  speed(prompt, promptWeight),
                ],
              }),
            )}
            empty="No Server answered a request in the last 30 days"
          />
        </Section>
      </>
    ),
  };
}
