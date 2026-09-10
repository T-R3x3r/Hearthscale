import { InfoRow, SettingsButton, SettingsCard, SettingsSection } from '@hearthscale/ui';

export function GroupedPermissions() {
  return (
    <div className="hs-shell hs-settings-content" style={{ width: 460, padding: 18 }}>
      <SettingsSection first>Permissions</SettingsSection>
      <SettingsCard>
        <InfoRow title="Permission level" value="Ask before acting" />
        <div className="hs-settings-group">
          <span className="hs-settings-group-title">Local files</span>
          <span className="hs-settings-note">No folders or files granted.</span>
        </div>
        <div className="hs-settings-group">
          <span className="hs-settings-group-title">Terminals</span>
          <span className="hs-settings-note">
            None yet — a terminal is granted the first time you open one in a folder.
          </span>
        </div>
        <div className="hs-settings-actions">
          <SettingsButton label="Manage permissions" onClick={() => {}} />
        </div>
      </SettingsCard>
      <SettingsSection>Archive</SettingsSection>
      <SettingsCard>
        <span className="hs-settings-note">Nothing archived.</span>
      </SettingsCard>
    </div>
  );
}
