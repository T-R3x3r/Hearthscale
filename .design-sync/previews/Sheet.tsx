import { Sheet, SegmentedControl, SettingRow, Toggle, MonoLabel } from '@hearthscale/ui';

/**
 * Phone-width stage. The `transform` makes this the containing block for the
 * sheet's `position: fixed`, so it slides up inside the card rather than
 * against the viewport; in the app it covers the screen.
 */
const stage: React.CSSProperties = {
  position: 'relative',
  transform: 'translateZ(0)',
  width: 390,
  height: 600,
  overflow: 'hidden',
  background: 'var(--bg)',
  borderRadius: 20,
  border: '1px solid var(--line)',
};

/** The phone presentation of Settings. Drag the handle down to dismiss. */
export function Settings() {
  return (
    <div style={stage}>
      <Sheet title="Settings" height="88%" onClose={() => {}}>
        <div style={{ padding: 20 }}>
          <div style={{ marginBottom: 10 }}>
            <MonoLabel>Appearance</MonoLabel>
          </div>
          <SegmentedControl
            options={[
              { label: 'System', value: 'system' },
              { label: 'Light', value: 'light' },
              { label: 'Dark', value: 'dark' },
            ]}
            value="system"
            onChange={() => {}}
          />
          <div style={{ marginTop: 22 }}>
            <SettingRow
              title="Keep this machine available"
              detail="Stay online and answer chats after sign-out."
              comingSoon
            >
              <Toggle checked={false} disabled aria-label="Keep this machine available" />
            </SettingRow>
            <SettingRow
              title="Launch at login"
              detail="Start Hearthscale when this machine boots."
              comingSoon
            >
              <Toggle checked={false} disabled aria-label="Launch at login" />
            </SettingRow>
          </div>
        </div>
      </Sheet>
    </div>
  );
}
