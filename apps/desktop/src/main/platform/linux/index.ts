import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, release } from 'node:os';
import { dirname, join } from 'node:path';
import { app } from 'electron';
import { PLATFORM_NAMES } from '@hearthscale/contract';
import { LOGIN_ARG, type Desktop, type Platform } from '../platform.ts';
import { killGroup } from '../process-group.ts';
import { InputAccess } from './input-access.ts';
import { waylandDesktop } from './wayland.ts';
import { openTerminal } from './terminal.ts';
import { onWayland, x11Desktop } from './x11.ts';

/** The desktop session's autostart entry for the client. */
function autostartFile(): string {
  const config = process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config');
  return join(config, 'autostart', 'hearthscale.desktop');
}

/** A path as one quoted argument of an entry's `Exec` key: the quoting
 *  escapes first, then the string value's escape of each backslash, and
 *  a percent sign doubled so it is no field code. */
function execArgument(path: string): string {
  const quoted = path.replace(/(["`$\\])/g, '\\$1').replace(/\\/g, '\\\\');
  return `"${quoted.replace(/%/g, '%%')}"`;
}

/** The folder where the kernel lists the power supplies, a battery
 *  among them. */
const POWER_SUPPLY = '/sys/class/power_supply';

let desktop: Desktop | null = null;

let inputAccess: InputAccess | null = null;

/** The AppImage this process runs from, whose mount holds this program; a start from
 *  another AppImage's terminal inherits that one's name. */
function ownAppImage(): string | undefined {
  const mount = process.env.APPDIR;
  return mount && process.execPath.startsWith(mount) ? process.env.APPIMAGE : undefined;
}

/** Starts the program with these arguments. An AppImage's files go when its first
 *  process ends, so a new start goes through the image itself. */
function startProgram(args: string[]): void {
  spawn(ownAppImage() ?? process.execPath, args, {
    detached: true,
    stdio: 'inherit',
  }).unref();
}

/** The permission to read the keyboards and to send keys, whose answer a person
 *  gives once. */
function access(): InputAccess {
  inputAccess ??= new InputAccess(join(app.getPath('userData'), 'input-access-refused'));
  return inputAccess;
}

/** The fields of `/etc/os-release`; none where it cannot be read. */
async function osRelease(): Promise<Record<string, string>> {
  const text = await readFile('/etc/os-release', 'utf8').catch(() => '');
  return Object.fromEntries(
    text.split('\n').flatMap((line) => {
      const at = line.indexOf('=');
      return at > 0 ? [[line.slice(0, at), line.slice(at + 1).replace(/^"|"$/g, '')]] : [];
    }),
  );
}

/** Linux implementation. The start at sign-in is an XDG autostart entry
 *  whose command carries `LOGIN_ARG`; other programs are reached by X11, or on Wayland
 *  by the helper's keys and both selections. */
export const platform: Platform = {
  os: 'linux',
  productRoot() {
    const base = process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share');
    return join(base, PLATFORM_NAMES.productFolderXdg);
  },
  programFile: (name) => name,
  serverProgram: 'hearthscale-server',
  // Electron reads the PNG and its 2x companion.
  trayIcon: (sensing) => (sensing ? 'tray-sensing.png' : 'tray.png'),
  // Electron gives no taskbar overlay on Linux; the tray icon carries the
  // dot.
  markTaskbar() {},
  caption: 'system',
  nameForNotifications() {},
  serverTokenInFile: true,
  childLeadsGroup: true,
  killTree: killGroup,
  async folderIcon(path) {
    const image = await app.getFileIcon(path, { size: 'normal' });
    return image.isEmpty() ? null : image.toDataURL();
  },
  async systemVersion() {
    const fields = await osRelease();
    const distro = [fields.NAME, fields.VERSION_ID].filter(Boolean).join(' ');
    return `Linux${distro ? ` (${distro})` : ''}, kernel ${release()}`;
  },
  async machineId() {
    const id = await readFile('/etc/machine-id', 'utf8').catch((e: Error) => {
      console.log(`/etc/machine-id not read: ${e.message}`);
      return '';
    });
    return id.trim() || null;
  },
  async markFromInternet() {},
  senseReason(sense) {
    if (sense === 'program-sound')
      return 'Hearing the sound of one program is not built for Linux yet.';
    if (sense === 'controller') return 'Game controllers are not built for Linux yet.';
    if (sense === 'media-keys') return 'Hearing the media keys is not built for Linux yet.';
    if (sense === 'overlay' && !process.env.DISPLAY) {
      return 'This desktop has no XWayland, which a window over the others needs.';
    }
    if ((sense === 'screen' || sense === 'window') && onWayland()) {
      return 'Wayland lets a program see the screen only through a picker the person answers each time.';
    }
    return null;
  },
  // Electron's power monitor tells a lock and the power source on Windows
  // and macOS alone.
  systemEventReason(event) {
    switch (event) {
      case 'lock':
      case 'unlock':
        return 'Linux does not tell this client when the screen locks or unlocks.';
      case 'power':
        return 'Linux does not tell this client the power source.';
      default:
        return null;
    }
  },
  async battery() {
    const supplies = await readdir(POWER_SUPPLY).catch(() => []);
    for (const supply of supplies) {
      const kind = await readFile(join(POWER_SUPPLY, supply, 'type'), 'utf8').catch(() => '');
      if (kind.trim() !== 'Battery') continue;
      const capacity = await readFile(join(POWER_SUPPLY, supply, 'capacity'), 'utf8').catch(
        () => '',
      );
      const percent = Number(capacity.trim());
      if (capacity.trim() !== '' && Number.isFinite(percent)) return percent / 100;
    }
    return null;
  },
  // The locale of LC_TIME and LANG states the first day and the hour cycle.
  // ICU names the C locale `en-US@posix`, and what follows `@` is no part of
  // the BCP 47 tag that every Intl call of a view takes.
  regionLocale: () => app.getSystemLocale().split('@')[0],
  async opensAtLogin() {
    return existsSync(autostartFile());
  },
  async setOpensAtLogin(on) {
    const file = autostartFile();
    if (!on) {
      await rm(file, { force: true });
      return;
    }
    // An AppImage runs from a mount that changes with each start, so the
    // entry names the image itself.
    const program = execArgument(ownAppImage() ?? process.execPath);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(
      file,
      [
        '[Desktop Entry]',
        'Type=Application',
        'Name=Hearthscale',
        `Exec=${program} ${LOGIN_ARG}`,
        'X-GNOME-Autostart-enabled=true',
        '',
      ].join('\n'),
    );
  },
  // An update puts the AppImage under a new name, and a person may move it.
  async renewLoginEntry() {
    if (existsSync(autostartFile())) await platform.setOpensAtLogin(true);
  },
  startedAtLogin() {
    return process.argv.includes(LOGIN_ARG);
  },
  // On Wayland the client goes through XWayland where there is one, for only an
  // X11 window can place itself and stay above the others. Chromium has chosen its
  // platform before this code runs.
  startsAgainForChromium() {
    const chosen = process.argv.some((one) => one.startsWith('--ozone-platform='));
    if (chosen || !onWayland() || !process.env.DISPLAY) return false;
    startProgram([...process.argv.slice(1), '--ozone-platform=x11']);
    return true;
  },
  // A process `app.relaunch` starts has no_new_privs set, so pkexec refuses it for
  // as long as it runs.
  startAgain() {
    startProgram(process.argv.slice(1));
  },
  hotkeysThroughHelper: onWayland,
  heldKeysReason(again) {
    if (again) access().askAgain();
    return access().ensure();
  },
  keyboardRule: {
    installed: () => access().ruleInstalled(),
    remove: () => access().removeRule(),
  },
  desktop(helper) {
    desktop ??= onWayland() ? waylandDesktop(helper, access()) : x11Desktop();
    return desktop;
  },
  openTerminal,
};
