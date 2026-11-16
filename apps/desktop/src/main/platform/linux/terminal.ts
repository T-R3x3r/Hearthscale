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
import {
  IN_A_TERMINAL,
  posixCommand,
  type TerminalLaunch,
  type TerminalRefusal,
} from '../platform.ts';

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
 *  becomes the account's login shell, which stays in the folder. */
const SCRIPT = 'dir=$1 shell=$2; shift 2; if cd -- "$dir"; then "$@"; fi; exec "$shell"';

/** The lists of folders an AppImage's runtime puts its own folders in. */
const APPIMAGE_LISTS = ['PATH', 'LD_LIBRARY_PATH', 'XDG_DATA_DIRS', 'GSETTINGS_SCHEMA_DIR'];

/** The variables an AppImage's runtime sets for its own program. */
const APPIMAGE_OWN = ['APPDIR', 'APPIMAGE', 'ARGV0', 'OWD'];

/** This process's environment as a terminal app takes it: under an
 *  AppImage, without the image's folders and variables, which would
 *  load the image's libraries into the terminal. */
function terminalEnvironment(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  const image = env.APPDIR;
  if (!image) return env;
  for (const name of APPIMAGE_LISTS) {
    const kept = (env[name] ?? '')
      .split(delimiter)
      .filter((folder) => folder && folder !== image && !folder.startsWith(`${image}/`));
    if (kept.length > 0) env[name] = kept.join(delimiter);
    else delete env[name];
  }
  for (const name of APPIMAGE_OWN) delete env[name];
  return env;
}

/** A program on a `PATH` by its name; null where none is. */
function onPath(name: string, path: string | undefined): string | null {
  for (const folder of (path ?? '').split(delimiter)) {
    if (!folder) continue;
    const program = join(folder, name);
    try {
      accessSync(program, constants.X_OK);
      return program;
    } catch {
      continue;
    }
  }
  return null;
}

/** The first terminal app found on a `PATH`, with its program's path. */
function terminal(path: string | undefined): { path: string; before: string[] } | null {
  const sessions = (process.env.XDG_CURRENT_DESKTOP ?? '').toLowerCase().split(':');
  const shipped = sessions.flatMap((session) => SHIPPED[session] ?? []);
  for (const candidate of [...STANDARD, ...shipped]) {
    const program = onPath(candidate.name, path);
    if (program) return { path: program, before: candidate.before };
  }
  return null;
}

export async function openTerminal(launch: TerminalLaunch): Promise<TerminalRefusal | null> {
  const env = terminalEnvironment();
  const found = terminal(env.PATH);
  const shell = userInfo().shell;
  if (!found) {
    return {
      reason: `No terminal app was found on this device. ${IN_A_TERMINAL}`,
      command: posixCommand(launch),
    };
  }
  if (!shell) {
    return {
      reason: `This account has no login shell. ${IN_A_TERMINAL}`,
      command: posixCommand(launch),
    };
  }
  const variables = Object.entries(launch.env).map(([name, value]) => `${name}=${value}`);
  const command = [
    '/bin/sh',
    '-c',
    SCRIPT,
    'sh',
    launch.cwd,
    shell,
    'env',
    ...variables,
    launch.program,
    ...launch.args,
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(found.path, [...found.before, ...command], {
      cwd: launch.cwd,
      env,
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
