import { Modal, SegmentedControl, SettingRow, Toggle, MonoLabel } from '@hearthscale/ui';

/**
 * A `transform` on the wrapper makes it the containing block for the modal's
 * `position: fixed`, so the dialog is captured inside the card instead of
 * against the whole viewport. In a real app the modal covers the page.
 */
const stage: React.CSSProperties = {
  position: 'relative',
  transform: 'translateZ(0)',
  height: 520,
  width: '100%',
  overflow: 'hidden',
  background: 'var(--bg)',
  borderRadius: 12,
};

/** Settings — the dialog this component was designed for. */
export function Settings() {
  return (
    <div style={stage}>
      <Modal title="Settings" onClose={() => {}}>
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
      </Modal>
    </div>
  );
}
