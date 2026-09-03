/**
 * One app's archived sessions: hidden from the sidebar, kept in the log,
 * restored or deleted from here.
 */
import { useEffect, useState } from 'react';
import type { SessionSummary } from '@hearthscale/contract';
import { SettingsButton, SettingsSection, TrashGlyph } from '@hearthscale/ui';
import { deleteSession, listSessions, patchSession } from '../../api.ts';

export function ArchiveSection({ app }: { app: string }) {
  const [rows, setRows] = useState<SessionSummary[]>([]);
  const refresh = () =>
    void listSessions({ app, archived: true })
      .then(setRows)
      .catch(() => {});
  useEffect(refresh, [app]);

  return (
    <>
      <SettingsSection>Archive</SettingsSection>
      <span style={{ fontSize: 12.5, color: 'var(--mut)', marginBottom: 2 }}>
        Archived conversations stay in the log and still answer their schedules. Restoring one puts
        it back in the sidebar.
      </span>
      {rows.length === 0 && (
        <span style={{ fontSize: 13, color: 'var(--dim)', padding: '10px 2px' }}>
          Nothing archived.
        </span>
      )}
      {rows.map((s) => (
        <div
          key={s.id}
          className="hs-setrow"
          data-row={`a-${s.id}`}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 2px',
            borderBottom: '1px solid var(--line)',
          }}
        >
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <span
              style={{
                fontSize: 13,
                color: 'var(--text)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {s.title}
            </span>
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>
              {new Date(s.updatedAt).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
              })}{' '}
              · {s.entries} entries
            </span>
          </span>
          <SettingsButton
            label="Restore"
            onClick={() => void patchSession(s.id, { archived: false }).then(refresh)}
          />
          <SettingsButton
            danger
            icon={<TrashGlyph size={13} />}
            label="Delete"
            onClick={() => void deleteSession(s.id).then(refresh)}
          />
        </div>
      ))}
    </>
  );
}
