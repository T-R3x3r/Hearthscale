import { CopyButton, InfoRow, SettingControls, SettingsCard } from '@hearthscale/ui';

export function InARow() {
  return (
    <div className="hs-shell hs-settings-content" style={{ width: 460, padding: 18 }}>
      <SettingsCard>
        <InfoRow
          title="Address"
          value={
            <SettingControls>
              <span className="hs-mono">http://127.0.0.1:7286</span>
              <CopyButton text="http://127.0.0.1:7286" label="Copy the address" />
            </SettingControls>
          }
        />
      </SettingsCard>
    </div>
  );
}
