import { InfoRow, SettingsButton, SettingsSection, ToggleRow } from '@hearthscale/ui';

// A heading inside a settings page. The first one carries no rule; every later one is separated
// from the section above by a hairline it draws itself.

const stage: React.CSSProperties = {
  width: 460,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
  display: 'flex',
  flexDirection: 'column',
};

/** Two sections in a row: the first flush, the second ruled off. */
export function TwoSections() {
  return (
    <div className="hs-shell" style={stage}>
      <SettingsSection first>Window</SettingsSection>
      <ToggleRow title="Start with the system" on={false} onFlip={() => {}} />
      <SettingsSection>Updates</SettingsSection>
      <InfoRow title="Version" value="0.4.1" />
    </div>
  );
}

/** With an action at the end of the heading's line. */
export function WithAction() {
  return (
    <div className="hs-shell" style={stage}>
      <SettingsSection first action={<SettingsButton label="Open folder" onClick={() => {}} />}>
        Themes
      </SettingsSection>
      <InfoRow title="Installed" value="2" />
    </div>
  );
}
