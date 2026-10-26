import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { LOGIN_ARG, type Desktop, type Platform } from '../platform.ts';
import { x11Desktop } from './x11.ts';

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

let desktop: Desktop | null = null;

/** Linux implementation. The start at sign-in is an XDG autostart entry
 *  whose command carries `LOGIN_ARG`; other programs are X11's. */
export const platform: Platform = {
  dataDir() {
    const base = process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share');
    return join(base, 'hearthscale', 'desktop');
  },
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
    const program = execArgument(process.env.APPIMAGE ?? process.execPath);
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
  desktop() {
    desktop ??= x11Desktop();
    return desktop;
  },
};
