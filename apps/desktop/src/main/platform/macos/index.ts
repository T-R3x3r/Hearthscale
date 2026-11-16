import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { app, nativeImage, systemPreferences } from 'electron';
import { PLATFORM_NAMES } from '@hearthscale/contract';
import {
  IN_A_TERMINAL,
  posixCommand,
  regionTag,
  unbuiltDesktop,
  type Platform,
} from '../platform.ts';
import { killGroup } from '../process-group.ts';
import { battery } from './battery.ts';

const UNBUILT = unbuiltDesktop('macOS');

const run = promisify(execFile);

/** macOS releases by their major version, as the Server's reports name
 *  them. */
const RELEASES: Record<string, string> = {
  '12': 'Monterey',
  '13': 'Ventura',
  '14': 'Sonoma',
  '15': 'Sequoia',
  '26': 'Tahoe',
};

/** The days as `AppleFirstWeekday` numbers them, from 1. */
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** Whether Privacy & Security keeps a device from the client. */
function denied(device: 'microphone' | 'camera' | 'screen'): boolean {
  const status = systemPreferences.getMediaAccessStatus(device);
  return status === 'denied' || status === 'restricted';
}

/** macOS implementation. The start at sign-in is the app's login item,
 *  and the system says whether a start came from it. */
export const platform: Platform = {
  os: 'macos',
  productRoot() {
    return join(homedir(), 'Library', 'Application Support', PLATFORM_NAMES.productFolder);
  },
  programFile: (name) => name,
  // Tauri's bundler writes an application bundle, whose executable inside
  // keeps the crate's name.
  serverProgram: join('Hearthscale Server.app', 'Contents', 'MacOS', 'hearthscale-server'),
  trayIcon: (sensing) => (sensing ? 'tray-sensing.png' : 'tray.png'),
  // The Dock draws a badge of text alone.
  markTaskbar(_win, sensing) {
    app.dock?.setBadge(sensing ? '●' : '');
  },
  // The traffic lights cannot be restyled, only placed.
  caption: 'traffic-lights',
  nameForNotifications() {},
  serverTokenInFile: false,
  childLeadsGroup: true,
  killTree: killGroup,
  async folderIcon(path) {
    const image = await nativeImage.createThumbnailFromPath(path, { width: 32, height: 32 });
    return image.isEmpty() ? null : image.toDataURL();
  },
  async systemVersion() {
    const version = process.getSystemVersion().replace(/\.0$/, '');
    const friendly = RELEASES[version.split('.')[0] ?? ''];
    return friendly ? `macOS ${version} ${friendly}` : `macOS ${version}`;
  },
  async machineId() {
    const { stdout } = await run('ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice']).catch(
      (e: Error) => {
        console.log(`IOPlatformUUID not read: ${e.message}`);
        return { stdout: '' };
      },
    );
    return /"IOPlatformUUID" = "([^"]+)"/.exec(stdout)?.[1] ?? null;
  },
  async markFromInternet() {},
  senseReason(sense) {
    switch (sense) {
      case 'microphone':
        return denied('microphone')
          ? 'macOS Privacy & Security settings do not let Hearthscale use the microphone.'
          : null;
      case 'screen':
        return denied('screen')
          ? 'macOS Privacy & Security settings do not let Hearthscale record the screen.'
          : null;
      case 'window':
        return 'Capturing one window is not built for macOS yet: the client cannot tell the program of a window there, which keeps Hearthscale’s own windows out.';
      case 'camera':
        return denied('camera')
          ? 'macOS Privacy & Security settings do not let Hearthscale use the camera.'
          : null;
      case 'system-sound':
        return 'Hearing the sound the Mac plays is not built yet: it needs a Core Audio tap, which macOS 14.2 and later give.';
      case 'program-sound':
        return 'Hearing the sound of one program is not built for macOS yet.';
      case 'overlay':
        return null;
      case 'controller':
        return 'Game controllers are not built for macOS yet.';
      case 'media-keys':
        return 'Hearing the media keys is not built for macOS yet.';
    }
  },
  systemEventReason: () => null,
  battery,
  regionLocale() {
    const first = systemPreferences.getUserDefault('AppleFirstWeekday', 'dictionary') as
      { gregorian?: number } | undefined;
    const cycle = systemPreferences.getUserDefault('AppleICUForce24HourTime', 'boolean')
      ? 'h23'
      : systemPreferences.getUserDefault('AppleICUForce12HourTime', 'boolean')
        ? 'h12'
        : undefined;
    const day = first?.gregorian === undefined ? undefined : DAYS[first.gregorian - 1];
    return regionTag(app.getSystemLocale(), day, cycle);
  },
  async opensAtLogin() {
    return app.getLoginItemSettings().openAtLogin;
  },
  async setOpensAtLogin(on) {
    app.setLoginItemSettings({ openAtLogin: on });
  },
  // The login item is the app itself, wherever it lies.
  async renewLoginEntry() {},
  startsAgainForChromium: () => false,
  startAgain: () => app.relaunch(),
  hotkeysThroughHelper: () => false,
  heldKeysReason: () => Promise.resolve(null),
  keyboardRule: null,
  startedAtLogin() {
    return app.getLoginItemSettings().wasOpenedAtLogin;
  },
  desktop() {
    return UNBUILT;
  },
  openTerminal: (launch) =>
    Promise.resolve({
      reason: `Opening a terminal app is not built for macOS yet. ${IN_A_TERMINAL}`,
      command: posixCommand(launch),
    }),
};
