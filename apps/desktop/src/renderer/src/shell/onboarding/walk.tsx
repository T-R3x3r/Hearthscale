/**
 * The walkthrough on screen: the client's own first run, then the
 * introduction of an enabled app the person opened or of a headless app; and
 * the tour of the window, which the first run's end starts and Settings starts
 * again.
 */
import { useEffect, useRef, useState } from 'react';
import { manifestKind, type AppRecord } from '@hearthscale/contract';
import { Tour, type TourStop } from '@hearthscale/ui';
import { useShell } from '../context.ts';
import { shownTiles, type WorkspaceState } from '../workspace/model.ts';
import { AppOnboarding, ClientOnboarding } from './Onboarding.tsx';

/** The stops of the tour, in the order a first conversation meets them. */
const TOUR: TourStop[] = [
  {
    target: '.hs-rail',
    title: 'Your apps',
    text: 'Each app you add stands on this rail. Click one to open it; open several to see them side by side.',
  },
  {
    target: '.hs-compose-box',
    title: 'Ask',
    text: 'Write a request and press Enter. @ adds a file or a folder, / runs a command or a skill, and + attaches files. The microphone writes what you say.',
  },
  {
    target: '.hs-compose-box .hs-model-picker',
    title: 'The model',
    text: 'The model this conversation runs on: one on this computer or at a service you added.',
  },
  {
    target: '.hs-compose-box .hs-level',
    title: 'What the agent may do',
    text: 'Supervised asks you before each action outside what you gave the conversation. Auto lets a review decide it, and Full access allows it.',
  },
  {
    target: '.hs-ladder',
    title: 'Settings, help and updates',
    text: 'Settings, the documentation, your account and new versions of Hearthscale are here.',
  },
];

export function useWalk(apps: AppRecord[], workspace: WorkspaceState) {
  /** The walkthrough on screen, and nothing else while one is: the
   *  client's own first run until this install has finished it, then an
   *  app's introduction. */
  const [walk, setWalk] = useState<{ app: string | null } | null>(() =>
    window.hearthscale.onboardingSeen().client === true ? null : { app: null },
  );
  /** An app whose introduction was closed before its end: it is offered
   *  again when the person opens the app after the next start, not again
   *  in this one. */
  const introDismissed = useRef(new Set<string>());
  /** The apps with a surface in front of a tile on screen, as one key. */
  const opened = shownTiles(workspace)
    .flatMap((tile) => {
      const tab = workspace.tabs[tile.active];
      return tab?.kind === 'app' || tab?.kind === 'surface' ? [tab.app] : [];
    })
    .sort()
    .join(' ');
  // An enabled app's introduction shows when the person opens the app, or
  // as soon as it is enabled when it is headless and has nothing to open, and
  // a version the manifest raises shows the new one. The client's own first
  // run comes first, finished or closed, and one walkthrough is on screen
  // at a time.
  useEffect(() => {
    if (walk) return;
    const seen = window.hearthscale.onboardingSeen();
    const shown = opened.split(' ');
    const app = apps.find(
      (a) =>
        a.state === 'enabled' &&
        (shown.includes(a.id) || manifestKind(a.manifest) === 'headless') &&
        a.manifest.onboarding !== undefined &&
        !introDismissed.current.has(a.id) &&
        Number(seen[a.id] ?? -1) < a.manifest.onboarding.version,
    );
    if (app) setWalk({ app: app.id });
  }, [apps, walk, opened]);
  const closeWalk = () => {
    if (walk?.app) introDismissed.current.add(walk.app);
    setWalk(null);
  };
  const walkApp = walk?.app ? (apps.find((a) => a.id === walk.app) ?? null) : null;
  const [touring, setTouring] = useState(false);
  return { walk, setWalk, closeWalk, walkApp, touring, setTouring };
}

export type WalkState = ReturnType<typeof useWalk>;

export function Walk() {
  const { walk, walkApp, closeWalk, touring, setTouring } = useShell().walk;
  if (touring) return <Tour stops={TOUR} onClose={() => setTouring(false)} />;
  return (
    walk &&
    (walk.app === null ? (
      <ClientOnboarding
        onClose={closeWalk}
        onFinish={() => {
          closeWalk();
          setTouring(true);
        }}
      />
    ) : walkApp ? (
      <AppOnboarding app={walkApp} onClose={closeWalk} />
    ) : null)
  );
}
