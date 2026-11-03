/**
 * The rungs of the system ladder, top to bottom: the update while there is
 * something to press, the Server, each Server on another computer this
 * computer manages, Help and docs, the account and Settings,
 * which sits in the place the ladder folds into. The update rung is the
 * whole announcement of an update, and the Server rung's dot the whole
 * announcement of a newer runtime build the person has not seen or of a
 * Server older than this client: no pill, no toast, no banner.
 */
import {
  Badged,
  DownloadGlyph,
  GearGlyph,
  HelpGlyph,
  PersonGlyph,
  percentWords,
  progressGlyph,
  RestartGlyph,
  ServerGlyph,
  type RailRung,
} from '@hearthscale/ui';
import { runtimeName, type ModelServer } from '@hearthscale/contract';
import { useShell } from '../context.ts';
import { bindingOf, displayCombo, useKeybindingOverrides } from '../keybindings.ts';
import { useUpdates, type Updates } from '../updates.tsx';
import { listed } from '../words.ts';

/** The update's rung, solid, while an offer, a download, an install
 *  waiting on a restart or the install itself is under way. */
function updateRung(updates: Updates): RailRung | null {
  const state = updates.state;
  if (!state) return null;
  if (state.status === 'available') {
    return {
      id: 'update',
      label: `Update ${state.availableVersion}`,
      icon: <DownloadGlyph size={17} />,
      solid: true,
      onPress: updates.download,
    };
  }
  if (state.status === 'downloading') {
    const percent = state.percent ?? 0;
    const eighth = Math.min(8, Math.max(1, Math.ceil(percent / 12.5)));
    const Progress = progressGlyph(eighth);
    return {
      id: 'update',
      label: `Downloading ${percentWords(percent / 100)}`,
      icon: <Progress size={17} />,
      solid: true,
    };
  }
  if (state.status === 'downloaded' || state.status === 'installing') {
    const installing = state.status === 'installing';
    return {
      id: 'update',
      label: installing
        ? `Installing ${state.downloadedVersion}`
        : `Restart to install ${state.downloadedVersion}`,
      icon: <RestartGlyph size={17} />,
      solid: true,
      pressed: installing,
      ...(!installing && { onPress: updates.askRestart }),
    };
  }
  return null;
}

/** The Server's rung: with a dot while the Server here is older than this
 *  client, or has a newer runtime build the person has not seen, and its
 *  name saying which. */
function serverRung(older: string | null, runtimeUpdates: string[]): RailRung {
  const icon = <ServerGlyph size={18.5} />;
  if (older !== null) {
    return {
      id: 'server',
      label: `Server ${older} is older than Hearthscale: update it`,
      icon,
      notice: true,
      onPress: () => window.hearthscale.showServer(),
    };
  }
  if (runtimeUpdates.length > 0) {
    return {
      id: 'server',
      label: `Server: update ${listed(runtimeUpdates.map(runtimeName))}`,
      icon,
      notice: true,
      onPress: () => window.hearthscale.showServer({ page: 'runtime' }),
    };
  }
  return { id: 'server', label: 'Server', icon, onPress: () => window.hearthscale.showServer() };
}

const initial = (name: string) => ([...name.trim()][0] ?? '').toLocaleUpperCase();

/** The first letter of a Server's name, and its second too where another
 *  Server on the ladder starts with the same letter. */
function lettersOf(name: string, names: string[]): string {
  const first = initial(name);
  const shared = names.filter((other) => initial(other) === first).length > 1;
  return shared ? first + ([...name.trim()][1] ?? '').toLocaleLowerCase() : first;
}

function remoteServerRung(server: ModelServer, names: string[]): RailRung {
  return {
    id: `server-${server.id}`,
    label: server.name,
    icon: (
      <Badged badge={lettersOf(server.name, names)}>
        <ServerGlyph size={18.5} />
      </Badged>
    ),
    onPress: () => window.hearthscale.showRemoteServer({ id: server.id, name: server.name }),
  };
}

export function useLadder() {
  const { pages, workspace, platform } = useShell();
  const { openHelp, openAccount, openSettings, closeSettings } = pages;
  const inSettings = workspace.frontPage?.kind === 'settings';
  const updates = useUpdates();
  const settingsCombo = bindingOf('settings.open', useKeybindingOverrides());
  const update = updateRung(updates);
  const server = serverRung(platform.serverOlder, platform.serverUpdates);
  const rungs: RailRung[] = [
    ...(update ? [update] : []),
    server,
    ...platform.managed.map((server) =>
      remoteServerRung(
        server,
        platform.managed.map((other) => other.name),
      ),
    ),
    // The next three marks fill their 24-unit boxes unevenly: the circle
    // overshoots to read as the hexagon's size, and the profile mark's path
    // is a unit shorter than the hexagon's, so its box is a unit larger and
    // drops by half that unit, putting its ink on the same top and bottom
    // as the settings mark.
    {
      id: 'help',
      label: 'Help and docs',
      icon: <HelpGlyph size={20} />,
      onPress: openHelp,
    },
    {
      id: 'account',
      label: 'Account',
      icon: <PersonGlyph size={19} className="hs-profile-glyph" />,
      onPress: openAccount,
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: <GearGlyph size={18} />,
      active: inSettings,
      ...(settingsCombo && { keys: displayCombo(settingsCombo) }),
      onPress: () => (inSettings ? closeSettings() : openSettings()),
    },
  ];
  return {
    rungs,
    notice: update !== null || server.notice === true,
    sheet: updates.confirm,
  };
}
