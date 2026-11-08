/**
 * Pasting on Linux: the text goes on both selections, and Shift+Insert asks the
 * program for it. These keys follow no keyboard layout and work in terminals, where
 * Ctrl+V does not, and some programs read the one selection and some the other.
 * What the selections held comes back after, unless something else has changed them.
 */
import { clipboard, type NativeImage } from 'electron';
import type { Combination } from '../platform.ts';

/** What the selections hold. */
export interface Selections {
  text: string;
  html: string;
  rtf: string;
  image: NativeImage;
  primary: string;
}

let last: Promise<unknown> = Promise.resolve();

/** Runs one action after the one before it. A second paste that came within the first
 *  one's wait would read the first text as what the clipboard held. */
export function inTurn<T>(action: () => Promise<T>): Promise<T> {
  const mine = last.then(action);
  last = mine.catch(() => {});
  return mine;
}

/** The selections as this client sees them through X11. */
export function selectionsThroughX11(): Promise<Selections> {
  return Promise.resolve({
    text: clipboard.readText(),
    html: clipboard.readHTML(),
    rtf: clipboard.readRTF(),
    image: clipboard.readImage(),
    primary: clipboard.readText('selection'),
  });
}

/** How long a program has to read the text before it goes. A program on Wayland
 *  reads it through the compositor. */
const READ_MS = 1000;

/** Pastes the text, after `read` answers what the selections hold; a read that fails
 *  pastes nothing. A read after the paste that fails names no other change, so the
 *  selections come back. */
export async function pasteWithKeys(
  text: string,
  press: (combination: Combination) => Promise<void>,
  read: () => Promise<Selections>,
): Promise<void> {
  const held = await read();
  clipboard.writeText(text);
  clipboard.writeText(text, 'selection');
  try {
    await press({ modifiers: ['shift'], key: 'insert' });
    await new Promise((done) => setTimeout(done, READ_MS));
  } finally {
    const now = await read().catch(() => null);
    if (!now || now.text === text) {
      clipboard.clear();
      clipboard.write({
        ...(held.text && { text: held.text }),
        ...(held.html && { html: held.html }),
        ...(held.rtf && { rtf: held.rtf }),
        ...(!held.image.isEmpty() && { image: held.image }),
      });
    }
    if (!now || now.primary === text) clipboard.writeText(held.primary, 'selection');
  }
}
