/**
 * An app's state and what it is agreed to, as the card that enables it
 * and its settings page both state them.
 */
import type { AppRecord } from '@hearthscale/contract';
import { FactRow, StatusWord, factLines, type StatusTone } from '@hearthscale/ui';

const STATE: Record<AppRecord['state'], [string, StatusTone]> = {
  enabled: ['Enabled', 'ok'],
  found: ['Not enabled', 'dim'],
  'needs-review': ['Needs review', 'warn'],
  disabled: ['Switched off', 'dim'],
  quarantined: ['Quarantined', 'bad'],
  error: ['Not usable', 'bad'],
};

export function AppStateRow({ app }: { app: AppRecord }) {
  const [words, tone] = STATE[app.state];
  return <FactRow label="State" value={<StatusWord tone={tone}>{words}</StatusWord>} />;
}

/** The app's consent facts in words, then the packages it works with: what
 *  it is agreed to, or would be once enabled. */
export function AppConsentRow({ app, nameOf }: { app: AppRecord; nameOf: (id: string) => string }) {
  const { recommends = [], ...unrecommended } = app.manifest;
  const lines = [
    ...factLines(unrecommended, nameOf),
    ...recommends.map((other) => `Works with ${nameOf(other)}`),
  ];
  return (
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
  );
}
