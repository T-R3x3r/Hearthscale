/**
 * Other programs on Windows. The window in front and its title are read
 * here, through koffi, and every key goes through the native helper, which
 * holds the thread a paste's read receipts need. The selected text is not
 * read.
 */
import { createRequire } from 'node:module';
import { basename } from 'node:path';
import { clipboard } from 'electron';
import type * as Koffi from 'koffi';
import type { Helper } from '../../helper.ts';
import type { Desktop } from '../platform.ts';
import { windowProcess } from './window-process.ts';

/** The most UTF-16 units of a window's title that are read. */
const TITLE_UNITS = 1024;

export function windowsDesktop(helper: Helper): Desktop {
  const koffi = createRequire(import.meta.url)('koffi') as typeof Koffi;
  const user32 = koffi.load('user32.dll');
  const foreground = user32.func('intptr __stdcall GetForegroundWindow()');
  const titleOf = user32.func('int __stdcall GetWindowTextW(intptr window, void *text, int size)');
  const frontWindow = (): number | null => {
    const window = Number(foreground());
    return window === 0 ? null : window;
  };
  const handle = (front: string | null): number => {
    if (front === null) throw new Error('No window is in front to type into.');
    return Number(front);
  };
  return {
    frontReason: null,
    selectionReason: 'Reading the selected text is not built for Windows yet.',
    typingReason: null,
    aroundReason: null,
    front() {
      const window = frontWindow();
      if (window === null) return {};
      const name = Buffer.alloc(TITLE_UNITS * 2);
      const units = titleOf(window, name, TITLE_UNITS) as number;
      const title = name.toString('utf16le', 0, units * 2);
      const path = windowProcess(window)?.path;
      return { ...(path && { program: basename(path) }), ...(title && { window: title }) };
    },
    frontId() {
      const window = frontWindow();
      return window === null ? null : String(window);
    },
    frontProcess() {
      const window = frontWindow();
      return window === null ? null : windowProcess(window);
    },
    windowProcess,
    type: async (text, front, signal) => helper.typeText(text, handle(front), signal),
    press: async ({ modifiers, key }, front) => helper.press(modifiers, key, handle(front)),
    around: () => helper.around(),
    texts: () => Promise.resolve({ selection: '', clipboard: clipboard.readText() }),
    paste: async (text, front) => helper.paste(text, handle(front)),
  };
}
