/**
 * The app pages this window draws in realm guests: what each guest reads
 * from the window, and the own apps whose page stays mounted, unseen,
 * while another app is on screen.
 */
import { useRef, useState } from 'react';
import type { AppRecord, PermissionLevel } from '@hearthscale/contract';
import type { ComposerState } from './composer.ts';
import type { PlatformState } from './platform.ts';
import { realmRecords, type RealmRecords } from './records.ts';
import type { SessionsState } from './sessions.tsx';

/** The identity of an app's realm guest: a new daemon or a new version of
 *  the app loads the page afresh. */
export function realmKey(daemonUrl: string, app: string, apps: AppRecord[]): string {
  return `${daemonUrl}:${app}@${apps.find((a) => a.id === app)?.manifest.version ?? ''}`;
}

export function useRealms({
  platform,
  sessions,
  composer,
}: {
  platform: PlatformState;
  sessions: SessionsState;
  composer: ComposerState;
}) {
  const { apps, levels, subscribeTurn } = platform;
  const { selAppId, showOwn } = sessions;
  const { shownRefused, setAppLevel } = composer;
  // A realm guest keeps its chat's records in this window and shows its
  // app's level, which only the window's menu changes.
  const realmRecordsOf = useRef(new Map<string, RealmRecords>());
  const realmHost = (app: string) => {
    let records = realmRecordsOf.current.get(app);
    if (!records) {
      records = realmRecords(app);
      realmRecordsOf.current.set(app, records);
    }
    return {
      records,
      level: levels && {
        inForce: levels.apps[app] ?? levels.global,
        ...(levels.autoUnavailable && { autoUnavailable: levels.autoUnavailable }),
        ...(shownRefused?.app === app && { refused: shownRefused.words }),
      },
      onLevel: (next: Exclude<PermissionLevel, 'bypass'>) => setAppLevel(app, next),
      subscribe: subscribeTurn,
    };
  };

  /** The own apps whose page has been on screen: each keeps its guest,
   *  unseen, while another app is selected, until it stops being usable. */
  const [keptRealms, setKeptRealms] = useState<string[]>([]);
  if (showOwn && selAppId && !keptRealms.includes(selAppId)) {
    setKeptRealms([...keptRealms, selAppId]);
  }
  const ownApps = new Set(
    apps
      .filter(
        (a) => a.state === 'enabled' && a.available && a.manifest.contributes?.main?.kind === 'own',
      )
      .map((a) => a.id),
  );
  return { realmHost, keptRealms, ownApps };
}

export type RealmsState = ReturnType<typeof useRealms>;
