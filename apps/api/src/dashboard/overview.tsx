import { Figures } from '@hearthscale/ui/server';
import { hogql } from './read.js';
import {
  DAYS,
  Daily,
  FIRST_SEEN,
  INSTALLATIONS,
  IN_USE,
  LAST_30_DAYS,
  Section,
  Table,
  count,
  dayWords,
  named,
  num,
  percent,
  text,
  type Page,
} from './parts.js';

/** The rule of an active installation, in the words of its figures' tip. */
const ACTIVE =
  'Active: the window of the installation was in the foreground at some time in the period. Running in the background only does not count.';

/** The weeks of the retention table: this week and the seven before it. */
const WEEKS = 8;
const FIRST_WEEK = `subtractWeeks(toMonday(now()), ${WEEKS - 1})`;

/** Installations, how many are in use, how many come back, and the
 *  versions they run. */
export async function overview(): Promise<Page> {
  const [[installations = []], [active = []], perDay, cohorts, returns, versions] =
    await Promise.all([
      hogql(INSTALLATIONS),
      hogql(`SELECT
          uniqExactIf(distinct_id, timestamp > subtractDays(now(), 1)),
          uniqExactIf(distinct_id, timestamp > subtractDays(now(), 7)),
          count(DISTINCT distinct_id)
        FROM events
        WHERE ${IN_USE} AND ${LAST_30_DAYS}`),
      hogql(`SELECT toDate(timestamp) AS day, count(DISTINCT distinct_id)
        FROM events
        WHERE ${IN_USE} AND ${DAYS}
        GROUP BY day`),
      hogql(`SELECT toMonday(first_seen) AS cohort, count()
        FROM (${FIRST_SEEN})
        WHERE first_seen >= ${FIRST_WEEK}
        GROUP BY cohort`),
      hogql(`SELECT toMonday(firsts.first_seen) AS cohort,
          dateDiff('week', toMonday(firsts.first_seen), active.week) AS weeks_after,
          count()
        FROM (${FIRST_SEEN}) AS firsts
        INNER JOIN (
          SELECT DISTINCT distinct_id, toMonday(timestamp) AS week
          FROM events
          WHERE ${IN_USE} AND timestamp >= ${FIRST_WEEK}
        ) AS active ON firsts.distinct_id = active.distinct_id
        WHERE firsts.first_seen >= ${FIRST_WEEK}
        GROUP BY cohort, weeks_after`),
      hogql(`SELECT version, count() AS installations
        FROM (
          SELECT distinct_id, argMax(properties.app_version, timestamp) AS version
          FROM events
          WHERE properties.source = 'desktop' AND ${LAST_30_DAYS}
          GROUP BY distinct_id
        )
        GROUP BY version
        ORDER BY installations DESC, version
        LIMIT 20`),
    ]);

  const thisWeek = Date.parse(mondayOf(new Date()));
  const sizes = new Map(cohorts.map(([week, size]) => [text(week).slice(0, 10), num(size)]));
  const back = new Map(
    returns.map(([week, after, n]) => [`${text(week).slice(0, 10)} ${num(after)}`, num(n)]),
  );
  const weeks = Array.from({ length: WEEKS }, (_, index) =>
    new Date(thisWeek - (WEEKS - 1 - index) * 7 * 86_400_000).toISOString().slice(0, 10),
  );
  const seenThirty = num(active[2]);

  return {
    title: 'Overview',
    body: (
      <>
        <Section title="Installations" first>
          <Figures
            figures={[
              { label: 'Installations', value: count(installations[0]) },
              { label: 'Active in 24 hours', value: count(active[0]), tip: ACTIVE },
              { label: 'Active in 7 days', value: count(active[1]), tip: ACTIVE },
              { label: 'Active in 30 days', value: count(seenThirty), tip: ACTIVE },
            ]}
          />
        </Section>
        <Section title="Active installations per day">
          <Daily label="Active installations per day, last 30 days" rows={perDay} />
        </Section>
        <Section title="Retention by week of first start">
          <Table
            label="Share of each week's new installations active in each later week"
            columns={[
              { label: 'Week of' },
              { label: 'New', numeric: true },
              ...weeks.map((_, after) => ({ label: `Week ${after}`, numeric: true })),
            ]}
            rows={weeks
              .filter((week) => (sizes.get(week) ?? 0) > 0)
              .map((week) => {
                const size = sizes.get(week)!;
                const age = weeks.length - 1 - weeks.indexOf(week);
                return {
                  key: week,
                  cells: [
                    dayWords(week),
                    count(size),
                    ...weeks.map((_, after) =>
                      after > age ? '' : percent(back.get(`${week} ${after}`) ?? 0, size),
                    ),
                  ],
                };
              })}
            empty="No installation started in the last 8 weeks"
          />
        </Section>
        <Section title="Versions, last 30 days">
          <Table
            label="Installations by the version they ran last"
            columns={[{ label: 'Version' }, { label: 'Installations', numeric: true }]}
            rows={versions.map(([version, n]) => ({
              key: text(version),
              cells: [named(version, 'Unknown'), count(n)],
            }))}
            empty="No installation sent an event in the last 30 days"
          />
        </Section>
      </>
    ),
  };
}

/** The Monday of a time's week, in UTC: `2026-10-12`. */
function mondayOf(time: Date): string {
  const day = new Date(Date.UTC(time.getUTCFullYear(), time.getUTCMonth(), time.getUTCDate()));
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}
