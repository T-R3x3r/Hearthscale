/**
 * An app's consent facts and the press that agrees to them: the enable
 * card, drawn in the window where the app's chat would be until the
 * person enables it.
 */
import { useState } from 'react';
import { isPlugin, type AppRecord } from '@hearthscale/contract';
import {
  FactRow,
  SettingsActions,
  SettingsButton,
  SettingsNote,
  SettingsSection,
  SettingsTitle,
  factLines,
} from '@hearthscale/ui';
import { client } from '../platform.ts';
import { problemWords } from './words.ts';

const STATE: Record<AppRecord['state'], [string, 'ok' | 'mut' | 'warn' | 'bad']> = {
  enabled: ['Enabled', 'ok'],
  found: ['Not enabled', 'mut'],
  'needs-review': ['Needs review', 'warn'],
  disabled: ['Switched off', 'mut'],
  quarantined: ['Quarantined', 'bad'],
  error: ['Not usable', 'bad'],
};

export function EnableCard({
  app,
  apps,
  onEnabled,
}: {
  app: AppRecord;
  /** The installed apps, which name the packages this one recommends. */
  apps: AppRecord[];
  onEnabled: () => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const [stateLabel, stateTone] = STATE[app.state];
  const lines = factLines(app.manifest, (id) => apps.find((a) => a.id === id)?.manifest.name ?? id);
  const enable = () => {
    setProblem(null);
    void client.apps
      .enable(app.id)
      .then(onEnabled)
      .catch((e: unknown) => setProblem(problemWords(e)));
  };
  return (
    <div className="hs-scroll hs-settings-scroll">
      <div className="hs-settings-content">
        <SettingsTitle title={app.manifest.name} />
        <SettingsSection first>Information</SettingsSection>
        <FactRow label="Description" value={app.manifest.description} />
        <FactRow label="Kind" value={isPlugin(app.manifest) ? 'Plugin' : 'App'} />
        <FactRow label="Version" value={app.manifest.version} />
        <FactRow
          label="State"
          value={
            <span className="hs-app-state" data-tone={stateTone}>
              {stateLabel}
            </span>
          }
        />
        {app.reason && <FactRow label="Reason" value={app.reason} />}
        <FactRow
          label={app.state === 'enabled' ? 'Agreed to' : 'Would allow'}
          value={
            <span className="hs-fact-lines">
              {lines.length === 0 && <span>Nothing beyond talking with you.</span>}
              {lines.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </span>
          }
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
