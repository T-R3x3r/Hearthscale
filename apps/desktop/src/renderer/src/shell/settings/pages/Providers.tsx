import type { ModelCatalog } from '@hearthscale/contract';
import { InfoRow, SettingsTitle } from '@hearthscale/ui';

export function ProvidersPage({ catalog }: { catalog: ModelCatalog | null }) {
  const installed = (catalog?.models ?? []).filter((m) => m.state !== 'absent').length;

  return (
    <>
      <SettingsTitle title="Providers" />
      <InfoRow
        id="device"
        title="This device"
        value={
          catalog ? `${installed} model${installed === 1 ? '' : 's'} installed` : 'Not reachable'
        }
      />
    </>
  );
}
