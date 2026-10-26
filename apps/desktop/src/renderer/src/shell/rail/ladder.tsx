/**
 * The rungs of the system ladder, top to bottom: the update while there is
 * something to press, the Server, Help and docs, the account and Settings,
 * which sits in the place the ladder folds into, and below it, in that
 * place, what apps capture or do on the computer while they do it, so the
 * folded ladder shows it. The update rung is the whole announcement of an
 * update: no pill, no toast, no banner.
 */
import {
  DownloadGlyph,
  GearGlyph,
  HelpGlyph,
  PersonGlyph,
  percentWords,
  progressGlyph,
  RestartGlyph,
  SensingGlyph,
  ServerGlyph,
  type RailRung,
} from '@hearthscale/ui';
import type { SensorUse } from '@hearthscale/contract';
import { useShell } from '../context.ts';
import { bindingOf, displayCombo, useKeybindingOverrides } from '../keybindings.ts';
import { useUpdates, type Updates } from '../updates.tsx';
import { listed, SENSOR_USES } from '../words.ts';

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

/** The rung of the sensors and actions apps use now: drawn by the shell,
 *  where no app can cover it, and pressed to open the Sensors page. */
function sensingRung(
  uses: SensorUse[],
  nameOf: (app: string) => string,
  open: () => void,
): RailRung | null {
  if (uses.length === 0) return null;
  const sentences = [...new Set(uses.map((u) => `${nameOf(u.app)} ${SENSOR_USES[u.sensor]}`))];
  return {
    id: 'sensing',
    label: listed(sentences),
    icon: <SensingGlyph size={18} />,
    solid: true,
    onPress: open,
  };
}

export function useLadder() {
  const { pages, workspace, platform, sensors } = useShell();
  const { openHelp, openAccount, openSettings, closeSettings } = pages;
  const inSettings = workspace.frontPage?.kind === 'settings';
  const updates = useUpdates();
  const settingsCombo = bindingOf('settings.open', useKeybindingOverrides());
  const update = updateRung(updates);
  const sensing = sensingRung(
    sensors.state?.active ?? [],
    (app) => platform.apps.find((a) => a.id === app)?.manifest.name ?? app,
    () => openSettings('sensors'),
  );
  const rungs: RailRung[] = [
    ...(update ? [update] : []),
    {
      id: 'server',
      label: 'Server',
      icon: <ServerGlyph size={18.5} />,
      onPress: () => window.hearthscale.showServer(),
    },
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
    ...(sensing ? [sensing] : []),
  ];
  return { rungs, notice: update !== null, sheet: updates.confirm };
}
