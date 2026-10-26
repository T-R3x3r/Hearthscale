import { homedir } from 'node:os';
import { join } from 'node:path';
import { app, nativeImage, systemPreferences } from 'electron';
import { PLATFORM_NAMES } from '@hearthscale/contract';
import type { Desktop, Platform } from '../platform.ts';
import { killGroup } from '../process-group.ts';

const TYPING = 'Typing into other apps is not built for macOS yet.';

/** Neither the program in front, the selected text nor typing into
 *  another program is built here. */
const UNBUILT: Desktop = {
  frontReason: 'Reading the program in front is not built for macOS yet.',
  selectionReason: 'Reading the selected text is not built for macOS yet.',
  typingReason: TYPING,
  front: () => ({}),
  frontId: () => null,
  type: () => Promise.reject(new Error(TYPING)),
  press: () => Promise.reject(new Error(TYPING)),
};

/** macOS releases by their major version, as the Server's reports name
 *  them. */
const RELEASES: Record<string, string> = {
  '12': 'Monterey',
  '13': 'Ventura',
  '14': 'Sonoma',
  '15': 'Sequoia',
  '26': 'Tahoe',
};

/** Whether Privacy & Security keeps a device from the client. */
function denied(device: 'microphone' | 'screen'): boolean {
  const status = systemPreferences.getMediaAccessStatus(device);
  return status === 'denied' || status === 'restricted';
}

/** macOS implementation. The start at sign-in is the app's login item,
 *  and the system says whether a start came from it. */
export const platform: Platform = {
  os: 'macos',
  name: 'macOS',
  productRoot() {
    return join(homedir(), 'Library', 'Application Support', PLATFORM_NAMES.productFolder);
  },
  programFile: (name) => name,
  // Tauri's bundler writes an application bundle, whose executable inside
  // keeps the crate's name.
  serverProgram: join('Hearthscale Server.app', 'Contents', 'MacOS', 'hearthscale-server'),
  trayIcon: (sensing) => (sensing ? 'tray-sensing.png' : 'tray.png'),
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
      case 'system-sound':
        return 'Hearing the sound the computer plays is not built for macOS yet.';
      case 'overlay':
        return null;
    }
  },
  selection: () => '',
  commandKey: 'meta',
  async opensAtLogin() {
    return app.getLoginItemSettings().openAtLogin;
  },
  async setOpensAtLogin(on) {
    app.setLoginItemSettings({ openAtLogin: on });
  },
  // The login item is the app itself, wherever it lies.
  async renewLoginEntry() {},
  startedAtLogin() {
    return app.getLoginItemSettings().wasOpenedAtLogin;
  },
  desktop() {
    return UNBUILT;
  },
};
