import { ListRow, SettingsCard, SettingsCards, SettingsNote, SettingsSection } from '@hearthscale/ui';

export function OneCardEach() {
  return (
    <div className="hs-shell hs-settings-content" style={{ width: 460, padding: 18 }}>
      <SettingsSection first>Coding tools</SettingsSection>
      <SettingsCards>
        <SettingsCard>
          <ListRow title="Claude Code" />
          <SettingsNote>Claude Code is not installed on this device.</SettingsNote>
        </SettingsCard>
        <SettingsCard>
          <ListRow title="Codex" />
          <SettingsNote>Codex is not installed on this device.</SettingsNote>
        </SettingsCard>
      </SettingsCards>
    </div>
  );
}
