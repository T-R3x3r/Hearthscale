import { Bento, BentoTile, Figures } from '@hearthscale/ui/server';
import { ONBOARDING_STEPS } from '@hearthscale/contract';
import { hogql } from './read.js';
import {
  Countries,
  Daily,
  LAST_30_DAYS,
  Table,
  count,
  decimal,
  firstSeen,
  named,
  num,
  SYSTEMS,
  text,
  type Page,
} from './parts.js';
import { scope } from './scope.js';

const PLACES: Record<string, string> = {
  this_computer: 'This device',
  another_computer: 'Another device',
  provider: 'A provider',
};

/** How the devices use Hearthscale: where they are, how far through the
 *  first start, how long in use, and what they open, send and install. */
export async function usage(): Promise<Page> {
  const { counted } = await scope();
  const desktop = `FROM (${counted}) WHERE properties.source = 'desktop' AND ${LAST_30_DAYS}`;
  const [
    [totals = []],
    perDay,
    systems,
    countries,
    [time = []],
    steps,
    opened,
    messages,
    packages,
  ] = await Promise.all([
    hogql(`SELECT
        uniqExact(device),
        uniqExactIf(device, coalesce(properties.account_id, '') != ''),
        uniqExactIf(device, event = 'onboarding_finished')
      ${desktop}`),
    hogql(`SELECT toDate(first_seen) AS day, count()
      FROM (${firstSeen(counted)})
      WHERE first_seen >= subtractDays(today(), 29)
      GROUP BY day`),
    hogql(`SELECT os, arch, count() AS devices
      FROM (
        SELECT device,
          argMax(properties.os, timestamp) AS os,
          argMax(properties.arch, timestamp) AS arch
        ${desktop}
        GROUP BY device
      )
      GROUP BY os, arch
      ORDER BY devices DESC, os, arch
      LIMIT 20`),
    hogql(`SELECT country, count() AS devices
      FROM (
        SELECT device, argMax(properties.country, timestamp) AS country
        FROM (${counted})
        WHERE ${LAST_30_DAYS}
        GROUP BY device
      )
      GROUP BY country
      ORDER BY devices DESC, country
      LIMIT 20`),
    hogql(`SELECT sum(foreground), sum(running), count(DISTINCT device)
      FROM (
        SELECT uuid,
          any(device) AS device,
          any(toFloat(properties.foreground_seconds)) AS foreground,
          any(toFloat(properties.running_seconds)) AS running
        FROM (${counted})
        WHERE event = 'app_usage' AND ${LAST_30_DAYS}
        GROUP BY uuid
      )`),
    hogql(`SELECT properties.step AS step,
        uniqExactIf(device, properties.outcome = 'completed'),
        uniqExactIf(device, properties.outcome = 'skipped')
      FROM (${counted})
      WHERE event = 'onboarding_step' AND ${LAST_30_DAYS}
      GROUP BY step`),
    hogql(`SELECT properties.app_id AS app, count(DISTINCT uuid) AS opens, count(DISTINCT device)
      FROM (${counted})
      WHERE event = 'app_opened' AND ${LAST_30_DAYS}
      GROUP BY app
      ORDER BY opens DESC, app
      LIMIT 20`),
    hogql(`SELECT properties.model_location AS place, count(DISTINCT uuid) AS messages, count(DISTINCT device)
      FROM (${counted})
      WHERE event = 'message_sent' AND ${LAST_30_DAYS}
      GROUP BY place
      ORDER BY messages DESC, place`),
    hogql(`SELECT properties.package_id AS package,
        uniqExactIf(uuid, event = 'package_installed') AS installed,
        uniqExactIf(uuid, event = 'package_removed'),
        uniqExactIf(uuid, event = 'package_enabled'),
        uniqExactIf(uuid, event = 'package_disabled')
      FROM (${counted})
      WHERE event IN ('package_installed', 'package_removed', 'package_enabled', 'package_disabled')
        AND ${LAST_30_DAYS}
      GROUP BY package
      ORDER BY installed DESC, package
      LIMIT 20`),
  ]);

  const byStep = new Map(steps.map(([step, done, skipped]) => [text(step), [done, skipped]]));
  const hours = (seconds: unknown) => decimal(num(seconds) / 3600);

  return {
    title: 'Usage',
    body: (
      <Bento>
        <Figures
          figures={[
            {
              label: 'Ran Hearthscale in 30 days',
              value: count(totals[0]),
              tip: 'Devices on which Hearthscale ran in the last 30 days, in the foreground or in the background, and sent usage data.',
            },
            { label: 'Linked to an account in 30 days', value: count(totals[1]) },
            { label: 'Finished the first start in 30 days', value: count(totals[2]) },
          ]}
        />
        <Daily
          title="New devices per day"
          label="New devices per day, last 30 days"
          rows={perDay}
          span={8}
        />
        <BentoTile title="Time in use, last 30 days" span={4}>
          <Figures
            figures={[
              { label: 'Hours in use', value: hours(time[0]) },
              { label: 'Hours running', value: hours(time[1]) },
              { label: 'Devices that reported', value: count(time[2]) },
            ]}
          />
        </BentoTile>
        <Countries
          title="Countries, last 30 days"
          label="Devices by country"
          column="Devices"
          rows={countries}
          empty="No device sent an event in the last 30 days"
        />
        <Table
          title="Systems, last 30 days"
          span={6}
          label="Devices by system and processor architecture"
          columns={[
            { label: 'System' },
            { label: 'Architecture' },
            { label: 'Devices', numeric: true },
          ]}
          rows={systems.map(([os, arch, n]) => ({
            key: `${text(os)} ${text(arch)}`,
            cells: [SYSTEMS[text(os)] ?? named(os, 'Unknown'), named(arch, 'Unknown'), count(n)],
          }))}
          empty="No device ran Hearthscale in the last 30 days"
        />
        <Table
          title="First start, last 30 days"
          span={6}
          label="Devices that completed or skipped each card of the first start"
          columns={[
            { label: 'Card' },
            { label: 'Completed', numeric: true },
            { label: 'Skipped', numeric: true },
          ]}
          rows={ONBOARDING_STEPS.map((step) => ({
            key: step,
            cells: [step, count(byStep.get(step)?.[0]), count(byStep.get(step)?.[1])],
          }))}
          empty=""
        />
        <Table
          title="Apps opened, last 30 days"
          span={6}
          label="Apps by the times they were opened"
          columns={[
            { label: 'App' },
            { label: 'Opened', numeric: true },
            { label: 'Devices', numeric: true },
          ]}
          rows={opened.map(([app, opens, n]) => ({
            key: text(app),
            cells: [text(app), count(opens), count(n)],
          }))}
          empty="No app was opened in the last 30 days"
        />
        <Table
          title="Messages, last 30 days"
          span={6}
          label="Messages by where the model ran"
          columns={[
            { label: 'Model on' },
            { label: 'Messages', numeric: true },
            { label: 'Devices', numeric: true },
          ]}
          rows={messages.map(([place, sent, n]) => ({
            key: text(place),
            cells: [PLACES[text(place)] ?? named(place, 'Unknown'), count(sent), count(n)],
          }))}
          empty="No message was sent in the last 30 days"
        />
        <Table
          title="Packages, last 30 days"
          label="Packages by the times they were installed, removed, enabled and disabled"
          columns={[
            { label: 'Package' },
            { label: 'Installed', numeric: true },
            { label: 'Removed', numeric: true },
            { label: 'Enabled', numeric: true },
            { label: 'Disabled', numeric: true },
          ]}
          rows={packages.map(([id, installed, removed, enabled, disabled]) => ({
            key: text(id),
            cells: [text(id), count(installed), count(removed), count(enabled), count(disabled)],
          }))}
          empty="No package changed in the last 30 days"
        />
      </Bento>
    ),
  };
}
