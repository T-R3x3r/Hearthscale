import { Figures } from '@hearthscale/ui/server';
import { ONBOARDING_STEPS } from '@hearthscale/contract';
import { hogql } from './read.js';
import {
  Daily,
  FIRST_SEEN,
  INSTALLATIONS,
  LAST_30_DAYS,
  Section,
  Table,
  count,
  decimal,
  named,
  num,
  SYSTEMS,
  text,
  type Page,
} from './parts.js';

const PLACES: Record<string, string> = {
  this_computer: 'This computer',
  another_computer: 'Another computer',
  provider: 'A provider',
};

/** The desktop installations: how many, where, how far through the
 *  first start, how long in use, and what they open, send and install. */
export async function installations(): Promise<Page> {
  const [
    [totals = []],
    perDay,
    [linked = []],
    systems,
    countries,
    [usage = []],
    steps,
    opened,
    messages,
    packages,
  ] = await Promise.all([
    hogql(INSTALLATIONS),
    hogql(`SELECT toDate(first_seen) AS day, count()
      FROM (${FIRST_SEEN})
      WHERE first_seen >= subtractDays(today(), 29)
      GROUP BY day`),
    hogql(`SELECT
        uniqExactIf(distinct_id, coalesce(properties.account_id, '') != ''),
        uniqExactIf(distinct_id, event = 'onboarding_finished')
      FROM events
      WHERE properties.source = 'desktop' AND ${LAST_30_DAYS}`),
    hogql(`SELECT os, arch, count() AS installations
      FROM (
        SELECT distinct_id,
          argMax(properties.os, timestamp) AS os,
          argMax(properties.arch, timestamp) AS arch
        FROM events
        WHERE properties.source = 'desktop' AND ${LAST_30_DAYS}
        GROUP BY distinct_id
      )
      GROUP BY os, arch
      ORDER BY installations DESC, os, arch
      LIMIT 20`),
    hogql(`SELECT country, count() AS installations
      FROM (
        SELECT distinct_id, argMax(properties.country, timestamp) AS country
        FROM events
        WHERE properties.source = 'desktop' AND ${LAST_30_DAYS}
        GROUP BY distinct_id
      )
      GROUP BY country
      ORDER BY installations DESC, country
      LIMIT 20`),
    hogql(`SELECT sum(foreground), sum(running), count(DISTINCT installation)
      FROM (
        SELECT uuid,
          any(distinct_id) AS installation,
          any(toFloat(properties.foreground_seconds)) AS foreground,
          any(toFloat(properties.running_seconds)) AS running
        FROM events
        WHERE event = 'app_usage' AND ${LAST_30_DAYS}
        GROUP BY uuid
      )`),
    hogql(`SELECT properties.step AS step,
        uniqExactIf(distinct_id, properties.outcome = 'completed'),
        uniqExactIf(distinct_id, properties.outcome = 'skipped')
      FROM events
      WHERE event = 'onboarding_step' AND ${LAST_30_DAYS}
      GROUP BY step`),
    hogql(`SELECT properties.app_id AS app, count(DISTINCT uuid) AS opens, count(DISTINCT distinct_id)
      FROM events
      WHERE event = 'app_opened' AND ${LAST_30_DAYS}
      GROUP BY app
      ORDER BY opens DESC, app
      LIMIT 20`),
    hogql(`SELECT properties.model_location AS place, count(DISTINCT uuid) AS messages, count(DISTINCT distinct_id)
      FROM events
      WHERE event = 'message_sent' AND ${LAST_30_DAYS}
      GROUP BY place
      ORDER BY messages DESC, place`),
    hogql(`SELECT properties.package_id AS package,
        uniqExactIf(uuid, event = 'package_installed') AS installed,
        uniqExactIf(uuid, event = 'package_removed'),
        uniqExactIf(uuid, event = 'package_enabled'),
        uniqExactIf(uuid, event = 'package_disabled')
      FROM events
      WHERE event IN ('package_installed', 'package_removed', 'package_enabled', 'package_disabled')
        AND ${LAST_30_DAYS}
      GROUP BY package
      ORDER BY installed DESC, package
      LIMIT 20`),
  ]);

  const byStep = new Map(steps.map(([step, done, skipped]) => [text(step), [done, skipped]]));
  const hours = (seconds: unknown) => decimal(num(seconds) / 3600);

  return {
    title: 'Installations',
    body: (
      <>
        <Section title="Installations" first>
          <Figures
            figures={[
              { label: 'Installations', value: count(totals[0]) },
              { label: 'New in 30 days', value: count(totals[1]) },
              { label: 'Linked to an account in 30 days', value: count(linked[0]) },
              { label: 'Finished the first start in 30 days', value: count(linked[1]) },
            ]}
          />
        </Section>
        <Section title="New installations per day">
          <Daily label="New installations per day, last 30 days" rows={perDay} />
        </Section>
        <Section title="Time in use, last 30 days">
          <Figures
            figures={[
              { label: 'Hours in use', value: hours(usage[0]) },
              { label: 'Hours running', value: hours(usage[1]) },
              { label: 'Installations that reported', value: count(usage[2]) },
            ]}
          />
        </Section>
        <Section title="Systems, last 30 days">
          <Table
            label="Installations by system and processor architecture"
            columns={[
              { label: 'System' },
              { label: 'Architecture' },
              { label: 'Installations', numeric: true },
            ]}
            rows={systems.map(([os, arch, n]) => ({
              key: `${text(os)} ${text(arch)}`,
              cells: [SYSTEMS[text(os)] ?? named(os, 'Unknown'), named(arch, 'Unknown'), count(n)],
            }))}
            empty="No installation sent an event in the last 30 days"
          />
        </Section>
        <Section title="Countries, last 30 days">
          <Table
            label="Installations by country"
            columns={[{ label: 'Country' }, { label: 'Installations', numeric: true }]}
            rows={countries.map(([country, n]) => ({
              key: text(country),
              cells: [named(country, 'Unknown'), count(n)],
            }))}
            empty="No installation sent an event in the last 30 days"
          />
        </Section>
        <Section title="First start, last 30 days">
          <Table
            label="Installations that completed or skipped each card of the first start"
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
        </Section>
        <Section title="Apps opened, last 30 days">
          <Table
            label="Apps by the times they were opened"
            columns={[
              { label: 'App' },
              { label: 'Opened', numeric: true },
              { label: 'Installations', numeric: true },
            ]}
            rows={opened.map(([app, opens, n]) => ({
              key: text(app),
              cells: [text(app), count(opens), count(n)],
            }))}
            empty="No app was opened in the last 30 days"
          />
        </Section>
        <Section title="Messages, last 30 days">
          <Table
            label="Messages by where the model ran"
            columns={[
              { label: 'Model on' },
              { label: 'Messages', numeric: true },
              { label: 'Installations', numeric: true },
            ]}
            rows={messages.map(([place, sent, n]) => ({
              key: text(place),
              cells: [PLACES[text(place)] ?? named(place, 'Unknown'), count(sent), count(n)],
            }))}
            empty="No message was sent in the last 30 days"
          />
        </Section>
        <Section title="Packages, last 30 days">
          <Table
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
        </Section>
      </>
    ),
  };
}
