import { execFile, spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { release } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { app, nativeImage } from 'electron';
import { PLATFORM_NAMES } from '@hearthscale/contract';
import { LOGIN_ARG, type Desktop, type Platform } from '../platform.ts';
import { battery } from './battery.ts';
import { windowsDesktop } from './desktop.ts';
import { folderIcon } from './folder-icon.ts';
import { regionLocale } from './region.ts';
import { openTerminal } from './terminal.ts';

let desktop: Desktop | null = null;

const run = promisify(execFile);

/** The alternate data stream Windows reads as a file's Mark of the Web:
 *  zone 3 is the internet. */
const INTERNET_ZONE = '[ZoneTransfer]\r\nZoneId=3\r\n';

/** Windows implementation. The start at sign-in is the user's Run entry
 *  for this executable with `LOGIN_ARG`; Task Manager may switch it off,
 *  and then it does not count as on. A child's tree ends through
 *  `taskkill /T /F`. */
export const platform: Platform = {
  os: 'windows',
  productRoot() {
    if (!process.env.LOCALAPPDATA) throw new Error('LOCALAPPDATA is not set');
    return join(process.env.LOCALAPPDATA, PLATFORM_NAMES.productFolder);
  },
  programFile: (name) => `${name}.exe`,
  serverProgram: 'Hearthscale Server.exe',
  // Electron decodes an ICO on Windows alone.
  trayIcon: (sensing) => (sensing ? 'tray-sensing.ico' : 'tray.ico'),
  markTaskbar(win, sensing, resources) {
    win.setOverlayIcon(
      sensing ? nativeImage.createFromPath(join(resources, 'taskbar-sensing.ico')) : null,
      sensing ? 'An app captures or acts' : '',
    );
  },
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
  regionLocale,
  async systemVersion() {
    const [major, , build] = release().split('.');
    const eleven = Number(build) >= 22000;
    return build ? `Windows ${eleven ? '11' : major} (${build})` : null;
  },
  async machineId() {
    if (!process.env.SystemRoot) {
      console.log('MachineGuid not read: SystemRoot is not set');
      return null;
    }
    const { stdout } = await run(
      join(process.env.SystemRoot, 'System32', 'reg.exe'),
      ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', '/reg:64'],
      { windowsHide: true },
    ).catch((e: Error) => {
      console.log(`MachineGuid not read: ${e.message}`);
      return { stdout: '' };
    });
    return /MachineGuid\s+REG_SZ\s+(\S+)/.exec(stdout)?.[1] ?? null;
  },
  async markFromInternet(file) {
    await writeFile(`${file}:Zone.Identifier`, INTERNET_ZONE);
  },
  senseReason: () => null,
  systemEventReason: () => null,
  battery,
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
  startsAgainForChromium: () => false,
  startAgain: () => app.relaunch(),
  hotkeysThroughHelper: () => false,
  heldKeysReason: () => Promise.resolve(null),
  keyboardRule: null,
  startedAtLogin() {
    return process.argv.includes(LOGIN_ARG);
  },
  desktop(helper) {
    desktop ??= windowsDesktop(helper);
    return desktop;
  },
  openTerminal,
};
