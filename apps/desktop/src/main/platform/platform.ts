import type { ChildProcess } from 'node:child_process';
import { clipboard, type BrowserWindow } from 'electron';
import type { SystemEvent } from '@hearthscale/contract';
import type { Helper, TextAround } from '../helper.ts';

/** The argument the OS's start at sign-in carries, so the client knows
 *  such a start from one the person made. */
export const LOGIN_ARG = '--login';

/** Other programs on the computer, as far as the OS lets the client read
 *  them and type into them. */
export interface Desktop {
  /** Why the program in front cannot be read here; null where it can. */
  readonly frontReason: string | null;
  /** Why the selected text cannot be read here; null where it can. */
  readonly selectionReason: string | null;
  /** Why no other program can be typed into here; null where it can. */
  readonly typingReason: string | null;
  /** Why the text around the cursor in another program cannot be read here;
   *  null where it can. */
  readonly aroundReason: string | null;
  /** The program in front and the title of its window, as far as known. */
  front(): { program?: string; window?: string };
  /** The window in front, by a name no other window has while it lives;
   *  null where none can be named. */
  frontId(): string | null;
  /** The process of the window in front and the path of its program, as
   *  far as known; null where the window names no process. */
  frontProcess(): { pid: number; path: string | null } | null;
  /** Types text into the focused field of the window `front`, as
   *  `frontId` names it, one key after another; it stops before a key
   *  once another window is in front or the signal aborts. */
  type(text: string, front: string | null, signal: AbortSignal): Promise<void>;
  /** Presses one combination of keys. */
  press(combination: Combination, front: string | null): Promise<void>;
  /** The text around the cursor of the focused field in the window in front,
   *  where its program tells it. */
  around(): Promise<TextAround | null>;
  /** The text of the selection and of the clipboard, as far as this client
   *  can read them. */
  texts(): Promise<{ selection: string; clipboard: string }>;
  /** Pastes text into the window `front` through the clipboard, and puts
   *  back what the clipboard held. */
  paste(text: string, front: string | null): Promise<void>;
  /** The process that shows a window, by the native id its capture
   *  source names (`window:<id>:0`), and the path of its program, as far
   *  as known; null where the window names no process. */
  windowProcess(window: number): { pid: number; path: string | null } | null;
}

/** A program the client starts for the person in a terminal app: the
 *  folder it runs in, the program by its full path with its arguments,
 *  and the variables it reads. */
export interface TerminalLaunch {
  cwd: string;
  program: string;
  args: string[];
  env: Record<string, string>;
}

/** Why no terminal app opened and where to run the program by hand, in
 *  words, and the command line that runs it there. */
export interface TerminalRefusal {
  reason: string;
  command: string;
}

/** Where a POSIX command line runs by hand, in words. */
export const IN_A_TERMINAL = 'Run this command in a terminal app.';

/** A launch as one line of a POSIX shell: every word in single quotes, a
 *  quote inside one as `'\''`. */
export function posixCommand(launch: TerminalLaunch): string {
  const quoted = (word: string) => `'${word.replaceAll("'", "'\\''")}'`;
  const env = Object.entries(launch.env).map(([name, value]) => `${name}=${quoted(value)}`);
  const run = [...env, ...[launch.program, ...launch.args].map(quoted)].join(' ');
  return `cd ${quoted(launch.cwd)} && ${run}`;
}

/** A BCP 47 locale with the first day of the week and the hour cycle the
 *  system's settings state, where they state them. */
export function regionTag(locale: string, firstDay?: string, hourCycle?: string): string {
  const keys = [...(firstDay ? [`fw-${firstDay}`] : []), ...(hourCycle ? [`hc-${hourCycle}`] : [])];
  return keys.length > 0 ? `${locale}-u-${keys.join('-')}` : locale;
}

/** Why the text around the cursor in another program is not read on a system
 *  with no reader of it. */
export const AROUND_UNBUILT =
  'Reading the text around the cursor in other programs is not built for this system yet.';

/** A desktop whose other programs cannot be reached, each part refused
 *  with its reason. */
export function unreachableDesktop(reasons: {
  front: string;
  selection: string | null;
  typing: string;
}): Desktop {
  return {
    frontReason: reasons.front,
    selectionReason: reasons.selection,
    typingReason: reasons.typing,
    aroundReason: AROUND_UNBUILT,
    front: () => ({}),
    frontId: () => null,
    frontProcess: () => null,
    type: () => Promise.reject(new Error(reasons.typing)),
    press: () => Promise.reject(new Error(reasons.typing)),
    around: () => Promise.resolve(null),
    texts: () => Promise.resolve({ selection: '', clipboard: clipboard.readText() }),
    paste: () => Promise.reject(new Error(reasons.typing)),
    windowProcess: () => null,
  };
}

/** The desktop of an OS where neither the program in front, the selected
 *  text nor typing into another program is built. */
export function unbuiltDesktop(os: string): Desktop {
  return unreachableDesktop({
    front: `Reading the program in front is not built for ${os} yet.`,
    selection: `Reading the selected text is not built for ${os} yet.`,
    typing: `Typing into other apps is not built for ${os} yet.`,
  });
}

/** The keys a combination names by word; any other key is one
 *  character. */
export const KEY_NAMES = [
  'enter',
  'tab',
  'escape',
  'backspace',
  'delete',
  'insert',
  'space',
  'up',
  'down',
  'left',
  'right',
  'home',
  'end',
  'pageup',
  'pagedown',
  'f1',
  'f2',
  'f3',
  'f4',
  'f5',
  'f6',
  'f7',
  'f8',
  'f9',
  'f10',
  'f11',
  'f12',
] as const;

export type KeyName = (typeof KEY_NAMES)[number];

export const MODIFIER_NAMES = ['ctrl', 'shift', 'alt', 'meta'] as const;

/** A key with the modifiers held while it is pressed. */
export interface Combination {
  modifiers: (typeof MODIFIER_NAMES)[number][];
  /** A named key or one character. */
  key: KeyName | string;
}

/** A sense of the computer whose reach the OS decides. */
export type Sense =
  | 'microphone'
  | 'system-sound'
  | 'program-sound'
  | 'screen'
  | 'window'
  | 'camera'
  | 'overlay'
  | 'controller'
  | 'media-keys';

/** How the window's caption buttons are drawn: by the page over the
 *  system's overlay, which keeps the pointer (`page`); by the overlay in
 *  the caption ink (`system`); or as the system's own buttons on the left
 *  (`traffic-lights`). */
type Caption = 'page' | 'system' | 'traffic-lights';

/** What differs per operating system, one implementation for each. */
export interface Platform {
  /** The OS family, as the usage events name it. */
  readonly os: 'windows' | 'macos' | 'linux';
  /** The one Hearthscale folder in the OS's per-user app-data location,
   *  which holds a folder for each program of the product. */
  productRoot(): string;
  /** A program's file name from its name. */
  programFile(name: string): string;
  /** The Server app's program, under the folder its bundler writes. */
  readonly serverProgram: string;
  /** The tray icon's file among the resources: the mark, or the mark with
   *  the red dot it carries while an app captures or acts. */
  trayIcon(sensing: boolean): string;
  /** Marks the window's own taskbar or dock icon while an app captures or
   *  acts, as the tray icon's dot does, from the files in `resources`;
   *  nothing where the system takes no such mark from a program. */
  markTaskbar(win: BrowserWindow, sensing: boolean, resources: string): void;
  readonly caption: Caption;
  /** Names the client to the OS for its notifications, by the id its
   *  installer registers. */
  nameForNotifications(appId: string): void;
  /** Whether the Server keeps its inference token in an owner-only file
   *  in its data root rather than in the keychain. */
  readonly serverTokenInFile: boolean;
  /** Whether a child is spawned `detached`, as the leader of its own
   *  process group, so `killTree` reaches everything it starts. */
  readonly childLeadsGroup: boolean;
  /** Ends a child and every process under it; resolves once the kill has
   *  been carried out. */
  killTree(child: ChildProcess): Promise<void>;
  /** A folder's face as the system's file manager draws it, as a picture
   *  address; null where the system answers none. */
  folderIcon(path: string): Promise<string | null>;
  /** The system's name for its release, in the form the Server's reports
   *  give it; null where the system states none. */
  systemVersion(): Promise<string | null>;
  /** The system's machine id, which the usage events' device id hashes;
   *  null where the system states none. */
  machineId(): Promise<string | null>;
  /** Gives a file the system's mark of a file from the internet, which the
   *  programs that open it read; nothing on a system the client marks no
   *  file on. */
  markFromInternet(file: string): Promise<void>;
  /** Why a sense is not available here; null where it is. */
  senseReason(sense: Sense): string | null;
  /** Why the client does not hear an event of the computer here; null
   *  where it does. */
  systemEventReason(event: SystemEvent): string | null;
  /** The battery's charge from 0 to 1; null where the computer has no
   *  battery or the system does not say its charge. */
  battery(): Promise<number | null>;
  /** The person's locale for dates and numbers, with the first day of the
   *  week and the hour cycle the system's settings state. */
  regionLocale(): string;
  /** Whether the OS opens the client when the person signs in. */
  opensAtLogin(): Promise<boolean>;
  /** Registers the client's start at sign-in, or removes it. */
  setOpensAtLogin(on: boolean): Promise<void>;
  /** Writes a registered start at sign-in again for the program that runs
   *  now, where the OS's entry names a path that an update changes. */
  renewLoginEntry(): Promise<void>;
  /** Whether this process is the OS's start at sign-in. */
  startedAtLogin(): boolean;
  /** Asks for a new start where Chromium needs a switch it reads only at its own
   *  start, and answers whether this process must end for it. */
  startsAgainForChromium(): boolean;
  /** Starts the client again, with the arguments it runs under, for when this
   *  process ends. */
  startAgain(): void;
  /** Whether every hotkey goes through the helper, for the system's own
   *  shortcuts do not reach this client. */
  hotkeysThroughHelper(): boolean;
  /** Why the helper cannot hear held keys here; null where it can. It asks the
   *  person first where the system needs a permission, and `again` lets it ask a
   *  person who refused. */
  heldKeysReason(again: boolean): Promise<string | null>;
  /** The system rule that lets the person's programs read the keyboard and
   *  send keys, where the system needs one; null elsewhere. */
  readonly keyboardRule: {
    installed(): boolean;
    /** Takes the rule out, as the person allows; throws with the commands
     *  that do it by hand where it cannot ask. */
    remove(): Promise<void>;
  } | null;
  /** Other programs, opened at the first call, through the native helper
   *  where the system needs it. */
  desktop(helper: Helper): Desktop;
  /** Opens the person's default terminal app on the launch's folder and
   *  runs the program there with its arguments and variables; once the
   *  program ends, a shell stays open in the folder: Windows PowerShell on
   *  Windows, the account's login shell elsewhere. Null once one opened,
   *  else why none opened, with the command line that runs the program by
   *  hand. */
  openTerminal(launch: TerminalLaunch): Promise<TerminalRefusal | null>;
}
