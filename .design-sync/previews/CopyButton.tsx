import { CopyButton, InfoRow, SettingsCard } from '@hearthscale/ui';

export function InARow() {
  return (
    <div className="hs-shell hs-settings-content" style={{ width: 460, padding: 18 }}>
      <SettingsCard>
        <InfoRow
          title="Endpoint id"
          value={<CopyButton text="f9fecc92760caa0c" label="Copy the endpoint id" />}
        />
      </SettingsCard>
    </div>
  );
}
