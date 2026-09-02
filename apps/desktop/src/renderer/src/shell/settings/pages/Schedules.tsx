import { useEffect, useState } from 'react';
import { SettingsTitle } from '@hearthscale/ui';
import { listSchedules, type ScheduleRow } from '../../../api.ts';

/** A heartbeat's synthesized `@every <ms>` reads as a plain interval; a
 *  cron expression reads as written, with its time zone. */
export function describeSpec(row: ScheduleRow): string {
  if (row.spec.startsWith('@every ')) {
    const ms = Number(row.spec.slice(7));
    const mins = Math.round(ms / 60_000);
    if (mins >= 60 && mins % 60 === 0) return `every ${mins / 60}h`;
    if (mins >= 1) return `every ${mins}m`;
    return `every ${Math.round(ms / 1000)}s`;
  }
  return row.timezone ? `${row.spec} (${row.timezone})` : row.spec;
}

/** Every declared and created trigger, read-only — the core owns the
 *  timer and the app owns its triggers. */
export function SchedulesPage() {
  const [rows, setRows] = useState<ScheduleRow[]>([]);
  useEffect(() => {
    void listSchedules().then(setRows);
  }, []);

  return (
    <>
      <SettingsTitle
        title="Schedules"
        sub="What runs on a timer, even with no window open. The result arrives as a notification."
      />
      {rows.length === 0 && (
        <span style={{ fontSize: 13, color: 'var(--mut)', padding: '10px 2px' }}>
          No schedules yet.
        </span>
      )}
      {rows.map((row) => (
        <div
          key={row.id}
          className="hs-setrow"
          data-row={`s-${row.id}`}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '11px 2px',
            borderBottom: '1px solid var(--line)',
          }}
        >
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <span style={{ fontSize: 13, color: 'var(--text)' }}>
              {row.app}
              {row.heartbeat ? ' · heartbeat' : ''}
            </span>
            <span
              style={{
                fontSize: 12,
                color: 'var(--mut)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {row.prompt}
            </span>
            {row.lastFiredAt && (
              <span style={{ fontSize: 11.5, color: 'var(--mut)' }}>
                last ran {new Date(row.lastFiredAt).toLocaleString()}
              </span>
            )}
          </span>
          <span
            style={{
              fontSize: 12,
              color: 'var(--mut)',
              fontFamily: 'var(--font-mono)',
              flex: 'none',
            }}
          >
            {describeSpec(row)}
          </span>
        </div>
      ))}
    </>
  );
}
