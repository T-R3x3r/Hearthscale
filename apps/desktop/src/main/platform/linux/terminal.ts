/**
 * A terminal app in a folder: the person's default one as the
 * freedesktop default-terminal launcher `xdg-terminal-exec` names it,
 * else Debian's and Ubuntu's `x-terminal-emulator`, else the terminal the
 * desktop session ships. Each runs `sh` with every value as an argument,
 * since a terminal app whose shell another process starts, as GNOME
 * Terminal and Ptyxis do, passes on no variable of this process.
 */
import { spawn } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { userInfo } from 'node:os';
import { delimiter, join } from 'node:path';
import { posixCommand, type TerminalLaunch, type TerminalRefusal } from '../platform.ts';

/** A terminal app by its program's name, with the words before the
 *  command line it runs. */
interface Terminal {
  name: string;
  before: string[];
}

const STANDARD: Terminal[] = [
  { name: 'xdg-terminal-exec', before: [] },
  { name: 'x-terminal-emulator', before: ['-e'] },
];

/** The terminals each desktop session ships, by the word
 *  `XDG_CURRENT_DESKTOP` names it with, in the order they are tried. */
const SHIPPED: Record<string, Terminal[]> = {
  gnome: [
    { name: 'ptyxis', before: ['--new-window', '--'] },
    { name: 'gnome-terminal', before: ['--'] },
    { name: 'kgx', before: ['--'] },
  ],
  kde: [{ name: 'konsole', before: ['-e'] }],
  xfce: [{ name: 'xfce4-terminal', before: ['-x'] }],
};

/** Goes to the folder, runs the rest of its arguments as a command, then
 *  becomes the person's shell, which stays in the folder. */
const SCRIPT = 'dir=$1 shell=$2; shift 2; if cd -- "$dir"; then "$@"; fi; exec "$shell"';

/** A program on the `PATH` by its name; null where none is. */
function onPath(name: string): string | null {
  for (const folder of (process.env.PATH ?? '').split(delimiter)) {
    if (!folder) continue;
    const path = join(folder, name);
    try {
      accessSync(path, constants.X_OK);
      return path;
    } catch {
      continue;
    }
  }
  return null;
}

/** The first terminal app found, with its program's path. */
function terminal(): { path: string; before: string[] } | null {
  const sessions = (process.env.XDG_CURRENT_DESKTOP ?? '').toLowerCase().split(':');
  const shipped = sessions.flatMap((session) => SHIPPED[session] ?? []);
  for (const candidate of [...STANDARD, ...shipped]) {
    const path = onPath(candidate.name);
    if (path) return { path, before: candidate.before };
  }
  return null;
}

export function openTerminal(launch: TerminalLaunch): Promise<TerminalRefusal | null> {
  const found = terminal();
  const shell = userInfo().shell;
  if (!found) {
    return Promise.resolve({
      reason: 'No terminal app was found on this device.',
      command: posixCommand(launch),
    });
  }
  if (!shell) {
    return Promise.resolve({
      reason: 'This account names no login shell.',
      command: posixCommand(launch),
    });
  }
  const env = Object.entries(launch.env).map(([name, value]) => `${name}=${value}`);
  const command = [
    '/bin/sh',
    '-c',
    SCRIPT,
    'sh',
    launch.cwd,
    shell,
    'env',
    ...env,
    launch.program,
    ...launch.args,
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(found.path, [...found.before, ...command], {
      cwd: launch.cwd,
      detached: true,
      stdio: 'ignore',
    });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve(null);
    });
  });
}
