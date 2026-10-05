/**
 * The rungs of the system ladder, top to bottom: the update while there is
 * something to press, the Server, Help and docs, the account and Settings, which
 * sits nearest the system button. The update rung is the whole
 * announcement of an update: no pill, no toast, no banner.
 */
import {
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
import { useShell } from '../context.ts';
import { helpTarget, marketHelp } from '../docs/targets.ts';
import { bindingOf, displayCombo, useKeybindingOverrides } from '../keybindings.ts';
import { useUpdates, type Updates } from '../updates.tsx';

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

export function useLadder() {
  const { modes } = useShell();
  const { market, settings, openDocs, openAccount, leaveModes, openSettings } = modes;
  const updates = useUpdates();
  const settingsCombo = bindingOf('settings.open', useKeybindingOverrides());
  const update = updateRung(updates);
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
      onPress: () => openDocs(market ? marketHelp() : helpTarget(settings?.page ?? null)),
    },
    {
      id: 'account',
      label: 'Account',
      icon: <PersonGlyph size={19} className="hs-profile-glyph" />,
      onPress: () => void openAccount(),
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: <GearGlyph size={18} />,
      active: settings !== null,
      ...(settingsCombo && { keys: displayCombo(settingsCombo) }),
      onPress: () => (settings ? leaveModes() : openSettings()),
    },
  ];
  return { rungs, notice: update !== null, sheet: updates.confirm };
}
