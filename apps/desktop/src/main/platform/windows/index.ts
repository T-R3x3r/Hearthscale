import { spawn } from 'node:child_process';
import { release } from 'node:os';
import { join } from 'node:path';
import { app } from 'electron';
import { PLATFORM_NAMES } from '@hearthscale/contract';
import { LOGIN_ARG, type Desktop, type Platform } from '../platform.ts';
import { folderIcon } from './folder-icon.ts';

const TYPING = 'Typing into other apps is not built for Windows yet.';

/** Neither the program in front, the selected text nor typing into
 *  another program is built here. */
const UNBUILT: Desktop = {
  frontReason: 'Reading the program in front is not built for Windows yet.',
  selectionReason: 'Reading the selected text is not built for Windows yet.',
  typingReason: TYPING,
  front: () => ({}),
  frontId: () => null,
  type: () => Promise.reject(new Error(TYPING)),
  press: () => Promise.reject(new Error(TYPING)),
};

/** Windows implementation. The start at sign-in is the user's Run entry
 *  for this executable with `LOGIN_ARG`; Task Manager may switch it off,
 *  and then it does not count as on. A child's tree ends through
 *  `taskkill /T /F`. */
export const platform: Platform = {
  os: 'windows',
  name: 'Windows',
  productRoot() {
    if (!process.env.LOCALAPPDATA) throw new Error('LOCALAPPDATA is not set');
    return join(process.env.LOCALAPPDATA, PLATFORM_NAMES.productFolder);
  },
  programFile: (name) => `${name}.exe`,
  serverProgram: 'Hearthscale Server.exe',
  // Electron decodes an ICO on Windows alone.
  trayIcon: (sensing) => (sensing ? 'tray-sensing.ico' : 'tray.ico'),
  // The overlay paints no symbols: the page draws them, which is the only
  // way one button can answer the pointer on its own. What stays the
  // system's is what matters: the hit testing Snap Layouts reads, the
  // hover plates, and the clicks.
  caption: 'page',
  // Windows shows a notification and routes its click by the app id a
  // Start menu shortcut registers: the installed client's is the id the
  // installer gives its shortcut, and a development build has none.
  nameForNotifications(appId) {
    if (app.isPackaged) app.setAppUserModelId(appId);
  },
  serverTokenInFile: false,
  childLeadsGroup: false,
  killTree(child) {
    const pid = child.pid;
    if (pid === undefined || child.exitCode !== null || child.signalCode !== null) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const taskkill = spawn('taskkill', ['/T', '/F', '/PID', String(pid)], {
        stdio: 'ignore',
        windowsHide: true,
      });
      taskkill.once('exit', () => resolve());
      taskkill.once('error', (e) => {
        console.log(`taskkill of ${pid} failed: ${e.message}`);
        resolve();
      });
    });
  },
  folderIcon,
  async systemVersion() {
    const [major, , build] = release().split('.');
    const eleven = Number(build) >= 22000;
    return build ? `Windows ${eleven ? '11' : major} (${build})` : null;
  },
  senseReason(sense) {
    return sense === 'system-sound'
      ? 'Hearing the sound the computer plays is not built for Windows yet.'
      : null;
  },
  selection: () => '',
  commandKey: 'ctrl',
  async opensAtLogin() {
    const settings = app.getLoginItemSettings({ args: [LOGIN_ARG] });
    return settings.openAtLogin && settings.executableWillLaunchAtLogin;
  },
  async setOpensAtLogin(on) {
    app.setLoginItemSettings({ openAtLogin: on, args: [LOGIN_ARG] });
  },
  // The Run entry names the installed executable, whose path an update
  // keeps.
  async renewLoginEntry() {},
  startedAtLogin() {
    return process.argv.includes(LOGIN_ARG);
  },
  desktop() {
    return UNBUILT;
  },
};
