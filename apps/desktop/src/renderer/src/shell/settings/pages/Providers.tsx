import type { InferenceCatalog, ProviderStatus } from '@hearthscale/contract';
import { InfoRow, SettingsTitle } from '@hearthscale/ui';

const STATUS_WORDS: Record<ProviderStatus['status'], string> = {
  ready: 'Ready',
  unreachable: 'Not reachable',
  unauthenticated: 'Not signed in',
  'not-installed': 'Not installed',
  error: 'Not usable',
};

/** A provider's own words, marked as text someone else wrote. */
function quoted(message: string): string {
  return `“${message}”`;
}

/** What one row states: its status, and how many models it serves. */
function value(provider: ProviderStatus): string {
  const models = `${provider.modelCount} model${provider.modelCount === 1 ? '' : 's'}`;
  return `${STATUS_WORDS[provider.status]} · ${models}`;
}

export function ProvidersPage({ catalog }: { catalog: InferenceCatalog | null }) {
  // This machine's own engine: the one `hearthd` record whose models run
  // here. Every other row is a provider reached across a boundary.
  const device = catalog?.providers.find((p) => p.kind === 'hearthd' && p.location === 'local');
  const others = (catalog?.providers ?? []).filter((p) => p.id !== device?.id);

  return (
    <>
      <SettingsTitle title="Providers" />
      <InfoRow
        id="device"
        title="This device"
        value={device ? value(device) : 'Not reachable'}
        {...(device?.message && { sub: quoted(device.message) })}
      />
      {others.map((provider) => (
        <InfoRow
          key={provider.id}
          id={provider.id}
          title={provider.label}
          value={value(provider)}
          {...(provider.message && { sub: quoted(provider.message) })}
        />
      ))}
    </>
  );
}
