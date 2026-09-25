/**
 * An app's consent facts and the press that agrees to them: the enable
 * card, drawn in the window where the app's chat would be until the
 * person enables it.
 */
import { isPlugin, type AppRecord, type Manifest } from '@hearthscale/contract';
import { SettingsButton, SettingsSection } from '@hearthscale/ui';
import { client } from '../platform.ts';
import { FactRow } from './settings/Facts.tsx';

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

const USES_WORDS: Record<string, string> = {
  sessions: 'Reads and continues its own conversations',
  'sessions.spawn': 'Starts helper conversations in other apps',
  'sessions.create': 'May start conversations in your other apps',
  secrets: 'Keeps its own secrets in the system keychain',
  notifications: 'Sends notifications',
  readers: 'Reads file formats for other apps',
  roots: 'Asks for folders to work in',
  exec: 'Runs programs in its sandbox',
  catalogue: 'Finds and uses other apps',
  oauth: 'Signs in to its own online service',
  surface: 'Drives a browser tab in this window',
};

const ROOT_WORDS: Record<string, string> = {
  home: 'Reads your home folder',
  workspace: 'Reads and writes its own workspace folder',
  memory: 'Keeps notes between conversations',
};

const CORE_TOOL_WORDS: Record<string, string> = {
  read: 'Reads files',
  write: 'Writes files',
  edit: 'Edits files',
  find: 'Finds files by name',
  grep: 'Searches inside files',
  bash: 'Runs commands in its sandbox',
  generate: 'Generates pictures and media',
  delegate: 'Starts helper conversations',
  tool_search: 'Finds tools of other apps and connectors',
  tool_describe: 'Loads tools of other apps and connectors',
  tool_call: 'Calls tools of other apps and connectors',
};

/** The consent facts in words: what the manifest declares, as the person
 *  reads it. */
export function factLines(m: Manifest): string[] {
  const lines: string[] = [];
  if (m.environment) {
    lines.push(`Runs code in a ${m.environment.kind} environment`);
    for (const host of m.environment.network ?? []) lines.push(`Talks to the network: ${host}`);
    if (m.environment.lifetime === 'service') lines.push('Keeps running in the background');
  }
  const agents = [m.agent, ...Object.values(m.agents ?? {})].filter((a) => a !== undefined);
  for (const agent of agents) {
    const noun = `${agent.model.kind === 'chat' ? 'a' : 'an'} ${agent.model.kind} model`;
    lines.push(
      `${agent.name} runs on ${noun}${agent.model.tools ? ' that takes tools' : ''}${agent.model.vision ? ', and sends it the images you attach' : ''}`,
    );
    for (const root of agent.roots ?? []) lines.push(ROOT_WORDS[root] ?? root);
    for (const tool of agent.tools ?? [])
      if (CORE_TOOL_WORDS[tool]) lines.push(CORE_TOOL_WORDS[tool]!);
  }
  for (const [kind, need] of Object.entries(m.models ?? {})) {
    lines.push(`${need.required ? 'Needs' : 'Uses'} ${kind === 'chat' ? 'a' : 'an'} ${kind} model`);
  }
  for (const u of m.uses ?? []) if (USES_WORDS[u]) lines.push(USES_WORDS[u]!);
  for (const t of m.tools ?? []) {
    if (t.mutating || t.outbound) {
      lines.push(
        `Its tool "${t.title}" ${[t.mutating && 'changes things', t.outbound && 'sends data out'].filter(Boolean).join(' and ')}`,
      );
    }
  }
  for (const name of m.capabilities?.tools ?? [])
    lines.push(`Offers its tool "${name}" to other apps`);
  for (const view of m.capabilities?.views ?? [])
    lines.push(`Shows its "${view.title}" view inside other apps`);
  if (m.capabilities?.skills?.length) lines.push('Offers skills to other apps');
  for (const id of m.recommends ?? []) lines.push(`Works with ${id}, offered when you install`);
  for (const f of m.contributes?.formats ?? [])
    lines.push(`Reads ${f.extensions.join(', ')} files`);
  return [...new Set(lines)];
}
