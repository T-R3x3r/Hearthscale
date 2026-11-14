import type { ReactNode } from 'react';
import { getCountryForTimezone } from 'countries-and-timezones';
import {
  BarSeries,
  BentoTile,
  DataTable,
  WorldMap,
  type BentoTileProps,
  type DataTableProps,
} from '@hearthscale/ui/server';

/** The last 30 days to the second: the window of every total and
 *  breakdown that names no other. */
export const LAST_30_DAYS = 'timestamp > subtractDays(now(), 30)';

/** Today and the 29 whole days before it, in UTC: the days of a daily
 *  series. */
export const DAYS = 'timestamp >= subtractDays(today(), 29)';

/** Each device of the events `from` with the time of its first event. */
export const firstSeen = (from: string) => `SELECT device, min(timestamp) AS first_seen
  FROM (${from})
  GROUP BY device`;

/** The devices of the events `from`, and those first seen in the last 30
 *  days. */
export const devices = (
  from: string,
) => `SELECT count(), countIf(first_seen > subtractDays(now(), 30))
  FROM (${firstSeen(from)})`;

/** The rule of an active device, in the words of its figures' tip. */
export const ACTIVE =
  'Active: Hearthscale or the Server ran on the device in the period, in the foreground or in the background, and sent usage data.';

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

/** A memory in whole gigabytes: "12 GB". */
export const gigabytes = (value: unknown): string => `${count(value)} GB`;

/** The systems of the usage events, as their makers write them. */
export const SYSTEMS: Record<string, string> = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
};

/** A part of a whole as a whole percent. */
export const percent = (part: number, whole: number): string =>
  `${whole === 0 ? 0 : Math.round((part / whole) * 100)}%`;

/** A time to the minute, in UTC: "2026-10-31 14:03 UTC". */
export const minute = (at: Date): string =>
  `${at.toISOString().slice(0, 16).replace('T', ' ')} UTC`;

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

/** The English names of the regions of ISO 3166-1. */
const REGIONS = new Intl.DisplayNames(['en'], { type: 'region' });

/** A country's code (`DE`) as its name: "Germany". An empty cell is
 *  "Unknown", and a code the list does not hold shows as it came. */
function countryName(value: unknown): string {
  const code = text(value);
  if (code === '') return 'Unknown';
  try {
    return REGIONS.of(code) ?? code;
  } catch {
    return code;
  }
}

/** Rows of `[time zone, count]` summed by the country of each zone, as
 *  rows of `[code, count]`, the largest first. The country is the one the
 *  time zone database names for the zone; a zone of no country (`UTC`,
 *  `Etc/GMT+2`) or none sums under '', unknown. */
export function byZoneCountry(rows: unknown[][]): [string, number][] {
  const sums = new Map<string, number>();
  for (const [zone, n] of rows) {
    const code = getCountryForTimezone(text(zone))?.id ?? '';
    sums.set(code, (sums.get(code) ?? 0) + num(n));
  }
  return [...sums].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
}

/** A table of figures on a tile of `span` columns. */
export function Table({
  title,
  span,
  ...table
}: DataTableProps & { title: string; span?: BentoTileProps['span'] }) {
  return (
    <BentoTile title={title} span={span}>
      <DataTable {...table} />
    </BentoTile>
  );
}

/** Counts per day of `DAYS` on a tile, from rows of `[day, count]`. */
export function Daily({
  title,
  label,
  rows,
  span,
  tall,
}: {
  title: string;
  label: string;
  rows: unknown[][];
  span?: BentoTileProps['span'];
  tall?: boolean;
}) {
  return (
    <BentoTile title={title} span={span} tall={tall}>
      <BarSeries label={label} bars={daily(rows)} />
    </BentoTile>
  );
}

/** Counts by country on a tile: the world map shaded by them, and beside
 *  it the countries with their counts, from rows of `[code, count]`. */
export function Countries({
  title,
  label,
  column,
  rows,
  empty,
}: {
  title: string;
  label: string;
  /** The head of the column of counts. */
  column: string;
  rows: unknown[][];
  empty: string;
}) {
  return (
    <BentoTile
      title={title}
      aside={
        <DataTable
          label={label}
          columns={[{ label: 'Country' }, { label: column, numeric: true }]}
          rows={rows.map(([code, n]) => ({
            key: text(code),
            cells: [countryName(code), count(n)],
          }))}
          empty={empty}
        />
      }
    >
      <WorldMap
        label={label}
        counts={rows.map(([code, n]) => ({ code: text(code), value: num(n) }))}
      />
    </BentoTile>
  );
}
