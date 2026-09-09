import {
  InfoRow,
  SettingsButton,
  SettingsSection,
  SettingsTitle,
  ToggleRow,
} from '@hearthscale/ui';
import { useUpdates } from '../../updates.tsx';

/** The release the version text opens: the notes are the body the release
 *  carries, and the client draws none of its own. */
const RELEASES = 'https://github.com/T-R3x3r/hearthscale-releases/releases/tag/v';

function checkedAgo(at: string): string {
  const minutes = Math.floor((Date.now() - new Date(at).getTime()) / 60_000);
  if (minutes < 1) return 'Checked just now';
  if (minutes < 60) return `Checked ${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Checked ${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return `Checked ${days} day${days === 1 ? '' : 's'} ago`;
}

/** The version, as a link to the release it names. */
function ReleaseLink({ version }: { version: string }) {
  return (
    <a
      onClick={() => void window.hearthscale.openExternal(`${RELEASES}${version}`)}
      style={{ cursor: 'pointer' }}
    >
      {version}
    </a>
  );
}

/** The desktop client's own behaviour: the two autostart rows are designed
 *  and not yet built, and the Updates section carries what the title bar's
 *  mark cannot say. */
export function GeneralPage({ onShowOnboarding }: { onShowOnboarding: () => void }) {
  const updates = useUpdates();
  const state = updates.state;
  const draining = state?.draining ?? 0;
  // The version row's second line is always data: what the last check
  // found, or when it ran.
  const trouble =
    state && (state.status === 'error' || state.status === 'disabled') ? state.message : null;
  const checked = state?.checkedAt ? checkedAgo(state.checkedAt) : null;
  const versionSub = trouble ?? checked;
  return (
    <>
      <SettingsTitle title="General" />
      <ToggleRow id="launch" title="Launch at startup" on={false} comingSoon />
      <ToggleRow id="minimized" title="Start minimized" on={false} comingSoon />
      <InfoRow
        id="onboarding"
        title="Show onboarding"
        sub="The first-run steps again. Each one reads what this computer already has."
        value={<SettingsButton label="Show" onClick={onShowOnboarding} />}
      />

      <SettingsSection>Updates</SettingsSection>
      {state && (
        <>
          <InfoRow
            id="version"
            title={`Hearthscale ${state.currentVersion}`}
            {...(versionSub && { sub: versionSub })}
            value={
              state.status === 'disabled' ? null : (
                <SettingsButton
                  label={state.status === 'checking' ? 'Checking…' : 'Check now'}
                  onClick={updates.check}
                />
              )
            }
          />
          {state.status === 'available' && state.availableVersion && (
            <InfoRow
              id="available"
              title={
                <>
                  Update available · <ReleaseLink version={state.availableVersion} />
                </>
              }
              {...(state.message && { sub: state.message })}
              value={<SettingsButton label="Download" strong onClick={updates.download} />}
            />
          )}
          {state.status === 'downloading' && (
            <InfoRow id="downloading" title="Downloading" value={`${state.percent ?? 0}%`} />
          )}
          {state.status === 'downloaded' && state.downloadedVersion && (
            <InfoRow
              id="ready"
              title={
                <>
                  Ready to install · <ReleaseLink version={state.downloadedVersion} />
                </>
              }
              value={<SettingsButton label="Restart" strong onClick={updates.askRestart} />}
            />
          )}
          {state.status === 'installing' && (
            <InfoRow
              id="installing"
              title={`Finishing ${draining} turn${draining === 1 ? '' : 's'}…`}
              value={null}
            />
          )}
          <ToggleRow
            id="updates"
            title="Check for updates automatically"
            on={state.auto}
            onFlip={() => updates.setAuto(!state.auto)}
          />
        </>
      )}
      {updates.confirm}
    </>
  );
}
