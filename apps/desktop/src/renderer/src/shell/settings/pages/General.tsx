import { useContext, useEffect, useState } from 'react';
import type { AppEnvironment, AppRecord } from '@hearthscale/contract';
import { Button, InfoRow, SettingsSection, ToggleRow } from '@hearthscale/ui';
import { client } from '../../../platform.ts';
import { PlatformEvents } from '../../../events.ts';
import { drainWords, useUpdates } from '../../updates.tsx';

/** The apps whose backend runs from boot with no window, and their hosts. */
function useServices(): { app: AppRecord; environment: AppEnvironment | null }[] {
  const subscribe = useContext(PlatformEvents);
  const [services, setServices] = useState<
    { app: AppRecord; environment: AppEnvironment | null }[]
  >([]);
  useEffect(() => {
    const load = async () => {
      const apps = (await client.apps.list()).filter(
        (a) => a.state === 'enabled' && a.manifest.environment?.lifetime === 'service',
      );
      setServices(
        await Promise.all(
          apps.map(async (app) => ({
            app,
            environment: await client.apps.environment(app.id).catch(() => null),
          })),
        ),
      );
    };
    void load().catch(() => {});
    return subscribe((event) => {
      if (event.type === 'app.changed') void load().catch(() => {});
    });
  }, [subscribe]);
  return services;
}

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
      className="hs-link"
      onClick={() => void window.hearthscale.openExternal(`${RELEASES}${version}`)}
    >
      {version}
    </a>
  );
}

/** Startup preferences, the client's onboarding, and the desktop client's
 *  update controls. */
export function GeneralPage({ onShowOnboarding }: { onShowOnboarding: () => void }) {
  const services = useServices();
  const [automatic, setAutomatic] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  useEffect(() => {
    void window.hearthscale
      .serverAutomatic()
      .then(setAutomatic)
      .catch((error: unknown) => {
        setServerError(error instanceof Error ? error.message : String(error));
      });
  }, []);
  const flipAutomatic = () => {
    if (automatic === null || saving) return;
    setSaving(true);
    setServerError(null);
    void window.hearthscale
      .setServerAutomatic(!automatic)
      .then(setAutomatic)
      .catch((error: unknown) => {
        setServerError(error instanceof Error ? error.message : String(error));
      })
      .finally(() => setSaving(false));
  };
  const updates = useUpdates();
  const state = updates.state;
  // The version row's second line is always data: what the last check
  // found, or when it ran.
  const trouble =
    state && (state.status === 'error' || state.status === 'disabled') ? state.message : null;
  const checked = state?.checkedAt ? checkedAgo(state.checkedAt) : null;
  const versionSub = trouble ?? checked;
  return (
    <>
      <SettingsSection first>Startup</SettingsSection>
      <ToggleRow id="launch" title="Launch at startup" on={false} comingSoon />
      <ToggleRow id="minimized" title="Start minimized" on={false} comingSoon />
      <ToggleRow
        id="server-startup"
        title="Start Server automatically"
        sub="Start the local Server with Hearthscale and restart it after shutdown."
        on={automatic === true}
        {...(automatic !== null && !saving && { onFlip: flipAutomatic })}
      />
      {serverError && (
        <p className="hs-settings-note hs-model-error" role="alert">
          {serverError}
        </p>
      )}
      <InfoRow
        id="onboarding"
        title="Show onboarding"
        sub="The first-run steps again. Each one reads what this computer already has."
        value={<Button onClick={onShowOnboarding}>Show</Button>}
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
                <Button onClick={updates.check}>
                  {state.status === 'checking' ? 'Checking…' : 'Check now'}
                </Button>
              )
            }
          />
          {state.status === 'available' && state.availableVersion && (
            <InfoRow
              id="available"
              title={
                <>
                  Version <ReleaseLink version={state.availableVersion} /> is available
                </>
              }
              {...(state.message && { sub: state.message })}
              value={
                <Button variant="primary" onClick={updates.download}>
                  Download
                </Button>
              }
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
                  Version <ReleaseLink version={state.downloadedVersion} /> is ready to install
                </>
              }
              value={
                <Button variant="primary" onClick={updates.askRestart}>
                  Restart
                </Button>
              }
            />
          )}
          {state.status === 'installing' && (
            <InfoRow id="installing" title={drainWords(state.draining)} value={null} />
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
      <SettingsSection>Services</SettingsSection>
      {services.length === 0 && (
        <InfoRow id="services" title="No installed app runs as a service." value={null} />
      )}
      {services.map(({ app, environment }, i) => (
        <InfoRow
          key={app.id}
          {...(i === 0 && { id: 'services' })}
          title={app.manifest.name}
          sub="Runs from boot with no window and no call."
          value={
            environment?.host
              ? `Running since ${new Date(environment.host.since).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`
              : 'Not running'
          }
        />
      ))}
    </>
  );
}
