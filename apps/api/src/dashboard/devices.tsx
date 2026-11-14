import {
  Bento,
  DashboardActions,
  DashboardSaid,
  Figures,
  type DashboardAction,
} from '@hearthscale/ui/server';
import { eq } from 'drizzle-orm';
import { excludedDevice } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import type { Change } from '../market/admin.js';
import type { Said } from './marketplace.js';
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
  named,
  num,
  text,
  type Page,
} from './parts.js';
import { DEVICE_ID, scope, type Scope } from './scope.js';

/** What the dashboard knows of each device, one row per device. */
const FACTS = `SELECT device,
    argMaxIf(properties.country, timestamp, coalesce(properties.country, '') != '') AS country,
    argMax(properties.os, timestamp) AS os,
    argMaxIf(properties.os_version, timestamp, coalesce(properties.os_version, '') != '') AS os_version,
    argMaxIf(properties.app_version, timestamp, properties.source = 'desktop') AS app,
    argMaxIf(properties.app_version, timestamp, properties.source = 'server') AS server,
    argMaxIf(properties.cpu, timestamp, event = 'server_started') AS cpu,
    argMaxIf(toFloat(properties.memory_gb), timestamp, event = 'server_started') AS memory,
    argMaxIf(${GPU_NAME}, timestamp, event = 'server_started') AS gpu,
    argMaxIf(${GPU_MEMORY}, timestamp, event = 'server_started') AS gpu_memory,
    min(timestamp) AS first_seen,
    max(timestamp) AS last_seen,
    uniqExactIf(toDate(timestamp), ${LAST_30_DAYS}) AS days,
    uniqExactIf(uuid, event = 'message_sent' AND ${LAST_30_DAYS}) AS messages,
    uniqExactIf(uuid, event = 'model_load_finished' AND properties.outcome = 'completed' AND ${LAST_30_DAYS}) AS loads,
    uniqExactIf(uuid, event IN ('app_updated', 'server_updated')) AS updates`;

/** How many devices the list shows, the last seen first. */
const LISTED = 500;

interface Facts {
  id: string;
  country: string;
  system: string;
  processor: string;
  memory: string;
  graphics: string;
  app: string;
  server: string;
  first: string;
  last: string;
  days: string;
  messages: string;
  loads: string;
  updates: string;
}

/** A row of `FACTS` in words. */
function factsOf(row: unknown[]): Facts {
  const [id, country, os, osVersion, app, server, cpu, memory, gpu, gpuMemory, first, last] = row;
  const [days, messages, loads, updates] = row.slice(12);
  return {
    id: text(id),
    country: text(country),
    system: text(osVersion) || (SYSTEMS[text(os)] ?? named(os, 'Unknown')),
    processor: text(cpu),
    memory: num(memory) > 0 ? gigabytes(memory) : '',
    graphics: text(gpu) ? `${text(gpu)}, ${gigabytes(gpuMemory)}` : '',
    app: text(app),
    server: text(server),
    first: minute(first),
    last: minute(last),
    days: count(days),
    messages: count(messages),
    loads: count(loads),
    updates: count(updates),
  };
}

/** A time of an answer to the minute, in UTC: "2026-10-31 14:03 UTC". */
const minute = (value: unknown): string =>
  text(value) ? `${text(value).slice(0, 16).replace('T', ' ')} UTC` : '';

/** A device id as the dashboard shows it: its first eight digits. */
const short = (id: string): string => id.slice(0, 8);

/** Why a device is left out of the figures, or null where it counts. */
function excludedWhy(id: string, { byHand, byAdmin }: Scope): string | null {
  if (byAdmin.has(id)) return 'Signed in to an admin account';
  if (byHand.has(id)) return 'Excluded on this page';
  return null;
}

/** What an admin may do with a device: see it, and leave it out of the
 *  figures or count it again. A device signed in to an admin account
 *  stays left out. */
function actionsOf(id: string, scope: Scope, details: boolean): DashboardAction[] {
  const actions: DashboardAction[] = details
    ? [{ label: 'Details', action: `/devices/${id}`, opens: true }]
    : [];
  if (scope.byAdmin.has(id)) return actions;
  return [
    ...actions,
    scope.byHand.has(id)
      ? { label: 'Include', action: `/devices/${id}/include` }
      : { label: 'Exclude', action: `/devices/${id}/exclude` },
  ];
}

/** Every device that sent usage data, the counted ones and the excluded
 *  ones apart. */
export async function deviceList(said?: Said): Promise<Page> {
  const known = await scope();
  const rows = (
    await hogql(`${FACTS} FROM (${known.all}) GROUP BY device
      ORDER BY last_seen DESC
      LIMIT ${LISTED}`)
  ).map(factsOf);
  const counted = rows.filter((row) => excludedWhy(row.id, known) === null);
  const excluded = rows.filter((row) => excludedWhy(row.id, known) !== null);
  const columns = [
    { label: 'Device' },
    { label: 'Country' },
    { label: 'System' },
    { label: 'Graphics' },
    { label: 'Hearthscale' },
    { label: 'Server' },
    { label: 'First seen' },
    { label: 'Last seen' },
    { label: 'Days active in 30 days', numeric: true },
    { label: 'Messages in 30 days', numeric: true },
    { label: 'Models loaded in 30 days', numeric: true },
  ];
  const cells = (row: Facts) => [
    short(row.id),
    named(row.country, 'Unknown'),
    row.system,
    row.graphics,
    row.app,
    row.server,
    row.first,
    row.last,
    row.days,
    row.messages,
    row.loads,
  ];

  return {
    title: 'Devices',
    body: (
      <>
        {said && <DashboardSaid ok={said.ok}>{said.words}</DashboardSaid>}
        <Bento>
          <Figures
            figures={[
              { label: 'Devices', value: count(counted.length) },
              {
                label: 'Excluded',
                value: count(excluded.length),
                tip: 'An excluded device is left out of every figure of the dashboard. A device signed in to an admin account is excluded on its own.',
              },
            ]}
          />
          <Table
            title="Devices"
            label={`The ${LISTED} devices seen last that the figures count`}
            columns={[...columns, { label: 'Actions' }]}
            rows={counted.map((row) => ({
              key: row.id,
              cells: [...cells(row), <DashboardActions actions={actionsOf(row.id, known, true)} />],
            }))}
            empty="No device sent usage data with a device id"
          />
          <Table
            title="Excluded devices"
            label="The devices the figures leave out"
            columns={[...columns, { label: 'Excluded because' }, { label: 'Actions' }]}
            rows={excluded.map((row) => ({
              key: row.id,
              cells: [
                ...cells(row),
                excludedWhy(row.id, known),
                <DashboardActions actions={actionsOf(row.id, known, true)} />,
              ],
            }))}
            empty="No device is excluded"
          />
        </Bento>
      </>
    ),
  };
}

const CHANGES: Record<string, string> = {
  installation_created: 'Hearthscale installed',
  server_installed: 'Server installed',
  app_updated: 'Hearthscale updated',
  server_updated: 'Server updated',
};

/** One device: its hardware, its installations and Servers, when it
 *  installed and updated, how long it ran each day and what it did with
 *  models and apps. Null for a device that sent nothing. */
export async function deviceDetails(id: string): Promise<Page | null> {
  if (!DEVICE_ID.test(id)) return null;
  const known = await scope();
  const of = `FROM (${known.all}) WHERE device = '${id}'`;
  const [[row], ids, changes, hours, models, apps] = await Promise.all([
    hogql(`${FACTS} ${of} GROUP BY device`),
    hogql(`SELECT properties.source AS source, distinct_id,
        min(timestamp) AS first_seen, max(timestamp), argMax(properties.app_version, timestamp)
      ${of}
      GROUP BY source, distinct_id
      ORDER BY first_seen DESC
      LIMIT 100`),
    hogql(`SELECT timestamp, event, properties.from, properties.to, properties.app_version
      ${of} AND event IN ('installation_created', 'server_installed', 'app_updated', 'server_updated')
      ORDER BY timestamp DESC
      LIMIT 100`),
    hogql(`SELECT toDate(timestamp) AS day, round(sum(toFloat(properties.running_seconds)) / 3600, 1)
      ${of} AND event = 'app_usage' AND ${DAYS}
      GROUP BY day`),
    hogql(`SELECT properties.model AS model,
        uniqExactIf(uuid, event = 'model_download_finished' AND properties.outcome = 'completed'),
        uniqExactIf(uuid, event = 'model_load_finished' AND properties.outcome = 'completed'),
        uniqExactIf(uuid, properties.outcome = 'failed') AS failed
      ${of} AND event IN ('model_download_finished', 'model_load_finished') AND ${LAST_30_DAYS}
      GROUP BY model
      ORDER BY count() DESC, model
      LIMIT 50`),
    hogql(`SELECT properties.app_id AS app, count(DISTINCT uuid) AS opens
      ${of} AND event = 'app_opened' AND ${LAST_30_DAYS}
      GROUP BY app
      ORDER BY opens DESC, app
      LIMIT 50`),
  ]);
  if (!row) return null;
  const facts = factsOf(row);
  const why = excludedWhy(id, known);
  const actions = actionsOf(id, known, false);

  return {
    title: `Device ${short(id)}`,
    body: (
      <>
        {actions.length > 0 && <DashboardActions actions={actions} />}
        <Bento>
          <Figures
            figures={[
              { label: 'First seen', value: facts.first },
              { label: 'Last seen', value: facts.last },
              { label: 'Days active in 30 days', value: facts.days },
              { label: 'Messages in 30 days', value: facts.messages },
              { label: 'Models loaded in 30 days', value: facts.loads },
              { label: 'Updates', value: facts.updates },
            ]}
          />
          <Table
            title="Device"
            span={5}
            label="What the device's usage data tells of it"
            columns={[{ label: 'Fact' }, { label: 'Value' }]}
            rows={(
              [
                ['Device id', id],
                ['Country', named(facts.country, 'Unknown')],
                ['System', facts.system],
                ['Processor', facts.processor],
                ['Memory', facts.memory],
                ['Graphics', facts.graphics],
                ['Hearthscale', facts.app],
                ['Server', facts.server],
                ['Counted', why ?? 'Yes'],
              ] as const
            ).map(([fact, value]) => ({ key: fact, cells: [fact, value] }))}
            empty=""
          />
          <Daily
            title="Hours running per day"
            label="Hours Hearthscale ran per day, last 30 days"
            rows={hours}
            span={7}
          />
          <Table
            title="Installs and updates"
            span={6}
            label="When Hearthscale and the Server were installed and updated, the newest first"
            columns={[{ label: 'When' }, { label: 'What' }, { label: 'Version' }]}
            rows={changes.map(([time, event, from, to, version]) => ({
              key: `${text(time)} ${text(event)}`,
              cells: [
                minute(time),
                CHANGES[text(event)] ?? text(event),
                text(to) ? `${text(from)} to ${text(to)}` : text(version),
              ],
            }))}
            empty="The device sent no install or update"
          />
          <Table
            title="Installations and Servers"
            span={6}
            label="Each installation of Hearthscale and each Server on the device, the newest first"
            columns={[
              { label: 'Kind' },
              { label: 'Id' },
              { label: 'First seen' },
              { label: 'Last seen' },
              { label: 'Version' },
            ]}
            rows={ids.map(([source, distinct, first, last, version]) => ({
              key: text(distinct),
              cells: [
                text(source) === 'server' ? 'Server' : 'Hearthscale',
                short(text(distinct)),
                minute(first),
                minute(last),
                text(version),
              ],
            }))}
            empty=""
          />
          <Table
            title="Models, last 30 days"
            span={6}
            label="Model downloads and loads on the device by model"
            columns={[
              { label: 'Model' },
              { label: 'Downloaded', numeric: true },
              { label: 'Loaded', numeric: true },
              { label: 'Failed', numeric: true },
            ]}
            rows={models.map(([model, downloaded, loaded, failed]) => ({
              key: text(model),
              cells: [text(model), count(downloaded), count(loaded), count(failed)],
            }))}
            empty="No model download or load ended in the last 30 days"
          />
          <Table
            title="Apps opened, last 30 days"
            span={6}
            label="Apps opened on the device by the times they were opened"
            columns={[{ label: 'App' }, { label: 'Opened', numeric: true }]}
            rows={apps.map(([app, opens]) => ({
              key: text(app),
              cells: [text(app), count(opens)],
            }))}
            empty="No app was opened in the last 30 days"
          />
        </Bento>
      </>
    ),
  };
}

/** Leaves a device out of every figure. */
export async function exclude(id: string): Promise<Change> {
  if (!DEVICE_ID.test(id)) return { ok: false, words: 'That is not a device id.' };
  await getDb()!.insert(excludedDevice).values({ deviceId: id }).onConflictDoNothing();
  return { ok: true, words: `Device ${short(id)} is excluded from the figures.` };
}

/** Counts a device that was excluded by hand again. */
export async function include(id: string): Promise<Change> {
  if (!DEVICE_ID.test(id)) return { ok: false, words: 'That is not a device id.' };
  await getDb()!.delete(excludedDevice).where(eq(excludedDevice.deviceId, id));
  return { ok: true, words: `Device ${short(id)} counts in the figures again.` };
}
