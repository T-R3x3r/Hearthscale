import { InfoRow, SettingsButton } from '@hearthscale/ui';

// A settings row that reads rather than sets: a label on the left, a value on the right.

const stage: React.CSSProperties = {
  width: 460,
  padding: '4px 18px',
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** Plain readings. */
export function Values() {
  return (
    <div className="hs-shell" style={stage}>
      <InfoRow title="Version" value="0.4.1" />
      <InfoRow title="Data folder" value={'C:\\Users\\simon\\AppData\\Roaming\\Hearthscale'} />
      <InfoRow title="Engine" value="llama.cpp · CUDA" />
    </div>
  );
}

/** A value that is itself a control, and a label that carries an explanation. */
export function WithControls() {
  return (
    <div className="hs-shell" style={stage}>
      <InfoRow
        title="Update"
        sub="0.4.2 is ready to install."
        value={<SettingsButton label="Restart" strong onClick={() => {}} />}
      />
      <InfoRow
        title="Device key"
        help="The key this machine signs its pairings with. It never leaves the device."
        value="7f3a…c19d"
      />
    </div>
  );
}
