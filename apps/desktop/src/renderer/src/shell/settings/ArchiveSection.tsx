/**
 * One app's archived conversations: hidden from the sidebar, kept in the
 * log, restored or deleted from here. Archiving or restoring one moves
 * the helper conversations it started with it.
 */
import { useCallback, useContext, useEffect, useState } from 'react';
import type { Session } from '@hearthscale/contract';
import { Button, ListRow, SettingsCard, SettingsSection, TrashGlyph } from '@hearthscale/ui';
import { client } from '../../platform.ts';
import { PlatformEvents } from '../../events.ts';

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export function ArchiveSection({ app }: { app: string }) {
  const subscribe = useContext(PlatformEvents);
  const [rows, setRows] = useState<Session[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const refresh = useCallback(() => {
    void client.sessions
      .list({ app, archived: true })
      .then(setRows)
      .catch(() => {});
  }, [app]);
  useEffect(refresh, [refresh]);
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === 'session.changed' || event.type === 'session.deleted') refresh();
      }),
    [subscribe, refresh],
  );
  const act = (work: Promise<unknown>) => {
    setNotice(null);
    void work.catch((e: unknown) => setNotice(e instanceof Error ? e.message : String(e)));
  };

  return (
    <>
      <SettingsSection>Archived conversations</SettingsSection>
      <SettingsCard>
        {rows.length === 0 && <span className="hs-settings-note">Nothing archived.</span>}
        {rows.map((s) => (
          <ListRow
            key={s.id}
            id={`archived-${s.id}`}
            title={s.title}
            sub={
              <span className="hs-archive-facts">
                <span>{shortDate(s.updatedAt)}</span>
                <span>
                  {s.entries} {s.entries === 1 ? 'entry' : 'entries'}
                </span>
              </span>
            }
            actions={
              <>
                <Button onClick={() => act(client.sessions.patch(s.id, { archived: false }))}>
                  Restore
                </Button>
                <Button
                  variant="danger"
                  icon={<TrashGlyph size={13} />}
                  onClick={() => act(client.sessions.delete(s.id))}
                >
                  Delete
                </Button>
              </>
            }
          />
        ))}
        {notice && <span className="hs-settings-note hs-inkbad">{notice}</span>}
      </SettingsCard>
    </>
  );
}
