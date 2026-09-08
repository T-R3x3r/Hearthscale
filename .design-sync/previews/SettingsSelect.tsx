import { SettingsSelect } from '@hearthscale/ui';

// A picker on the shell's own menu rather than a native `select`, so the list wears the shell's
// frost and the pick carries a check. Click it to open the menu.

const stage: React.CSSProperties = {
  width: 380,
  padding: 18,
  paddingBottom: 150,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** The closed control, showing the current pick's label. */
export function Closed() {
  return (
    <div className="hs-shell" style={stage}>
      <SettingsSelect
        value="system"
        options={[
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
          { value: 'system', label: 'System' },
        ]}
        onPick={() => {}}
      />
    </div>
  );
}

/** Options carrying a second line, and one kept visible and inert with the reason it cannot be
 *  picked. */
export function WithSubsAndDisabled() {
  return (
    <div className="hs-shell" style={stage}>
      <SettingsSelect
        value="qwen3-4b"
        minWidth={240}
        options={[
          { value: 'qwen3-4b', label: 'Qwen3 4B', sub: 'this device · 2.4 GB' },
          { value: 'qwen3-30b', label: 'Qwen3 30B', sub: 'this device · 17 GB' },
          { value: 'cloud', label: 'Cloud model', sub: 'needs a subscription', disabled: true },
        ]}
        onPick={() => {}}
      />
    </div>
  );
}
