import type { TierBundle } from '@hearthscale/contract';
import { InfoRow, SettingsTitle } from '@hearthscale/ui';

export function ProvidersPage({ bundle }: { bundle: TierBundle | null }) {
  const cloudProviders = [
    ...new Set(
      (bundle?.models ?? [])
        .filter((m) => m.location === 'cloud')
        .map((m) => m.id.split(':')[1]?.split('/')[0] ?? 'provider'),
    ),
  ];
  const localCount = (bundle?.models ?? []).filter((m) => !m.location).length;

  return (
    <>
      <SettingsTitle
        title="Providers"
        sub="Where models come from — local runtime and installed providers."
      />
      <InfoRow
        id="device"
        title="This device"
        sub="Local runtime — models run on your hardware"
        value={
          bundle ? `${localCount} model${localCount === 1 ? '' : 's'} installed` : 'Not reachable'
        }
      />
      {cloudProviders.map((p) => (
        <InfoRow key={p} title={p} sub="Cloud models in the picker" value="Connected" />
      ))}
    </>
  );
}
