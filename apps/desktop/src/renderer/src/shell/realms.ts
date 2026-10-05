/**
 * The app pages this window draws in realm guests: what each guest reads
 * from the window.
 */
import { useRef } from 'react';
import type { AppRecord, PermissionLevel } from '@hearthscale/contract';
import type { ComposerState } from './composer.ts';
import type { PlatformState } from './platform.ts';
import { realmRecords, type RealmRecords } from './records.ts';

/** The identity of an app's realm guest: a new daemon or a new version of
 *  the app loads the page afresh. */
export function realmKey(daemonUrl: string, app: string, apps: AppRecord[]): string {
  return `${daemonUrl}:${app}@${apps.find((a) => a.id === app)?.manifest.version ?? ''}`;
}

export function useRealms({
  platform,
  composer,
}: {
  platform: PlatformState;
  composer: ComposerState;
}) {
  const { levels, subscribeTurn } = platform;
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
  return { realmHost };
}

export type RealmsState = ReturnType<typeof useRealms>;
