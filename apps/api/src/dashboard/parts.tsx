import type { ReactNode } from 'react';
import {
  BarSeries,
  DataTable,
  SettingsCard,
  SettingsSection,
  type DataTableProps,
} from '@hearthscale/ui/server';

/** The last 30 days to the second: the window of every total and
 *  breakdown that names no other. */
export const LAST_30_DAYS = 'timestamp > subtractDays(now(), 30)';

/** Today and the 29 whole days before it, in UTC: the days of a daily
 *  series. */
export const DAYS = 'timestamp >= subtractDays(today(), 29)';

/** Each installation with the time of its first event. */
export const FIRST_SEEN = `SELECT distinct_id, min(timestamp) AS first_seen
  FROM events
  WHERE properties.source = 'desktop'
  GROUP BY distinct_id`;

/** The installations, and those first seen in the last 30 days. */
export const INSTALLATIONS = `SELECT count(), countIf(first_seen > subtractDays(now(), 30))
  FROM (${FIRST_SEEN})`;

/** An hour of an installation in which its window was in front: what makes
 *  an installation active. */
export const IN_USE = `event = 'app_usage' AND toFloat(properties.foreground_seconds) > 0`;

/** The graphics device with the most memory in the `gpus` of a
 *  `server_started` event, as a tuple of its memory in GB and its name, and
 *  (0, '') for a Server with none: the last of the devices sorted by
 *  memory. HogQL's arrayReverseSort sorts upward too, so the largest is the
 *  last element of arraySort. */
const LARGEST_GPU = `arrayElement(arraySort(JSONExtract(properties, 'gpus', 'Array(Tuple(memory_gb Float64, name String))')), -1)`;

/** The name of a Server's graphics device with the most memory. */
export const GPU_NAME = `tupleElement(${LARGEST_GPU}, 2)`;

/** The memory of a Server's graphics device with the most memory, in GB. */
export const GPU_MEMORY = `tupleElement(${LARGEST_GPU}, 1)`;

/** A page of the dashboard: its title and what it shows. */
export interface Page {
  title: string;
  body: ReactNode;
}

/** A cell of an answer as a number; an empty cell is 0. */
export const num = (value: unknown): number =>
  value === null || value === undefined || value === '' ? 0 : Number(value);

/** A cell of an answer as text; an empty cell is ''. */
export const text = (value: unknown): string =>
  value === null || value === undefined ? '' : String(value);

/** A cell as text, or `none` for an empty cell. */
export const named = (value: unknown, none: string): string => text(value) || none;

/** A count in digits, with the thousands marked. */
export const count = (value: unknown): string => Math.round(num(value)).toLocaleString('en');

/** A number to one decimal place, with the thousands marked. */
export const decimal = (value: unknown): string =>
  num(value).toLocaleString('en', { maximumFractionDigits: 1 });

/** The systems of the usage events, as their makers write them. */
export const SYSTEMS: Record<string, string> = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
};

/** A part of a whole as a whole percent. */
export const percent = (part: number, whole: number): string =>
  `${whole === 0 ? 0 : Math.round((part / whole) * 100)}%`;

/** A day of an answer (`2026-10-12`) as its date: "12 Oct". */
export const dayWords = (day: string): string =>
  new Date(`${day.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

/** The days of `DAYS`, oldest first, each with its count from rows of
 *  `[day, count]`; a day with no row counts 0. */
function daily(rows: unknown[][]): { label: string; value: number }[] {
  const counts = new Map(rows.map(([day, value]) => [text(day).slice(0, 10), num(value)]));
  const today = new Date().toISOString().slice(0, 10);
  return Array.from({ length: 30 }, (_, index) => {
    const day = new Date(Date.parse(today) - (29 - index) * 86_400_000).toISOString().slice(0, 10);
    return { label: dayWords(day), value: counts.get(day) ?? 0 };
  });
}

/** A heading over its part of a page. */
export function Section({
  title,
  first,
  children,
}: {
  title: string;
  first?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <SettingsSection first={first === true}>{title}</SettingsSection>
      {children}
    </>
  );
}

/** A table of figures in a card. */
export function Table(props: DataTableProps) {
  return (
    <SettingsCard>
      <DataTable {...props} />
    </SettingsCard>
  );
}

/** Counts per day of `DAYS` in a card, from rows of `[day, count]`. */
export function Daily({ label, rows }: { label: string; rows: unknown[][] }) {
  return (
    <SettingsCard>
      <BarSeries label={label} bars={daily(rows)} />
    </SettingsCard>
  );
}
