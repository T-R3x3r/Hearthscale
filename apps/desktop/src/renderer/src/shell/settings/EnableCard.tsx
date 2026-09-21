/**
 * An app's disclosed facts and the press that agrees to them — the enable
 * card, drawn the same on the app's own settings page and inside the
 * first-run flow.
 */
import type { ReactNode, RefObject } from 'react';
import { isPlugin, modelRequirementWords } from '@hearthscale/contract';
import type { AppCatalogEntry } from '@hearthscale/contract';
import { SettingsButton, SettingsSection } from '@hearthscale/ui';
import { enableApp } from '../../api.ts';
import { FactRow } from './Facts.tsx';

const STATE: Record<AppCatalogEntry['state'], [string, string]> = {
  enabled: ['Enabled', 'var(--ok)'],
  found: ['Not enabled', 'var(--mut)'],
  'needs-review': ['Needs review', 'var(--warn)'],
  quarantined: ['Quarantined', 'var(--bad)'],
};

export function EnableCard({
  app,
  listing,
  anchor,
  onEnabled,
}: {
  app: AppCatalogEntry;
  /** What the Marketplace says of the app, on the surface that draws it. */
  listing?: ReactNode;
  /** The card's heading, for a page that scrolls the reader to it. */
  anchor?: RefObject<HTMLDivElement | null>;
  onEnabled: () => void;
}) {
  const [stateLabel, stateColor] = STATE[app.state];
  return (
    <>
      <div ref={anchor}>
        <SettingsSection>Information</SettingsSection>
      </div>
      {app.manifest.description && <FactRow label="Description" value={app.manifest.description} />}
      <FactRow label="Kind" value={isPlugin(app.manifest) ? 'Plugin' : 'App'} />
      <FactRow label="Version" value={app.manifest.version} />
      {listing}
      <FactRow label="State" value={<span style={{ color: stateColor }}>{stateLabel}</span>} />
      <FactRow
        label="Sandbox"
        value={app.manifest.sandbox === 'own' ? 'Its own' : 'The core sandbox'}
      />
      <FactRow
        label={app.state === 'enabled' ? 'Agreed to' : 'Would allow'}
        value={
          <span style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {disclosureLines(app).map((line) => (
              <span key={line}>{line}</span>
            ))}
          </span>
        }
      />
      {app.state === 'found' && (
        <div className="hs-setrow hs-settings-actions">
          <SettingsButton
            strong
            label={`Enable ${app.manifest.name}`}
            onClick={() => void enableApp(app.manifest.id).then(onEnabled)}
          />
        </div>
      )}
    </>
  );
}

/** The consented facts in words: every disclosure, capability, mutating or
 *  outbound tool and schedule the manifest declares, and what the agent
 *  asks of a model. */
function disclosureLines(entry: AppCatalogEntry): string[] {
  const m = entry.manifest;
  const capability: Record<string, string> = {
    exec: 'Runs programs on this computer',
    addons: 'Loads native code',
    worker: 'Runs worker threads',
    secrets: 'Keeps its own secrets in the system keychain',
    sessions: 'Reads and continues its own sessions',
    'sessions.spawn': 'Starts sessions in another app',
    scheduler: 'Runs on a schedule',
    'scheduler.all': "Sees and changes every app's schedules",
    heartbeat: 'Checks in on idle sessions',
    notifications: 'Sends notifications',
    readers: 'Reads file formats for other apps',
  };
  return [
    ...(m.disclosures.network ?? []).map((n) => `Talks to the network: ${n}`),
    ...(m.disclosures.pathsOutsideDataRoot ?? []).map((f) => `Reads files under: ${f}`),
    ...(m.uses ?? []).flatMap((u) => (capability[u] ? [capability[u]] : [])),
    ...(m.recommends ?? []).map((c) => `Attaches the ${c} connector when it is installed`),
    ...(m.agent
      ? [
          `Runs on ${modelRequirementWords(m.agent.model)}${
            m.agent.model.vision ? ', and sends it the images you attach' : ''
          }`,
        ]
      : []),
    ...Object.entries(m.inference ?? {}).map(
      ([slot, decl]) =>
        `Installs ${decl.models.length === 1 ? '' : 'one of '}${decl.models
          .map(
            (model) =>
              `${model.repo} (${model.file})${
                model.runtime
                  ? ` with runtime build ${model.runtime.build} from ${model.runtime.repo}`
                  : ''
              }`,
          )
          .join(', ')} on the inference Server for ${decl.task}${
          decl.required ? '' : ', optionally'
        } — slot "${slot}"`,
    ),
    ...(m.tools ?? [])
      .filter((t) => t.mutating || t.outbound)
      .map(
        (t) =>
          `Tool "${t.name}" ${[t.mutating && 'changes things', t.outbound && 'sends data out']
            .filter(Boolean)
            .join(' and ')}`,
      ),
    ...(m.contributes?.schedules ?? []).map((s) => `Runs on a schedule: ${s.spec}`),
    ...Object.keys(m.extends ?? {}).map((target) => `Offers something to ${target}`),
    ...(entry.ui
      ? ['Runs code in the app window', "Can draw windows that look like Hearthscale's"]
      : []),
  ];
}
