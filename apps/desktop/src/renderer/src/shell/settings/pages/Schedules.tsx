import { useEffect, useState } from 'react';
import { SettingsButton, SettingsSection, Toggle, TrashGlyph } from '@hearthscale/ui';
import {
  listSchedules,
  removeSchedule,
  setScheduleEnabled,
  type ScheduleRow,
} from '../../../api.ts';

/** A heartbeat's synthesized `@every <ms>` reads as a plain interval; a
 *  cron expression reads as written, with its time zone. */
function describeSpec(row: ScheduleRow): string {
  if (row.once !== undefined) return `once at ${new Date(row.once).toLocaleString()}`;
  if (row.spec === undefined) return '';
  if (row.spec.startsWith('@every ')) {
    const ms = Number(row.spec.slice(7));
    const mins = Math.round(ms / 60_000);
    if (mins >= 60 && mins % 60 === 0) return `every ${mins / 60}h`;
    if (mins >= 1) return `every ${mins}m`;
    return `every ${Math.round(ms / 1000)}s`;
  }
  return `${row.spec} (${row.timezone})`;
}

/**
 * One trigger: what it runs, who owns it, when it last ran and how
 * often. A created trigger carries its switch and its Remove; a
 * declared one carries neither, because its app's manifest holds it and
 * disabling that app is how it goes. Nothing here authors a schedule.
 */
export function ScheduleRowView({ row, onChanged }: { row: ScheduleRow; onChanged: () => void }) {
  return (
    <div
      className="hs-setrow"
      data-row={`s-${row.id}`}
      style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '11px 18px' }}
    >
      <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
        <span
          style={{
            fontSize: 'var(--fs-row)',
            color: 'var(--text)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {row.heartbeat ? 'Heartbeat' : row.prompt}
        </span>
        <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>{row.app}</span>
        <span style={{ fontSize: 'var(--fs-cap)', color: 'var(--mut)' }}>
          {row.lastFiredAt
            ? `last ran ${new Date(row.lastFiredAt).toLocaleString()}`
            : 'has not run yet'}
        </span>
      </span>
      <span
        style={{
          fontSize: 'var(--fs-sm)',
          color: 'var(--mut)',
          fontFamily: 'var(--font-mono)',
          flex: 'none',
        }}
      >
        {describeSpec(row)}
      </span>
      {!row.declared && (
        <>
          <Toggle
            checked={row.enabled !== false}
            aria-label={`Run ${row.id}`}
            onChange={(on) => void setScheduleEnabled(row.id, on).then(onChanged)}
          />
          <SettingsButton
            danger
            icon={<TrashGlyph size={13} />}
            label="Remove"
            onClick={() => void removeSchedule(row.id).then(onChanged)}
          />
        </>
      )}
    </div>
  );
}

/** Every declared and created trigger: the one place a schedule is seen
 *  and stopped. The core owns the timer and the app owns the authoring. */
export function SchedulesPage() {
  const [rows, setRows] = useState<ScheduleRow[]>([]);
  const refresh = () => void listSchedules().then(setRows);
  useEffect(refresh, []);

  return (
    <>
      <SettingsSection first>Schedules</SettingsSection>
      {rows.length === 0 && <span className="hs-setrow hs-settings-note">No schedules yet.</span>}
      {rows.map((row) => (
        <ScheduleRowView key={row.id} row={row} onChanged={refresh} />
      ))}
    </>
  );
}
