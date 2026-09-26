/**
 * An app's consent facts and the press that agrees to them: the enable
 * card, drawn in the window where the app's chat would be until the
 * person enables it.
 */
import { isPlugin, type AppRecord } from '@hearthscale/contract';
import { FactRow, SettingsButton, SettingsSection, factLines } from '@hearthscale/ui';
import { client } from '../platform.ts';

const STATE: Record<AppRecord['state'], [string, string]> = {
  enabled: ['Enabled', 'var(--ok)'],
  found: ['Not enabled', 'var(--mut)'],
  'needs-review': ['Needs review', 'var(--warn)'],
  disabled: ['Switched off', 'var(--mut)'],
  quarantined: ['Quarantined', 'var(--bad)'],
  error: ['Not usable', 'var(--bad)'],
};

export function EnableCard({ app, onEnabled }: { app: AppRecord; onEnabled: () => void }) {
  const [stateLabel, stateColor] = STATE[app.state];
  const lines = factLines(app.manifest);
  return (
    <div className="hs-scroll hs-settings-scroll">
      <div className="hs-settings-content">
        <span className="hs-settings-title">{app.manifest.name}</span>
        <SettingsSection first>Information</SettingsSection>
        <FactRow label="Description" value={app.manifest.description} />
        <FactRow label="Kind" value={isPlugin(app.manifest) ? 'Plugin' : 'App'} />
        <FactRow label="Version" value={app.manifest.version} />
        <FactRow label="State" value={<span style={{ color: stateColor }}>{stateLabel}</span>} />
        {app.reason && <FactRow label="Reason" value={app.reason} />}
        <FactRow
          label={app.state === 'enabled' ? 'Agreed to' : 'Would allow'}
          value={
            <span style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {lines.length === 0 && <span>Nothing beyond talking with you.</span>}
              {lines.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </span>
          }
        />
        {(app.state === 'found' || app.state === 'needs-review') && (
          <div className="hs-setrow hs-settings-actions">
            <SettingsButton
              strong
              label={`Enable ${app.manifest.name}`}
              onClick={() => void client.apps.enable(app.id).then(onEnabled)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
