/**
 * One app's archived conversations: hidden from the app's lists, kept in
 * the log, restored, or deleted after a confirm. Archiving or restoring
 * one moves the helper conversations it started with it.
 */
import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@hearthscale/contract';
import {
  Button,
  ListRow,
  SettingsCard,
  SettingsNote,
  SettingsSection,
  ShellConfirm,
  TrashGlyph,
} from '@hearthscale/ui';
import { client } from '../../platform.ts';
import { usePlatformEvent } from '../../events.ts';
import { plural, problemWords, shortDate } from '../words.ts';

export function ArchiveSection({ app }: { app: string }) {
  const [rows, setRows] = useState<Session[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [doomed, setDoomed] = useState<Session | null>(null);
  const refresh = useCallback(() => {
    void client.sessions
      .list({ app, archived: true })
      .then(setRows)
      .catch(() => {});
  }, [app]);
  useEffect(refresh, [refresh]);
  usePlatformEvent(['session.changed', 'session.deleted'], refresh);
  const act = (work: Promise<unknown>) => {
    setNotice(null);
    void work.catch((e: unknown) => setNotice(problemWords(e)));
  };

  return (
    <>
      <SettingsSection>Archived conversations</SettingsSection>
      <SettingsCard>
        {rows.length === 0 && <SettingsNote>Nothing archived.</SettingsNote>}
        {rows.map((s) => (
          <ListRow
            key={s.id}
            id={`archived-${s.id}`}
            title={s.title}
            sub={
              <span className="hs-archive-facts">
                <span>{shortDate(s.updatedAt)}</span>
                <span>{plural(s.entries, 'entry', 'entries')}</span>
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
                  onClick={() => setDoomed(s)}
                >
                  Delete
                </Button>
              </>
            }
          />
        ))}
        {notice && <SettingsNote tone="bad">{notice}</SettingsNote>}
      </SettingsCard>
      {doomed && (
        <ShellConfirm
          title="Delete this conversation?"
          body="It is gone for good, with everything it did."
          action="Delete conversation"
          onConfirm={() => {
            setDoomed(null);
            act(client.sessions.delete(doomed.id));
          }}
          onCancel={() => setDoomed(null)}
        />
      )}
    </>
  );
}
