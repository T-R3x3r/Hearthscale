/**
 * One installed app's page: what it is, the review it may be waiting on,
 * and the enabled switch, whose enable card lists every consented fact.
 */
import { useState } from 'react';
import { isPlugin } from '@hearthscale/contract';
import type { AppCatalogEntry } from '@hearthscale/contract';
import { SettingsTitle, SettingsButton, ToggleRow } from '@hearthscale/ui';
import { disableApp, enableApp } from '../../../api.ts';

export function AppPage({
  app,
  onAppsChanged,
}: {
  app: AppCatalogEntry;
  onAppsChanged: () => void;
}) {
  const [consenting, setConsenting] = useState(false);

  const toggle = async (enabled: boolean) => {
    if (enabled) {
      setConsenting(true);
      return;
    }
    await disableApp(app.manifest.id);
    onAppsChanged();
  };

  return (
    <>
      <SettingsTitle
        title={app.manifest.name}
        sub={
          app.manifest.description ??
          (isPlugin(app.manifest) ? 'A plugin other apps can use.' : 'An installed app.')
        }
      />
      {isPlugin(app.manifest) && app.manifest.publishes && (
        <span style={{ fontSize: 12.5, color: 'var(--mut)', margin: '0 0 8px' }}>
          A plugin: no window of its own. It publishes the{' '}
          <span style={{ fontFamily: 'var(--font-mono)' }}>{app.manifest.publishes.connector}</span>{' '}
          connector that your apps bind to.
        </span>
      )}
      {app.state === 'needs-review' && (
        <div
          style={{
            margin: '4px 0 10px',
            padding: '12px 14px',
            borderRadius: 10,
            border: '1px dashed var(--cardb)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <span style={{ fontSize: 13, color: 'var(--text)' }}>
            This app asks for more than you approved:
          </span>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--text)' }}>
            {(app.review ?? []).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <SettingsButton
            strong
            label="Accept and enable"
            onClick={() => void enableApp(app.manifest.id).then(onAppsChanged)}
          />
        </div>
      )}
      {app.error && (
        <span style={{ fontSize: 12.5, color: 'var(--bad)', margin: '2px 0 8px' }}>
          {app.error}
        </span>
      )}
      <ToggleRow
        title="Enabled"
        sub={`Version ${app.manifest.version}`}
        on={app.state === 'enabled'}
        onFlip={() => void toggle(app.state !== 'enabled')}
      />

      {consenting && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setConsenting(false);
          }}
          style={{ position: 'fixed', inset: 0, zIndex: 70, display: 'grid', placeItems: 'center' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 440,
              maxWidth: 'calc(100% - 48px)',
              borderRadius: 12,
              background: 'var(--tipbg)',
              backdropFilter: 'blur(24px) saturate(1.4)',
              WebkitBackdropFilter: 'blur(24px) saturate(1.4)',
              border: '1px solid var(--tipline)',
              boxShadow: 'inset 0 1px 0 var(--glossline),0 18px 48px rgba(0,0,0,.25)',
              padding: '16px 18px 18px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <span style={{ fontSize: 14, fontWeight: 620, color: 'var(--text)' }}>
              Enable {app.manifest.name}?
            </span>
            <span style={{ fontSize: 12.5, color: 'var(--mut)' }}>This app asks for:</span>
            <ul
              style={{
                margin: 0,
                paddingLeft: 18,
                fontSize: 12.5,
                color: 'var(--text)',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              {disclosureLines(app).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <SettingsButton label="Cancel" onClick={() => setConsenting(false)} />
              <span
                onClick={() => {
                  setConsenting(false);
                  void enableApp(app.manifest.id).then(onAppsChanged);
                }}
                style={{
                  padding: '5px 16px',
                  borderRadius: 8,
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: 'var(--accent-ink)',
                  cursor: 'pointer',
                  userSelect: 'none',
                  background: 'var(--accent-grad)',
                  boxShadow: 'var(--accent-shadow)',
                }}
              >
                Enable
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** The enable card's capability lines: every consented fact in words the
 *  card cannot suppress. */
function disclosureLines(entry: AppCatalogEntry): string[] {
  const m = entry.manifest;
  const gb = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;
  const capability: Record<string, string> = {
    exec: 'Runs programs on this computer',
    addons: 'Loads native code',
    worker: 'Runs worker threads',
    secrets: 'Keeps its own secrets in the system keychain',
    sessions: 'Reads and continues its own sessions',
    'sessions.spawn': 'Starts sessions in another app',
    scheduler: 'Runs on a schedule',
    heartbeat: 'Checks in on idle sessions',
    notifications: 'Sends notifications',
    readers: 'Reads file formats for other apps',
  };
  return [
    ...(m.disclosures.network ?? []).map((n) => `Talks to the network: ${n}`),
    ...(m.disclosures.pathsOutsideDataRoot ?? []).map((f) => `Reads files under: ${f}`),
    ...(m.uses ?? []).flatMap((u) => (capability[u] ? [capability[u]] : [])),
    ...(m.tools ?? [])
      .filter((t) => t.mutating || t.outbound)
      .map(
        (t) =>
          `Tool "${t.name}" ${[t.mutating && 'changes things', t.outbound && 'sends data out']
            .filter(Boolean)
            .join(' and ')}`,
      ),
    ...(m.contributes?.schedules ?? []).map((s) => `Runs on a schedule: ${s.spec}`),
    ...(m.models ?? []).map((model) => `Downloads a model: ${model.id} (${gb(model.bytes)})`),
    ...(m.providers ?? []).map((p) => `Offers a cloud model provider: ${p.baseUrl}`),
    ...(entry.ui
      ? ['Runs code in the app window', "Can draw windows that look like Hearthscale's"]
      : []),
  ];
}
