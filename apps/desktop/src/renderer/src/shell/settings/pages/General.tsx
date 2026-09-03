import { SettingsTitle, ToggleRow } from '@hearthscale/ui';

/** The desktop client's own behaviour. The three rows are designed and
 *  not yet built, so they render dimmed and take no input. */
export function GeneralPage() {
  return (
    <>
      <SettingsTitle title="General" sub="Behavior of the desktop client." />
      <ToggleRow id="launch" title="Launch at startup" on={false} comingSoon />
      <ToggleRow id="minimized" title="Start minimized" on={false} comingSoon />
      <ToggleRow id="updates" title="Automatic updates" on={false} comingSoon />
    </>
  );
}
