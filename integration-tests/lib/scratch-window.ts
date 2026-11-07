/**
 * A window of another program for a test to type into, on Windows: one text
 * box in a program of its own, `scratch-window.ps1`, driven over its standard
 * streams. It also presses keys with no mark, as a keyboard or a remapper does,
 * so a test can hold a key without a person. Keys go to the system, so a run
 * asks that nobody uses the keyboard meanwhile.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { exited } from './attach.ts';
import { endTree } from './repo.ts';
import { until } from './extensions.ts';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'scratch-window.ps1');

/** A key as Windows names it, and the scan code it sends. */
export interface Key {
  vk: number;
  scan?: number;
  extended?: boolean;
}

export const LEFT_CONTROL: Key = { vk: 0xa2, scan: 0x1d };
export const RIGHT_CONTROL: Key = { vk: 0xa3, scan: 0x1d, extended: true };
export const RIGHT_ALT: Key = { vk: 0xa5, scan: 0x38, extended: true };
export const LEFT_SHIFT: Key = { vk: 0xa0, scan: 0x2a };
export const ALT: Key = { vk: 0xa4, scan: 0x38 };
export const SPACE: Key = { vk: 0x20, scan: 0x39 };
export const ESCAPE: Key = { vk: 0x1b, scan: 0x01 };
export const F20: Key = { vk: 0x83, scan: 0x6b };
export const F24: Key = { vk: 0x87, scan: 0x76 };
export const KEY_Q: Key = { vk: 0x51, scan: 0x10 };

export interface ScratchWindow {
  /** The window's handle, which the helper's requests name. */
  window: number;
  /** What the box holds now. */
  text(): string;
  /** The virtual keys the window heard go down, oldest first. */
  keys: number[];
  /** Brings the window to the front, and the focus into the box. */
  front(): Promise<void>;
  /** Holds the clipboard open for a time once it next changes, as a program that
   *  listens to the clipboard does. */
  holdOnChange(milliseconds: number): Promise<void>;
  /** Brings another program's window to the front. */
  giveFront(other: number): Promise<void>;
  /** Presses or lets go of a key on the system. */
  key(key: Key, up: boolean): Promise<void>;
  /** Presses or lets go of the middle button (3) or a side button (4, 5). */
  mouse(button: 3 | 4 | 5, up: boolean): Promise<void>;
  /** Moves the pointer on the screen; answers where it was. */
  point(x: number, y: number): Promise<{ x: number; y: number }>;
  /** Where the middle of the window is on the screen. */
  middle(): Promise<{ x: number; y: number }>;
  /** Puts text and a format of the test's own on the clipboard. */
  copy(text: string): Promise<void>;
  /** Puts text on the clipboard the next time the box changes. */
  copyOnChange(text: string): Promise<void>;
  /** Puts text on the clipboard the next time the clipboard changes, as a
   *  program that takes it does. */
  copyOnClipboard(text: string): Promise<void>;
  /** What the clipboard holds now. */
  clipboard(): Promise<{ text: string; custom: string | null }>;
  clear(): Promise<void>;
  readOnly(on: boolean): Promise<void>;
  /** Waits until the box holds this text. */
  holds(text: string): Promise<void>;
  /** Waits until the box holds some text. */
  changed(): Promise<void>;
  close(): Promise<void>;
}

/** Opens a window with one field that gives its text to UI Automation, with the
 *  given stretch selected; answers its handle, and how to end it. */
export async function openTextField(field: {
  text: string;
  start: number;
  length: number;
  password?: boolean;
}): Promise<{ window: number; close(): Promise<void> }> {
  const child = spawn(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-STA',
      '-File',
      join(dirname(fileURLToPath(import.meta.url)), 'text-field.ps1'),
      '-Text',
      field.text,
      '-Start',
      String(field.start),
      '-Length',
      String(field.length),
      ...(field.password ? ['-Password'] : []),
    ],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );
  const window = await new Promise<number>((resolve) =>
    createInterface({ input: child.stdout! }).once('line', (line) => resolve(Number(line))),
  );
  return {
    window,
    close: async () => {
      await endTree(child);
    },
  };
}

/** Opens a window of its own program, not yet in front. */
export async function openScratchWindow(): Promise<ScratchWindow> {
  const child: ChildProcess = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA', '-File', SCRIPT],
    { stdio: ['pipe', 'pipe', 'inherit'] },
  );
  const answers = new Map<number, (line: Record<string, unknown>) => void>();
  const keys: number[] = [];
  let text = '';
  let window = 0;
  createInterface({ input: child.stdout! }).on('line', (said) => {
    const line = JSON.parse(said) as Record<string, unknown>;
    if (typeof line.text === 'string' && line.id === undefined) text = line.text;
    else if (typeof line.key === 'number') keys.push(line.key);
    else if (typeof line.window === 'number') window = line.window;
    else if (typeof line.id === 'number') answers.get(line.id)?.(line);
  });
  const ended = new Promise<never>((_, refuse) =>
    child.once('exit', (code) => refuse(new Error(`the scratch window ended with ${code}`))),
  );
  ended.catch(() => {});
  let next = 1;
  const ask = (action: string, fields: Record<string, unknown> = {}) =>
    Promise.race([
      ended,
      new Promise<Record<string, unknown>>((resolve) => {
        const id = next++;
        answers.set(id, resolve);
        child.stdin!.write(`${JSON.stringify({ id, do: action, ...fields })}\n`);
      }),
    ]);
  await until('the scratch window to show', async () => window !== 0, 60_000);
  return {
    window,
    text: () => text,
    keys,
    holdOnChange: async (milliseconds) => {
      await ask('hold-on-change', { milliseconds });
    },
    front: async () => {
      const { front } = await ask('front');
      if (front !== window) throw new Error('the scratch window did not come to the front');
    },
    giveFront: async (other) => {
      const { front } = await ask('give-front', { window: other });
      if (front !== other) throw new Error('the other window did not come to the front');
    },
    key: async ({ vk, scan = 0, extended = false }, up) => {
      await ask('key', { vk, scan, extended, up });
    },
    mouse: async (button, up) => {
      await ask('mouse', { button, up });
    },
    point: async (x, y) => {
      const was = await ask('point', { x, y });
      return { x: was.x as number, y: was.y as number };
    },
    middle: async () => {
      const place = await ask('middle');
      return { x: place.x as number, y: place.y as number };
    },
    copy: async (copied) => {
      await ask('copy', { text: copied });
    },
    copyOnChange: async (copied) => {
      await ask('copy-on-change', { text: copied });
    },
    copyOnClipboard: async (copied) => {
      await ask('copy-on-clipboard', { text: copied });
    },
    clipboard: async () => {
      const held = await ask('clipboard');
      return { text: String(held.text), custom: (held.custom as string | null) ?? null };
    },
    clear: async () => {
      await ask('clear');
      text = '';
    },
    readOnly: async (on) => {
      await ask('read-only', { on });
    },
    holds: async (wanted) => {
      await until(`the box to hold ${JSON.stringify(wanted)}`, async () => text === wanted, 20_000).catch(
        () => {
          throw new Error(`the box holds ${JSON.stringify(text)}, not ${JSON.stringify(wanted)}`);
        },
      );
    },
    changed: async () => {
      await until('the box to change', async () => text !== '', 20_000);
    },
    close: async () => {
      child.stdin!.end();
      await exited(child, 10_000).catch(() => endTree(child));
    },
  };
}
