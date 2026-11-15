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
import { short } from './devices.js';
import { scope } from './scope.js';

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

/** The Servers by the devices they run on: how many run, how many run
 *  with no Hearthscale on the same device, how many answer requests, the
 *  requests they answer, their hardware and version, and how their
 *  runtimes fail. */
export async function servers(): Promise<Page> {
  const { counted } = await scope();
  const server = `FROM (${counted}) WHERE properties.source = 'server'`;
  /** Each device's hardware as its Server's last start in the last 30 days
   *  told it: its system, its memory, and its graphics device with the
   *  most memory. */
  const hardware = `SELECT device,
      argMax(properties.os, timestamp) AS os,
      argMax(toFloat(properties.memory_gb), timestamp) AS memory,
      argMax(${GPU_NAME}, timestamp) AS gpu,
      argMax(${GPU_MEMORY}, timestamp) AS gpu_memory
    FROM (${counted})
    WHERE event = 'server_started' AND ${LAST_30_DAYS}
    GROUP BY device`;
  const [[recent = []], perDay, origins, versions, systems, graphics, failures, newest] =
    await Promise.all([
      hogql(`SELECT
          countIf(servers > 0),
          countIf(servers > 0 AND desktops = 0),
          countIf(answered > 0),
          countIf(remote > 0)
        FROM (
          SELECT device,
            countIf(properties.source = 'server') AS servers,
            countIf(properties.source = 'desktop') AS desktops,
            countIf(event = 'model_usage') AS answered,
            countIf(event = 'model_usage' AND properties.origin = 'another_computer') AS remote
          FROM (${counted})
          WHERE ${LAST_30_DAYS}
          GROUP BY device
        )`),
      hogql(`SELECT toDate(timestamp) AS day, count(DISTINCT device)
        ${server} AND ${DAYS}
        GROUP BY day`),
      hogql(`SELECT origin, sum(requests) AS total, sum(prompt), sum(answer), count(DISTINCT device)
        FROM (
          SELECT uuid,
            any(device) AS device,
            any(properties.origin) AS origin,
            any(toFloat(properties.requests)) AS requests,
            any(toFloat(properties.prompt_tokens)) AS prompt,
            any(toFloat(properties.answer_tokens)) AS answer
          FROM (${counted})
          WHERE event = 'model_usage' AND ${LAST_30_DAYS}
          GROUP BY uuid
        )
        GROUP BY origin
        ORDER BY total DESC, origin`),
      hogql(`SELECT version, count() AS devices
        FROM (
          SELECT device, argMax(properties.app_version, timestamp) AS version
          ${server} AND timestamp > subtractDays(now(), 7)
          GROUP BY device
        )
        GROUP BY version
        ORDER BY devices DESC, version
        LIMIT 20`),
      hogql(`SELECT os, memory, count() AS devices
        FROM (${hardware})
        GROUP BY os, memory
        ORDER BY devices DESC, os, memory
        LIMIT 20`),
      hogql(`SELECT gpu, gpu_memory, count() AS devices
        FROM (${hardware})
        GROUP BY gpu, gpu_memory
        ORDER BY devices DESC, gpu, gpu_memory
        LIMIT 20`),
      hogql(`SELECT properties.build AS build, properties.error_kind AS kind,
          count(DISTINCT uuid) AS failures, count(DISTINCT device)
        FROM (${counted})
        WHERE event = 'runtime_failed' AND ${LAST_30_DAYS}
        GROUP BY build, kind
        ORDER BY failures DESC, build, kind
        LIMIT 20`),
      hogql(`SELECT f.at, f.device, f.build, f.model, f.kind, f.exit_code, f.signal, f.place,
          h.gpu, h.gpu_memory, h.memory
        FROM (
          SELECT timestamp AS at, device,
            properties.build AS build,
            properties.model AS model,
            properties.error_kind AS kind,
            properties.exit_code AS exit_code,
            properties.signal AS signal,
            properties.place AS place
          FROM (${counted})
          WHERE event = 'runtime_failed' AND ${LAST_30_DAYS}
          ORDER BY timestamp DESC
          LIMIT ${NEWEST_FAILURES}
        ) AS f
        LEFT JOIN (${hardware}) AS h ON h.device = f.device
        ORDER BY f.at DESC`),
    ]);

  return {
    title: 'Servers',
    body: (
      <Bento>
        <Figures
          figures={[
            { label: 'Running in 30 days', value: count(recent[0]) },
            { label: 'Without Hearthscale in 30 days', value: count(recent[1]) },
            { label: 'Answered requests in 30 days', value: count(recent[2]) },
            { label: 'Answered another device in 30 days', value: count(recent[3]) },
          ]}
        />
        <Daily
          title="Servers running per day"
          label="Devices whose Server sent an event, per day, last 30 days"
          rows={perDay}
          span={8}
        />
        <Table
          title="Versions, last 7 days"
          span={4}
          label="Devices by the version of the Server they ran last"
          columns={[{ label: 'Version' }, { label: 'Devices', numeric: true }]}
          rows={versions.map(([version, n]) => ({
            key: text(version),
            cells: [named(version, 'Unknown'), count(n)],
          }))}
          empty="No Server sent an event in the last 7 days"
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
            { label: 'Devices', numeric: true },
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
            { label: 'Devices', numeric: true },
          ]}
          rows={failures.map(([build, kind, n, devices]) => ({
            key: `${text(build)} ${text(kind)}`,
            cells: [text(build), text(kind), count(n), count(devices)],
          }))}
          empty="No runtime failed in the last 30 days"
        />
        <Table
          title="Newest runtime failures"
          label="The newest runtime failures, with how the runtime ended and the hardware of the device"
          columns={[
            { label: 'Time' },
            { label: 'Device' },
            { label: 'Build' },
            { label: 'Model' },
            { label: 'Kind' },
            { label: 'Exit' },
            { label: 'Source line' },
            { label: 'Graphics device' },
            { label: 'Memory', numeric: true },
          ]}
          rows={newest.map(
            ([at, device, build, model, kind, code, signal, place, gpu, gpuMemory, memory]) => ({
              key: `${text(at)} ${text(device)}`,
              cells: [
                minute(new Date(text(at))),
                short(text(device)),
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
          label="Devices by system and memory, as their Server last started"
          columns={[
            { label: 'System' },
            { label: 'Memory', numeric: true },
            { label: 'Devices', numeric: true },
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
          label="Devices by their graphics device with the most memory, as their Server last started"
          columns={[
            { label: 'Graphics device' },
            { label: 'Graphics memory', numeric: true },
            { label: 'Devices', numeric: true },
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
