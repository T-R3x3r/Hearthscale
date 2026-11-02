/**
 * An app's consent facts and the press that agrees to them: the enable
 * card, drawn in the window where the app's chat would be until the
 * person enables it. It asks the person while its tab is in front.
 */
import { useState } from 'react';
import type { AppRecord } from '@hearthscale/contract';
import {
  FactRow,
  SettingsActions,
  SettingsButton,
  SettingsNote,
  SettingsSection,
  SettingsTitle,
  useAsksPerson,
} from '@hearthscale/ui';
import { client } from '../platform.ts';
import { AppConsentRow, AppStateRow } from './appFacts.tsx';
import { kindWords, problemWords } from './words.ts';

export function EnableCard({
  app,
  apps,
  front,
  onEnabled,
}: {
  app: AppRecord;
  /** The installed apps, which name the packages this one recommends. */
  apps: AppRecord[];
  /** Whether its tab is in front of its tile. */
  front: boolean;
  onEnabled: () => void;
}) {
  useAsksPerson(front);
  const [problem, setProblem] = useState<string | null>(null);
  const enable = () => {
    setProblem(null);
    void client.apps
      .enable(app)
      .then(onEnabled)
      .catch((e: unknown) => setProblem(problemWords(e)));
  };
  return (
    <div className="hs-scroll hs-settings-scroll">
      <div className="hs-settings-content">
        <SettingsTitle title={app.manifest.name} />
        <SettingsSection first>Information</SettingsSection>
        <FactRow label="Description" value={app.manifest.description} />
        <FactRow label="Type" value={kindWords(app.manifest)} />
        <FactRow label="Version" value={app.manifest.version} />
        <AppStateRow app={app} />
        {app.reason && <FactRow label="Reason" value={app.reason} />}
        <AppConsentRow
          app={app}
          nameOf={(id) => apps.find((a) => a.id === id)?.manifest.name ?? id}
        />
        {(app.state === 'found' || app.state === 'needs-review') && (
          <SettingsActions>
            <SettingsButton strong label={`Enable ${app.manifest.name}`} onClick={enable} />
          </SettingsActions>
        )}
        {problem && <SettingsNote tone="bad">{problem}</SettingsNote>}
      </div>
    </div>
  );
}
