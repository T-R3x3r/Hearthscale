import { createContext, useContext, type ReactNode } from 'react';
import { Card, MonoLabel } from '@hearthscale/ui';

/**
 * The pieces the four admin sections share. Everything here is composed from
 * `@hearthscale/ui` and the theme tokens — no new colours and no new radii.
 *
 * The accent rule the rest of the product already follows, and which this file
 * has to keep: **a gold fill is always the gradient** (`--grad`, or the 90°
 * `--gold2 → --gold` ramp for a horizontal run). Bare `--gold` is a hairline
 * and an icon stroke, never a block of colour or a label — on its own it reads
 * as flat orange rather than Molten Gold (`docs/BRAND.md`).
 */

export interface StatTileProps {
  label: string;
  value: number | string;
  /** The muted second line: a delta, a breakdown, a unit. */
  note?: ReactNode;
}

/** One number, large, over its mono caption. The overview's building block. */
export function StatTile({ label, value, note }: StatTileProps) {
  return (
    <Card>
      <MonoLabel>{label}</MonoLabel>
      <p className="m-0 mt-2 text-[26px] leading-none font-semibold tracking-[-0.02em]">
        {typeof value === 'number' ? value.toLocaleString() : value}
      </p>
      {note && (
        <p className="m-0 mt-1.5 text-[12.5px]" style={{ color: 'var(--fg3)' }}>
          {note}
        </p>
      )}
    </Card>
  );
}

/** Responsive tile grid: four across on desktop, two on tablet, one on phones. */
export function StatGrid({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-4 gap-3 max-md:grid-cols-1 max-lg:grid-cols-2">{children}</div>
  );
}

export interface BarChartProps {
  data: { day: string; value: number }[];
  label: string;
}

/** The plot height, in px. Also the gradient's span — see below. */
const CHART_HEIGHT = 120;

/**
 * A day-by-day column chart.
 *
 * Deliberately not a library: it is bars in a flex row, which keeps the
 * product's flat/industrial direction and adds nothing to the bundle. A zero
 * day still draws a 2px stub so the axis reads as a continuous run of days
 * rather than a gap.
 *
 * The bars paint `--grad`, sized to the plot and anchored to its floor, so all
 * of them sample **one** Molten Gold ramp spanning the chart rather than each
 * repeating its own. That is exactly how the mark's five bars are drawn — one
 * `userSpaceOnUse` gradient across the group — and it is what makes a tall
 * column reach `--gold2` while a short one stays ember. Painting them flat
 * `--gold` instead reads as a plain orange, which the brand does not use on
 * its own: solid gold is always the gradient (`docs/BRAND.md`), and bare
 * `--gold` is reserved for hairlines and icon strokes.
 */
export function BarChart({ data, label }: BarChartProps) {
  const peak = Math.max(1, ...data.map((point) => point.value));
  const total = data.reduce((sum, point) => sum + point.value, 0);

  return (
    <Card>
      <div className="mb-3.5 flex items-baseline gap-2">
        <MonoLabel>{label}</MonoLabel>
        <span className="ml-auto text-[12.5px]" style={{ color: 'var(--fg3)' }}>
          {total.toLocaleString()} in {data.length} days · peak {peak.toLocaleString()}
        </span>
      </div>
      <div className="flex items-end gap-[3px]" style={{ height: CHART_HEIGHT }}>
        {data.map((point) => (
          <div
            key={point.day}
            title={`${point.day}: ${point.value}`}
            className="min-w-0 flex-1 rounded-t-[2px]"
            style={{
              height: `${Math.max(2, Math.round((point.value / peak) * 100))}%`,
              ...(point.value > 0
                ? {
                    backgroundImage: 'var(--grad)',
                    backgroundSize: `100% ${CHART_HEIGHT}px`,
                    backgroundPosition: 'bottom',
                  }
                : { background: 'var(--line2)' }),
            }}
          />
        ))}
      </div>
      <div className="mt-2 flex justify-between">
        <MonoLabel size={9.5}>{data[0]?.day ?? ''}</MonoLabel>
        <MonoLabel size={9.5}>{data.at(-1)?.day ?? ''}</MonoLabel>
      </div>
    </Card>
  );
}

/**
 * The uppercase mono chip used for a role, a state, a platform.
 *
 * `gold` marks it with the accent hairline only, and keeps ordinary ink for
 * the label — the same treatment `SystemMessage` uses for its gold rule. Flat
 * `--gold` as a text or fill colour is not part of the palette.
 */
export function Tag({
  children,
  tone = 'muted',
}: {
  children: ReactNode;
  tone?: 'muted' | 'gold';
}) {
  return (
    <span
      className="inline-flex items-center rounded-(--r-sm) border px-1.5 py-px font-mono text-[10px] tracking-[0.1em] uppercase"
      style={
        tone === 'gold'
          ? { borderColor: 'var(--gold)', color: 'var(--fg2)' }
          : { borderColor: 'var(--line2)', color: 'var(--fg3)' }
      }
    >
      {children}
    </span>
  );
}

export interface TableColumn {
  key: string;
  label: string;
  /** A grid track: `minmax(0,1.4fr)` for text, a px value for a fixed field. */
  width: string;
  /** Right-align and use tabular figures — counts only. */
  numeric?: boolean;
}

/**
 * The admin tables.
 *
 * A grid, not the library's `ListRow`. `ListRow` is a wrapping flex row built
 * for a handful of records where each one can reflow on its own; across dozens
 * of rows that means a long email in one row shifts every column after it and
 * nothing lines up down the page. Fixed grid tracks give one set of column
 * boundaries for the whole table, and each cell truncates inside its own track
 * instead of pushing its neighbours.
 *
 * Narrow viewports scroll the table sideways rather than reflowing it: a data
 * table that restacks per row loses the alignment this exists to provide. The
 * scroll is on the table, never the page.
 */
export function Table({ columns, children }: { columns: TableColumn[]; children: ReactNode }) {
  const template = columns.map((column) => column.width).join(' ');
  return (
    <Card flush>
      <div className="overflow-x-auto">
        <div style={{ minWidth: 720 }}>
          <div
            className="grid items-center gap-x-4 border-b px-5 py-2.5 max-md:px-4"
            style={{ gridTemplateColumns: template, borderColor: 'var(--line)' }}
          >
            {columns.map((column) => (
              <div key={column.key} className={column.numeric ? 'text-right' : undefined}>
                <MonoLabel size={9.5}>{column.label}</MonoLabel>
              </div>
            ))}
          </div>
          <TableTemplate.Provider value={template}>{children}</TableTemplate.Provider>
        </div>
      </div>
    </Card>
  );
}

/** The head row publishes its track list; every body row reads the same one. */
const TableTemplate = createContext('');

export function TableRow({
  children,
  divided = false,
}: {
  children: ReactNode;
  divided?: boolean;
}) {
  const template = useContext(TableTemplate);
  return (
    <div
      className="grid items-center gap-x-4 px-5 py-3.5 max-md:px-4"
      style={{
        gridTemplateColumns: template,
        ...(divided ? { borderTop: '1px solid var(--line)' } : {}),
      }}
    >
      {children}
    </div>
  );
}

/**
 * One cell. `min-w-0` is what actually makes truncation work — a grid item
 * defaults to `min-width: auto` and refuses to shrink below its content,
 * which is the shifting this whole component exists to prevent.
 */
export function Cell({
  children,
  numeric = false,
  title,
}: {
  children: ReactNode;
  numeric?: boolean;
  title?: string;
}) {
  return (
    <div className={`min-w-0 ${numeric ? 'text-right tabular-nums' : ''}`} title={title}>
      {children}
    </div>
  );
}

/** A single line inside a cell that clips rather than wraps. */
export function CellText({
  children,
  tone = 'primary',
}: {
  children: ReactNode;
  tone?: 'primary' | 'muted' | 'faint' | 'mono';
}) {
  const styles = {
    primary: { className: 'text-[14px] font-medium', color: 'var(--fg)' },
    muted: { className: 'text-[12.5px]', color: 'var(--fg2)' },
    faint: { className: 'text-[12.5px]', color: 'var(--fg3)' },
    mono: { className: 'font-mono text-[11.5px]', color: 'var(--fg2)' },
  }[tone];
  return (
    <p
      className={`m-0 overflow-hidden text-ellipsis whitespace-nowrap ${styles.className}`}
      style={{ color: styles.color }}
    >
      {children}
    </p>
  );
}

/** The one message a section shows instead of its content. */
export function SectionMessage({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 py-2 text-sm" style={{ color: 'var(--fg2)' }}>
      {children}
    </p>
  );
}

/** A failed request, in the same treatment the devices page uses. */
export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p
      className="mb-5 rounded-(--r) border px-4 py-3 text-sm"
      style={{ borderColor: 'var(--line2)', background: 'var(--panel)', color: 'var(--fg2)' }}
    >
      {children}
    </p>
  );
}

/** An absolute timestamp, in the viewer's locale. Never a chat's contents. */
export function formatMoment(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
