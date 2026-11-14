import { Bento, Figures } from '@hearthscale/ui/server';
import { hogql } from './read.js';
import {
  DAYS,
  Daily,
  GPU_MEMORY,
  GPU_NAME,
  LAST_30_DAYS,
  SYSTEMS,
  Table,
  count,
  gigabytes,
  minute,
  named,
  num,
  text,
  type Page,
} from './parts.js';

const ORIGINS: Record<string, string> = {
  this_computer: 'This device',
  another_computer: 'Another device',
};

/** How many runtime failures the list shows, the newest first. */
const NEWEST_FAILURES = 30;

/** How a runtime's process ended: the signal that ended it, or its exit
 *  code, a Windows code such as 0xC0000005 in hexadecimal. */
function exitWords(code: unknown, signal: unknown): string {
  if (text(signal)) return `Signal ${text(signal)}`;
  if (!text(code)) return '';
  const value = num(code);
  return value > 255 ? `0x${value.toString(16).toUpperCase().padStart(8, '0')}` : String(value);
}

/** Each Server's hardware as its last start in the last 30 days told it:
 *  its system, its memory, and its graphics device with the most memory. */
const HARDWARE = `SELECT distinct_id,
    argMax(properties.os, timestamp) AS os,
    argMax(toFloat(properties.memory_gb), timestamp) AS memory,
    argMax(${GPU_NAME}, timestamp) AS gpu,
    argMax(${GPU_MEMORY}, timestamp) AS gpu_memory
  FROM events
  WHERE event = 'server_started' AND ${LAST_30_DAYS}
  GROUP BY distinct_id`;

/** The Servers: how many run, how many someone owns (a desktop on the
 *  same computer told the Server its installation) and how many someone
 *  uses (a desktop's message went to it), the requests they answer, their
 *  hardware and version, and how their runtimes fail. */
export async function servers(): Promise<Page> {
  const [
    [all = []],
    [recent = []],
    [used = []],
    perDay,
    origins,
    versions,
    systems,
    graphics,
    failures,
    newest,
  ] = await Promise.all([
    hogql(`SELECT count(DISTINCT distinct_id) FROM events WHERE properties.source = 'server'`),
    hogql(`SELECT
          count(DISTINCT distinct_id),
          uniqExactIf(distinct_id, coalesce(properties.installation_id, '') != '')
        FROM events
        WHERE properties.source = 'server' AND ${LAST_30_DAYS}`),
    hogql(`SELECT
          count(DISTINCT properties.server_id),
          uniqExactIf(properties.server_id, properties.model_location = 'another_computer')
        FROM events
        WHERE event = 'message_sent' AND coalesce(properties.server_id, '') != '' AND ${LAST_30_DAYS}`),
    hogql(`SELECT toDate(timestamp) AS day, count(DISTINCT distinct_id)
        FROM events
        WHERE properties.source = 'server' AND ${DAYS}
        GROUP BY day`),
    hogql(`SELECT origin, sum(requests) AS total, sum(prompt), sum(answer), count(DISTINCT server)
        FROM (
          SELECT uuid,
            any(distinct_id) AS server,
            any(properties.origin) AS origin,
            any(toFloat(properties.requests)) AS requests,
            any(toFloat(properties.prompt_tokens)) AS prompt,
            any(toFloat(properties.answer_tokens)) AS answer
          FROM events
          WHERE event = 'model_usage' AND ${LAST_30_DAYS}
          GROUP BY uuid
        )
        GROUP BY origin
        ORDER BY total DESC, origin`),
    hogql(`SELECT version, count() AS servers
        FROM (
          SELECT distinct_id, argMax(properties.app_version, timestamp) AS version
          FROM events
          WHERE properties.source = 'server' AND ${LAST_30_DAYS}
          GROUP BY distinct_id
        )
        GROUP BY version
        ORDER BY servers DESC, version
        LIMIT 20`),
    hogql(`SELECT os, memory, count() AS servers
        FROM (${HARDWARE})
        GROUP BY os, memory
        ORDER BY servers DESC, os, memory
        LIMIT 20`),
    hogql(`SELECT gpu, gpu_memory, count() AS servers
        FROM (${HARDWARE})
        GROUP BY gpu, gpu_memory
        ORDER BY servers DESC, gpu, gpu_memory
        LIMIT 20`),
    hogql(`SELECT properties.build AS build, properties.error_kind AS kind,
          count(DISTINCT uuid) AS failures, count(DISTINCT distinct_id)
        FROM events
        WHERE event = 'runtime_failed' AND ${LAST_30_DAYS}
        GROUP BY build, kind
        ORDER BY failures DESC, build, kind
        LIMIT 20`),
    hogql(`SELECT f.at, f.server, f.build, f.model, f.kind, f.exit_code, f.signal, f.place,
          h.gpu, h.gpu_memory, h.memory
        FROM (
          SELECT timestamp AS at, distinct_id AS server,
            properties.build AS build,
            properties.model AS model,
            properties.error_kind AS kind,
            properties.exit_code AS exit_code,
            properties.signal AS signal,
            properties.place AS place
          FROM events
          WHERE event = 'runtime_failed' AND ${LAST_30_DAYS}
          ORDER BY timestamp DESC
          LIMIT ${NEWEST_FAILURES}
        ) AS f
        LEFT JOIN (${HARDWARE}) AS h ON h.distinct_id = f.server
        ORDER BY f.at DESC`),
  ]);

  return {
    title: 'Servers',
    body: (
      <Bento>
        <Figures
          figures={[
            { label: 'Servers', value: count(all[0]) },
            { label: 'Running in 30 days', value: count(recent[0]) },
            { label: 'Owned in 30 days', value: count(recent[1]) },
            { label: 'Used in 30 days', value: count(used[0]) },
            { label: 'Used from another device in 30 days', value: count(used[1]) },
          ]}
        />
        <Daily
          title="Servers running per day"
          label="Servers that sent an event, per day, last 30 days"
          rows={perDay}
          span={8}
        />
        <Table
          title="Versions, last 30 days"
          span={4}
          label="Servers by the version they ran last"
          columns={[{ label: 'Version' }, { label: 'Servers', numeric: true }]}
          rows={versions.map(([version, n]) => ({
            key: text(version),
            cells: [named(version, 'Unknown'), count(n)],
          }))}
          empty="No Server sent an event in the last 30 days"
        />
        <Table
          title="Requests, last 30 days"
          span={7}
          label="Chat requests by where they came from"
          columns={[
            { label: 'From' },
            { label: 'Requests', numeric: true },
            { label: 'Prompt tokens', numeric: true },
            { label: 'Answer tokens', numeric: true },
            { label: 'Servers', numeric: true },
          ]}
          rows={origins.map(([origin, requests, prompt, answer, n]) => ({
            key: text(origin),
            cells: [
              ORIGINS[text(origin)] ?? named(origin, 'Unknown'),
              count(requests),
              count(prompt),
              count(answer),
              count(n),
            ],
          }))}
          empty="No Server answered a request in the last 30 days"
        />
        <Table
          title="Runtime failures, last 30 days"
          span={5}
          label="Runtime failures by build and kind"
          columns={[
            { label: 'Build' },
            { label: 'Kind' },
            { label: 'Failures', numeric: true },
            { label: 'Servers', numeric: true },
          ]}
          rows={failures.map(([build, kind, n, servers]) => ({
            key: `${text(build)} ${text(kind)}`,
            cells: [text(build), text(kind), count(n), count(servers)],
          }))}
          empty="No runtime failed in the last 30 days"
        />
        <Table
          title="Newest runtime failures"
          label="The newest runtime failures, with how the runtime ended and the hardware of the Server"
          columns={[
            { label: 'Time' },
            { label: 'Server' },
            { label: 'Build' },
            { label: 'Model' },
            { label: 'Kind' },
            { label: 'Exit' },
            { label: 'Source line' },
            { label: 'Graphics device' },
            { label: 'Memory', numeric: true },
          ]}
          rows={newest.map(
            ([at, server, build, model, kind, code, signal, place, gpu, gpuMemory, memory]) => ({
              key: `${text(at)} ${text(server)}`,
              cells: [
                minute(new Date(text(at))),
                text(server).slice(0, 8),
                text(build),
                text(model),
                text(kind),
                exitWords(code, signal),
                text(place),
                text(gpu) ? `${text(gpu)}, ${gigabytes(gpuMemory)}` : 'None',
                text(memory) ? gigabytes(memory) : '',
              ],
            }),
          )}
          empty="No runtime failed in the last 30 days"
        />
        <Table
          title="Systems, last 30 days"
          span={6}
          label="Servers by system and memory, as they last started"
          columns={[
            { label: 'System' },
            { label: 'Memory', numeric: true },
            { label: 'Servers', numeric: true },
          ]}
          rows={systems.map(([os, memory, n]) => ({
            key: `${text(os)} ${num(memory)}`,
            cells: [SYSTEMS[text(os)] ?? named(os, 'Unknown'), gigabytes(memory), count(n)],
          }))}
          empty="No Server started in the last 30 days"
        />
        <Table
          title="Graphics, last 30 days"
          span={6}
          label="Servers by their graphics device with the most memory, as they last started"
          columns={[
            { label: 'Graphics device' },
            { label: 'Graphics memory', numeric: true },
            { label: 'Servers', numeric: true },
          ]}
          rows={graphics.map(([gpu, memory, n]) => ({
            key: `${text(gpu)} ${num(memory)}`,
            cells: [named(gpu, 'None'), text(gpu) ? gigabytes(memory) : '', count(n)],
          }))}
          empty="No Server started in the last 30 days"
        />
      </Bento>
    ),
  };
}
