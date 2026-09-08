import { SettingsButton, TrashGlyph, FolderGlyph } from '@hearthscale/ui';

// The action button of a settings page: glass, `strong` for the one the page is about, `danger`
// for anything that removes. Every destructive action carries a mark.

const stage: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** Plain and strong side by side. */
export function Weights() {
  return (
    <div className="hs-shell" style={stage}>
      <SettingsButton label="Check for updates" onClick={() => {}} />
      <SettingsButton label="Install and restart" strong onClick={() => {}} />
    </div>
  );
}

/** With a mark, and in the destructive colour. */
export function WithMarks() {
  return (
    <div className="hs-shell" style={stage}>
      <SettingsButton label="Open folder" icon={<FolderGlyph size={14} />} onClick={() => {}} />
      <SettingsButton label="Delete this theme" icon={<TrashGlyph size={14} />} danger onClick={() => {}} />
    </div>
  );
}
