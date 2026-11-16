import { CopyValue, InfoRow, SettingsCard } from '@hearthscale/ui';

export function AddressAndToken() {
  return (
    <div className="hs-shell hs-settings-content" style={{ width: 460, padding: 18 }}>
      <SettingsCard>
        <InfoRow
          title="Address"
          value={<CopyValue value="http://127.0.0.1:7286" label="Copy the address" />}
        />
        <InfoRow
          title="Token"
          value={
            <CopyValue value="04edf9bba2490406f1070f9e" shown="••••••••0f9e" label="Copy the token" />
          }
        />
      </SettingsCard>
    </div>
  );
}
