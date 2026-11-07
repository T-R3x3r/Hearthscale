/**
 * A keyboard and mouse of the kernel's uinput, for a test on Linux: to the desktop
 * and to the helper it is one more device, so its keys go where a person's go. A run
 * asks that nobody uses the keyboard meanwhile. A window of another program takes
 * what a test types.
 */
import { spawn } from 'node:child_process';
import { accessSync, constants, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { until } from './extensions.ts';
import { requireFrom } from './repo.ts';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'uinput-keys.py');

/** The codes of the keys the tests press, as `linux/input-event-codes.h` names them. */
export const CODE = {
  ESCAPE: 1,
  A: 30,
  Q: 16,
  V: 47,
  LEFT_CONTROL: 29,
  LEFT_SHIFT: 42,
  LEFT_ALT: 56,
  SPACE: 57,
  RIGHT_CONTROL: 97,
  RIGHT_ALT: 100,
  F20: 190,
  F24: 194,
  MOUSE_SIDE: 0x113,
  MOUSE_EXTRA: 0x114,
} as const;

const can = (path: string, mode: number) => {
  try {
    accessSync(path, mode);
    return true;
  } catch {
    return false;
  }
};

/** Why this system cannot run the keys of a test; null where it can. */
export function noKeysReason(): string | null {
  if (process.platform !== 'linux') return 'these keys are Linux’s';
  if (!existsSync('/proc/bus/input/devices') || !existsSync('/dev/uinput')) {
    return 'this system has no input devices, as under WSL';
  }
  if (!can('/dev/uinput', constants.W_OK)) {
    return 'this session may not send keys: install the rule of `input-access.ts`';
  }
  const devices = readFileSync('/proc/bus/input/devices', 'utf8');
  const keyboards = [...devices.matchAll(/^H: Handlers=.*\bkbd\b.*(event\d+)/gm)];
  return keyboards.some(([, event]) => can(join('/dev/input', event!), constants.R_OK))
    ? null
    : 'this session may not read the keyboards: install the rule of `input-access.ts`';
}

export interface LinuxKeys {
  /** Makes a device of this name, and takes the desktop's time to find it. */
  plug(device: string): Promise<void>;
  /** Removes a device, whatever it holds down. */
  unplug(device: string): Promise<void>;
  down(code: number, device?: string): Promise<void>;
  up(code: number, device?: string): Promise<void>;
  /** The auto-repeat of a key held down, as the kernel sends it. */
  repeat(code: number, device?: string): Promise<void>;
  close(): Promise<void>;
}

/** Starts the device program with one keyboard and mouse. */
export async function openLinuxKeys(): Promise<LinuxKeys> {
  const child = spawn('python3', ['-I', SCRIPT], { stdio: ['pipe', 'pipe', 'inherit'] });
  const answers: (() => void)[] = [];
  createInterface({ input: child.stdout! }).on('line', () => answers.shift()?.());
  const say = (line: string) =>
    new Promise<void>((done) => {
      answers.push(done);
      child.stdin!.write(`${line}\n`);
    });
  const MAIN = 'hs-test-keys';
  const keys: LinuxKeys = {
    plug: (device) => say(`new ${device}`),
    unplug: (device) => say(`gone ${device}`),
    down: (code, device = MAIN) => say(`down ${device} ${code}`),
    up: (code, device = MAIN) => say(`up ${device} ${code}`),
    repeat: (code, device = MAIN) => say(`repeat ${device} ${code}`),
    close: async () => {
      child.stdin!.end();
      await new Promise((done) => child.once('exit', done));
    },
  };
  await keys.plug(MAIN);
  return keys;
}

/** A window of another program, as `linux-window.cjs` opens it. */
export interface LinuxWindow {
  /** What the box holds now. */
  text(): Promise<string>;
  clear(): Promise<void>;
  /** Waits until the window has the keyboard. */
  focused(): Promise<void>;
  /** Puts text on the clipboard, from this program. */
  copy(text: string): Promise<void>;
  /** Waits until the box holds this text. */
  holds(text: string): Promise<void>;
  close(): Promise<void>;
}

/** Opens the window with the Electron the desktop package installs. */
export async function openLinuxWindow(): Promise<LinuxWindow> {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(
    requireFrom('apps/desktop')('electron') as unknown as string,
    [join(dirname(fileURLToPath(import.meta.url)), 'linux-window.cjs')],
    { stdio: ['pipe', 'pipe', 'ignore'], env },
  );
  const answers = new Map<number, (value: unknown) => void>();
  let ready: () => void = () => {};
  const opened = new Promise<void>((done) => (ready = done));
  createInterface({ input: child.stdout! }).on('line', (line) => {
    if (!line.startsWith('hs-window ')) return;
    const said = JSON.parse(line.slice('hs-window '.length)) as {
      ready?: boolean;
      id?: number;
      value?: unknown;
    };
    if (said.ready) ready();
    else answers.get(said.id!)?.(said.value);
  });
  let next = 1;
  const act = <T>(name: string, args: Record<string, unknown> = {}) =>
    new Promise<T>((done) => {
      const id = next++;
      answers.set(id, done as (value: unknown) => void);
      child.stdin!.write(`${JSON.stringify({ id, act: name, ...args })}\n`);
    });
  await opened;
  return {
    text: () => act<string>('text'),
    clear: () => act<void>('clear'),
    focused: async () => {
      await until('the window to have the keyboard', () => act<boolean>('focused'), 10_000);
    },
    copy: (text) => act<void>('copy', { text }),
    holds: async (text) => {
      await until(
        `the box to hold ${text}`,
        async () => (await act<string>('text')) === text,
        10_000,
      );
    },
    close: async () => {
      const gone = new Promise((done) => child.once('exit', done));
      child.kill();
      await gone;
    },
  };
}
