import type { ProviderSummary } from '@hearthscale/contract';
import { ProviderMark } from '@hearthscale/ui';

// A provider's mark: this computer's Server, a paired one, a runtime by its vendor, a cloud.

const stage: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 18,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
};

const base = { status: 'ready' as const, checkedAt: 0, removable: true, hasKey: false };
const providers: ProviderSummary[] = [
  { ...base, id: 'hearthd', kind: 'hearthd', label: 'This computer', location: 'local' },
  {
    ...base,
    id: 'desk',
    kind: 'hearthd',
    label: 'Desk',
    location: 'lan',
    remote: { endpointId: 'x', name: 'Desk' },
  },
  {
    ...base,
    id: 'lms',
    kind: 'lmstudio',
    label: 'LM Studio',
    location: 'local',
    baseUrl: 'http://localhost:1234',
  },
  {
    ...base,
    id: 'cloud',
    kind: 'openai-compatible',
    label: 'Endpoint',
    location: 'cloud',
    baseUrl: 'https://api.example.com',
  },
];

/** Each kind of provider. */
export function Providers() {
  return (
    <div className="hs-shell" style={stage}>
      {providers.map((p) => (
        <ProviderMark key={p.id} provider={p} size={18} />
      ))}
    </div>
  );
}
