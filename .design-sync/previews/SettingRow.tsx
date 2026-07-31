import { SettingRow, Toggle } from '@hearthscale/ui';

export function Live() {
  return (
    <div style={{ maxWidth: 420 }}>
      <SettingRow
        title="Keep this machine available"
        detail="Stay online and answer chats after sign-out."
      >
        <Toggle checked onChange={() => {}} aria-label="Keep this machine available" />
      </SettingRow>
      <SettingRow title="Launch at login" detail="Start Hearthscale when this machine boots.">
        <Toggle checked={false} onChange={() => {}} aria-label="Launch at login" />
      </SettingRow>
    </div>
  );
}

/** Designed but unbuilt — the row dims to 45% and stops responding. */
export function ComingSoon() {
  return (
    <div style={{ maxWidth: 420 }}>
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
  );
}

/** No control at all — the row is just a labelled statement. */
export function NoControl() {
  return (
    <div style={{ maxWidth: 420 }}>
      <SettingRow title="Storage" detail="Models live on this machine, in your user data folder." />
    </div>
  );
}
