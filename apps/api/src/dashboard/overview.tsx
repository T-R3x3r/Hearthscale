import { Bento, Figures } from '@hearthscale/ui/server';
import { hogql } from './read.js';
import {
  ACTIVE,
  DAYS,
  Daily,
  LAST_30_DAYS,
  Table,
  count,
  dayWords,
  devices,
  firstSeen,
  named,
  num,
  percent,
  text,
  type Page,
} from './parts.js';
import { scope } from './scope.js';

/** The weeks of the retention table: this week and the seven before it. */
const WEEKS = 8;
const FIRST_WEEK = `subtractWeeks(toMonday(now()), ${WEEKS - 1})`;

/** Devices, how many are active, how many come back, and the versions
 *  they run. */
export async function overview(): Promise<Page> {
  const { counted } = await scope();
  const [[known = []], [active = []], perDay, cohorts, returns, versions] = await Promise.all([
    hogql(devices(counted)),
    hogql(`SELECT
        uniqExactIf(device, timestamp > subtractDays(now(), 1)),
        uniqExactIf(device, timestamp > subtractDays(now(), 7)),
        uniqExact(device)
      FROM (${counted})
      WHERE ${LAST_30_DAYS}`),
    hogql(`SELECT toDate(timestamp) AS day, count(DISTINCT device)
      FROM (${counted})
      WHERE ${DAYS}
      GROUP BY day`),
    hogql(`SELECT toMonday(first_seen) AS cohort, count()
      FROM (${firstSeen(counted)})
      WHERE first_seen >= ${FIRST_WEEK}
      GROUP BY cohort`),
    hogql(`SELECT toMonday(firsts.first_seen) AS cohort,
        dateDiff('week', toMonday(firsts.first_seen), active.week) AS weeks_after,
        count()
      FROM (${firstSeen(counted)}) AS firsts
      INNER JOIN (
        SELECT DISTINCT device, toMonday(timestamp) AS week
        FROM (${counted})
        WHERE timestamp >= ${FIRST_WEEK}
      ) AS active ON firsts.device = active.device
      WHERE firsts.first_seen >= ${FIRST_WEEK}
      GROUP BY cohort, weeks_after`),
    hogql(`SELECT version, count() AS devices
      FROM (
        SELECT device, argMax(properties.app_version, timestamp) AS version
        FROM (${counted})
        WHERE properties.source = 'desktop' AND timestamp > subtractDays(now(), 7)
        GROUP BY device
      )
      GROUP BY version
      ORDER BY devices DESC, version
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

  return {
    title: 'Overview',
    body: (
      <Bento>
        <Figures
          figures={[
            { label: 'Devices', value: count(known[0]) },
            { label: 'New in 30 days', value: count(known[1]) },
            { label: 'Active in 24 hours', value: count(active[0]), tip: ACTIVE },
            { label: 'Active in 7 days', value: count(active[1]), tip: ACTIVE },
            { label: 'Active in 30 days', value: count(active[2]), tip: ACTIVE },
          ]}
        />
        <Daily
          title="Active devices per day"
          label="Active devices per day, last 30 days"
          rows={perDay}
          span={8}
        />
        <Table
          title="Versions, last 7 days"
          span={4}
          label="Devices by the version of Hearthscale they ran last"
          columns={[{ label: 'Version' }, { label: 'Devices', numeric: true }]}
          rows={versions.map(([version, n]) => ({
            key: text(version),
            cells: [named(version, 'Unknown'), count(n)],
          }))}
          empty="No device ran Hearthscale in the last 7 days"
        />
        <Table
          title="Retention by week of first start"
          label="Share of each week's new devices active in each later week"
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
          empty="No device started in the last 8 weeks"
        />
      </Bento>
    ),
  };
}

/** The Monday of a time's week, in UTC: `2026-10-12`. */
function mondayOf(time: Date): string {
  const day = new Date(Date.UTC(time.getUTCFullYear(), time.getUTCMonth(), time.getUTCDate()));
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}
