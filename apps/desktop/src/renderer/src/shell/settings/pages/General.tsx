import { useEffect, useState } from 'react';
import type { AppEnvironment, AppRecord } from '@hearthscale/contract';
import {
  Button,
  InfoRow,
  SettingsNote,
  SettingsSection,
  SettingsSelect,
  ToggleRow,
  percentWords,
} from '@hearthscale/ui';
import { browserApps } from '../../../../../shared/browser.ts';
import { SYSTEM_APP } from '../../../../../shared/system-app.ts';
import { client } from '../../../platform.ts';
import { useShell } from '../../context.ts';
import { appTitle, openersOf, placesOf, systemShows } from '../../platform.ts';
import { settingChanged } from '../../telemetry.ts';
import { drainWords, useUpdates } from '../../updates.tsx';
import { plural, problemWords, runningWords } from '../../words.ts';

/** The apps whose backend runs from boot with no window, and their hosts,
 *  read again whenever the catalogue changes. */
function useServices(apps: AppRecord[]): { app: AppRecord; environment: AppEnvironment | null }[] {
  const [services, setServices] = useState<
    { app: AppRecord; environment: AppEnvironment | null }[]
  >([]);
  useEffect(() => {
    let live = true;
    const hosted = apps.filter(
      (a) => a.state === 'enabled' && a.manifest.environment?.lifetime === 'service',
    );
    void Promise.all(
      hosted.map(async (app) => ({
        app,
        environment: await client.apps.environment(app.id).catch(() => null),
      })),
    ).then((next) => {
      if (live) setServices(next);
    });
    return () => {
      live = false;
    };
  }, [apps]);
  return services;
}

/** The release the version text opens: the notes are the body the release
 *  carries, and the client draws none of its own. */
const RELEASES = 'https://github.com/T-R3x3r/hearthscale-releases/releases/tag/v';

function checkedAgo(at: string): string {
  const minutes = Math.floor((Date.now() - new Date(at).getTime()) / 60_000);
  if (minutes < 1) return 'Checked just now';
  if (minutes < 60) return `Checked ${plural(minutes, 'minute')} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Checked ${plural(hours, 'hour')} ago`;
  const days = Math.floor(hours / 24);
  return `Checked ${plural(days, 'day')} ago`;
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

/** Conversations from a ChatGPT or Claude data export, into the app the
 *  person picks, one conversation at a time; what was not imported is
 *  named with the reason. */
function ImportRow({ apps }: { apps: AppRecord[] }) {
  const agents = apps.filter((a) => a.state === 'enabled' && a.manifest.agent);
  const [importing, setImporting] = useState(false);
  const [note, setNote] = useState<{ words: string; bad: boolean } | null>(null);
  const importInto = async (app: AppRecord) => {
    setNote(null);
    setImporting(true);
    try {
      const read = await window.hearthscale.readConversationExport();
      if (!read) return;
      const failures: string[] = [];
      for (const conversation of read.conversations) {
        await client.sessions
          .import({ app: app.id, source: read.source, ...conversation })
          .catch((e: unknown) =>
            failures.push(`${conversation.title || 'Untitled'}: ${problemWords(e)}`),
          );
      }
      const done = read.conversations.length - failures.length;
      setNote({
        words:
          `Imported ${plural(done, 'conversation')} from ${read.source} into ${appTitle(app)}.` +
          (failures.length > 0 ? ` Not imported: ${failures.join('; ')}` : ''),
        bad: failures.length > 0,
      });
    } catch (e) {
      setNote({ words: problemWords(e), bad: true });
    } finally {
      setImporting(false);
    }
  };
  return (
    <>
      <InfoRow
        id="import-conversations"
        title="Import conversations"
        help="Reads a ChatGPT or Claude data export, the ZIP or its conversations.json, and adds each conversation to the app you pick."
        value={
          <SettingsSelect
            value=""
            placeholder={importing ? 'Importing…' : 'Import into…'}
            options={agents.map((a) => ({ value: a.id, label: appTitle(a) }))}
            onPick={(id) => {
              const app = agents.find((a) => a.id === id);
              if (app) void importInto(app);
            }}
            disabled={importing || agents.length === 0}
          />
        }
      />
      {note && (
        <SettingsNote {...(note.bad && { tone: 'bad' as const })}>{note.words}</SettingsNote>
      )}
    </>
  );
}

/** The choice in a file kind's row that drops its default. */
const CHOOSE_EACH_TIME = '';

/** The row of a kind of file's default, by its extension. */
export const fileRowId = (kind: string) => `file${kind}`;

/** Startup preferences, the client's onboarding, the desktop client's
 *  update controls, the browser web links open in, and the app each kind
 *  of file opens in by default. */
export function GeneralPage({
  apps,
  onShowOnboarding,
}: {
  /** The installed apps, among them the services. */
  apps: AppRecord[];
  onShowOnboarding: () => void;
}) {
  const services = useServices(apps);
  const { panels, walk, pages } = useShell();
  const fileDefaults = Object.entries(panels.fileDefaults ?? {})
    .filter(([kind, place]) => placesOf(apps, kind).includes(place))
    .sort(([a], [b]) => a.localeCompare(b));
  const [automatic, setAutomatic] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  useEffect(() => {
    void window.hearthscale
      .serverAutomatic()
      .then(setAutomatic)
      .catch((error: unknown) => setServerError(problemWords(error)));
  }, []);
  const flipAutomatic = () => {
    if (automatic === null || saving) return;
    setSaving(true);
    setServerError(null);
    void window.hearthscale
      .setServerAutomatic(!automatic)
      .then((on) => {
        setAutomatic(on);
        settingChanged({ setting: 'server_at_startup', value: on });
      })
      .catch((error: unknown) => setServerError(problemWords(error)))
      .finally(() => setSaving(false));
  };
  // Undefined until read; null in a development build.
  const [login, setLogin] = useState<LoginState | null>();
  const [loginError, setLoginError] = useState<string | null>(null);
  useEffect(() => {
    void window.hearthscale
      .loginStart()
      .then(setLogin)
      .catch((error: unknown) => setLoginError(problemWords(error)));
  }, []);
  const changeLogin = (patch: Partial<LoginState>) => {
    setLoginError(null);
    void window.hearthscale
      .setLoginStart(patch)
      .then((next) => {
        setLogin(next);
        if (patch.launch !== undefined)
          settingChanged({ setting: 'launch_at_login', value: next.launch });
        if (patch.minimized !== undefined)
          settingChanged({ setting: 'start_minimized', value: next.minimized });
      })
      .catch((error: unknown) => setLoginError(problemWords(error)));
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
      <ToggleRow
        id="launch"
        title="Launch at startup"
        help="Hearthscale opens when you sign in to this computer, in its window or, with Start minimized, in the tray."
        {...(login === null && { sub: 'Only the installed Hearthscale opens at sign-in.' })}
        on={login?.launch ?? false}
        {...(login && { onFlip: () => changeLogin({ launch: !login.launch }) })}
      />
      <ToggleRow
        id="minimized"
        title="Start minimized"
        sub="At sign-in, Hearthscale opens in the tray without a window."
        on={login?.minimized ?? false}
        {...(login?.launch && { onFlip: () => changeLogin({ minimized: !login.minimized }) })}
      />
      {loginError && <SettingsNote tone="bad">{loginError}</SettingsNote>}
      <ToggleRow
        id="server-startup"
        title="Start Server automatically"
        sub="Start the local Server with Hearthscale and restart it after shutdown."
        help="Switch it off when you start the Server yourself."
        on={automatic === true}
        {...(automatic !== null && !saving && { onFlip: flipAutomatic })}
      />
      {serverError && <SettingsNote tone="bad">{serverError}</SettingsNote>}
      <InfoRow
        id="onboarding"
        title="Show onboarding"
        sub="The first-run steps again. Each one reads what this computer already has."
        value={<Button onClick={onShowOnboarding}>Show</Button>}
      />
      <InfoRow
        id="tour"
        title="Take the tour"
        help="Closes Settings, then lights the parts of the window one at a time and says what each is for."
        value={
          <Button
            onClick={() => {
              pages.closeSettings();
              walk.setTouring(true);
            }}
          >
            Start
          </Button>
        }
      />
      <ImportRow apps={apps} />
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
            <InfoRow
              id="downloading"
              title="Downloading"
              value={percentWords((state.percent ?? 0) / 100)}
            />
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
            help="Hearthscale looks 15 seconds after it starts and every six hours after that. An update never interrupts your work."
            on={state.auto}
            onFlip={() => {
              settingChanged({ setting: 'automatic_updates', value: !state.auto });
              updates.setAuto(!state.auto);
            }}
          />
          <InfoRow
            id="update-channel"
            title="Release channel"
            help="Beta brings each version before it is released to everyone. Back on Stable, Hearthscale keeps the version it has until a newer stable one."
            value={
              <SettingsSelect
                value={state.channel}
                options={[
                  { value: 'stable', label: 'Stable' },
                  { value: 'beta', label: 'Beta' },
                ]}
                onPick={updates.setChannel}
                minWidth={120}
              />
            }
          />
        </>
      )}
      {updates.confirm}
      <SettingsSection>Web</SettingsSection>
      <InfoRow
        id="browser"
        title="Open web links in"
        value={
          <SettingsSelect
            label="Open web links in"
            value={panels.browser?.id ?? SYSTEM_APP}
            options={[
              ...browserApps(apps).map((app) => ({ value: app.id, label: appTitle(app) })),
              { value: SYSTEM_APP, label: 'System browser' },
            ]}
            onPick={(pick) => {
              settingChanged({ setting: 'browser', value: pick === SYSTEM_APP ? 'system' : 'app' });
              panels.pickBrowser(pick);
            }}
          />
        }
      />
      {fileDefaults.length > 0 && <SettingsSection>Files</SettingsSection>}
      {fileDefaults.map(([kind, place]) => (
        <InfoRow
          key={kind}
          id={fileRowId(kind)}
          title={`Open ${kind} files in`}
          value={
            <SettingsSelect
              label={`Open ${kind} files in`}
              value={place}
              options={[
                ...openersOf(apps, kind).map((app) => ({ value: app.id, label: appTitle(app) })),
                ...(systemShows(kind) ? [{ value: SYSTEM_APP, label: 'System app' }] : []),
                { value: CHOOSE_EACH_TIME, label: 'Choose each time' },
              ]}
              onPick={(next) => {
                settingChanged({
                  setting: 'file_default',
                  value: next === CHOOSE_EACH_TIME ? 'ask' : next === SYSTEM_APP ? 'system' : 'app',
                });
                panels.setFileDefault(kind, next === CHOOSE_EACH_TIME ? null : next);
              }}
            />
          }
        />
      ))}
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
          value={runningWords(environment)}
        />
      ))}
    </>
  );
}
