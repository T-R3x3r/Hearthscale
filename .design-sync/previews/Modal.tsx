import { Modal, SettingsSection, SettingsCard, ToggleRow, InfoRow } from '@hearthscale/ui';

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
        <div className="hs-settings-content" style={{ padding: 20 }}>
          <SettingsSection first>Appearance</SettingsSection>
          <SettingsCard>
            <InfoRow title="Scheme" value="System" />
            <ToggleRow
              title="Keep this machine available"
              sub="Stay online and answer chats after sign-out."
              on={false}
              onFlip={() => {}}
            />
            <ToggleRow
              title="Launch at login"
              sub="Start Hearthscale when this machine boots."
              on
              onFlip={() => {}}
            />
          </SettingsCard>
        </div>
      </Modal>
    </div>
  );
}
