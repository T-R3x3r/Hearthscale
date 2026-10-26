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
  /** The program in front and the title of its window, as far as known. */
  front(): { program?: string; window?: string };
  /** The window in front, by a name no other window has while it lives;
   *  null where none can be named. */
  frontId(): string | null;
  /** Types text into the focused field of the program in front, one key
   *  after another until the signal aborts. */
  type(text: string, signal: AbortSignal): Promise<void>;
  /** Presses one combination of keys. */
  press(combination: Combination): Promise<void>;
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

/** The client's per-OS paths, its start at sign-in and its reach into
 *  other programs, one implementation per operating system. */
export interface Platform {
  /** The client's folder, `Hearthscale/desktop` in the OS's per-user
   *  app-data location; the shared folder sits beside it. */
  dataDir(): string;
  /** Whether the OS opens the client when the person signs in. */
  opensAtLogin(): Promise<boolean>;
  /** Registers the client's start at sign-in, or removes it. */
  setOpensAtLogin(on: boolean): Promise<void>;
  /** Writes a registered start at sign-in again for the program that runs
   *  now, where the OS's entry names a path that an update changes. */
  renewLoginEntry(): Promise<void>;
  /** Whether this process is the OS's start at sign-in. */
  startedAtLogin(): boolean;
  /** Other programs, opened at the first call. */
  desktop(): Desktop;
}

export async function loadPlatform(): Promise<Platform> {
  switch (process.platform) {
    case 'win32':
      return (await import('./windows/index.ts')).platform;
    case 'darwin':
      return (await import('./macos/index.ts')).platform;
    default:
      return (await import('./linux/index.ts')).platform;
  }
}
