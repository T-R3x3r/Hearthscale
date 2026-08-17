/**
 * The central settings surface: appearance, the plugin catalog with its
 * enable-time consent card, and every tab plugins register. One scrollable
 * view; plugin tabs render as sections under their plugin's name.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  Button,
  Modal,
  MonoLabel,
  PageTitle,
  SegmentedControl,
  SettingRow,
  Toggle,
} from '@hearthscale/ui';
import type { PluginEntry } from '@hearthscale/harness';
import { listPlugins } from './api.ts';
import { getSettingsTabs, setPluginEnabled, subscribeSettingsTabs } from './plugins.tsx';

function gigabytes(bytes: number): string {
  return `${(bytes / 1e9).toFixed(1)} GB`;
}

/** Everything the enable-time consent card must show, from the manifest. */
function disclosureLines(entry: PluginEntry): string[] {
  const m = entry.manifest;
  return [
    ...(m.disclosures?.network ?? []).map((n) => `Talks to the network: ${n}`),
    ...(m.disclosures?.filesOutsideDataRoot ?? []).map((f) => `Touches files: ${f}`),
    ...(m.models ?? []).map((model) => `Downloads a model: ${model.id} (${gigabytes(model.bytes)})`),
    ...(m.providers ?? []).map((p) => `Offers a cloud model provider: ${p.baseUrl}`),
  ];
}

export function SettingsView() {
  const [plugins, setPlugins] = useState<PluginEntry[]>([]);
  const [consentFor, setConsentFor] = useState<PluginEntry | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tabs = useSyncExternalStore(subscribeSettingsTabs, getSettingsTabs);

  const refresh = () => listPlugins().then(setPlugins, (e) => setError(String(e)));
  useEffect(() => void refresh(), []);

  const appearance = window.hearthscale.appearance;
  const themes = window.hearthscale.listThemes();

  /** Appearance changes write the shared preference and reload; the
   *  preload snapshot is read once at boot, so a reload is the apply. */
  const apply = (scheme: 'system' | 'light' | 'dark', theme: string | null) => {
    window.hearthscale.setAppearance({ scheme, theme });
    location.reload();
  };

  const toggle = async (entry: PluginEntry, enabled: boolean) => {
    try {
      if (enabled && disclosureLines(entry).length > 0) {
        setConsentFor(entry);
        return;
      }
      await setPluginEnabled(entry.manifest.id, enabled);
      await refresh();
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div style={{ height: '100%', overflowY: 'auto', background: 'var(--bg)' }}>
      <div style={{ maxWidth: 640, margin: '0 auto', padding: '28px 24px 48px' }}>
        <PageTitle lead="Appearance and plugins for this machine.">Settings</PageTitle>

        <MonoLabel>Appearance</MonoLabel>
        <div style={{ margin: '10px 0 6px' }}>
          <SettingRow title="Scheme" detail="Follow the system, or pin light or dark.">
            <div style={{ width: 280 }}>
              <SegmentedControl
                options={[
                  { label: 'System', value: 'system' },
                  { label: 'Light', value: 'light' },
                  { label: 'Dark', value: 'dark' },
                ]}
                value={appearance.scheme}
                onChange={(value) =>
                  apply(value as 'system' | 'light' | 'dark', appearance.theme?.name ?? null)
                }
              />
            </div>
          </SettingRow>
          <SettingRow title="Theme" detail="A theme restyles every Hearthscale app on this machine.">
            <div style={{ width: 280 }}>
              <SegmentedControl
                options={[
                  { label: 'Default', value: '' },
                  ...themes.map((t) => ({ label: t, value: t })),
                ]}
                value={appearance.theme?.name ?? ''}
                onChange={(value) => apply(appearance.scheme, value === '' ? null : value)}
              />
            </div>
          </SettingRow>
        </div>

        <div style={{ marginTop: 26 }}>
          <MonoLabel>Plugins</MonoLabel>
        </div>
        {error && (
          <p style={{ color: 'var(--danger)', fontSize: 13 }}>{error}</p>
        )}
        {plugins.length === 0 && !error && (
          <p style={{ color: 'var(--fg2)', fontSize: 13.5 }}>
            No plugins installed. A plugin is a folder dropped into the shared plugins directory.
          </p>
        )}
        {plugins.map((entry) => (
          <SettingRow
            key={entry.manifest.id}
            title={`${entry.manifest.name} ${entry.manifest.version}`}
            detail={entry.manifest.description ?? 'No description.'}
          >
            <Toggle
              checked={entry.enabled}
              aria-label={`Enable ${entry.manifest.name}`}
              onChange={(checked) => void toggle(entry, checked)}
            />
          </SettingRow>
        ))}

        {tabs.map((tab) => (
          <div key={`${tab.pluginId}:${tab.title}`} style={{ marginTop: 26 }}>
            <MonoLabel>{tab.title}</MonoLabel>
            <tab.component />
          </div>
        ))}
      </div>

      {consentFor && (
        <Modal title={`Enable ${consentFor.manifest.name}?`} onClose={() => setConsentFor(null)}>
          <div style={{ padding: '16px 20px 20px' }}>
            <p style={{ margin: '0 0 10px', fontSize: 13.5, color: 'var(--fg2)' }}>
              This plugin declares:
            </p>
            <ul style={{ margin: '0 0 18px', paddingLeft: 18, fontSize: 13.5 }}>
              {disclosureLines(consentFor).map((line) => (
                <li key={line} style={{ marginBottom: 4 }}>
                  {line}
                </li>
              ))}
            </ul>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <Button onClick={() => setConsentFor(null)}>Cancel</Button>
              <Button
                variant="gold"
                onClick={() => {
                  const entry = consentFor;
                  setConsentFor(null);
                  void setPluginEnabled(entry.manifest.id, true).then(refresh, (e) =>
                    setError(String(e)),
                  );
                }}
              >
                Enable
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
