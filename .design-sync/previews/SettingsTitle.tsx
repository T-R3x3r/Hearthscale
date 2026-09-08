import { SettingsSection, SettingsTitle, ToggleRow } from '@hearthscale/ui';

// A settings page's title: one line at `--fs-title`, the heaviest weight the shell uses.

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

/** On its own. */
export function Default() {
  return (
    <div className="hs-shell" style={stage}>
      <SettingsTitle title="General" />
    </div>
  );
}

/** At the head of a page, over the first section it introduces. */
export function OverAPage() {
  return (
    <div className="hs-shell" style={stage}>
      <SettingsTitle title="Appearance" />
      <SettingsSection first>Colour scheme</SettingsSection>
      <ToggleRow title="Follow the system" on onFlip={() => {}} />
    </div>
  );
}
