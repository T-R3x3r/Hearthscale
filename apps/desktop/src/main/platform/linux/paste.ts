/**
 * Pasting on Linux: the text goes on both selections, and Shift+Insert asks the
 * program for it. These keys follow no keyboard layout and work in terminals, where
 * Ctrl+V does not, and some programs read the one selection and some the other.
 * What the selections held comes back after, unless something else has changed them.
 */
import { clipboard } from 'electron';
import type { Combination } from '../platform.ts';

/** How long a program has to read the text before it goes. A program on Wayland
 *  reads it through the compositor. */
const READ_MS = 1000;

export async function pasteWithKeys(
  text: string,
  press: (combination: Combination) => Promise<void>,
): Promise<void> {
  const held = {
    text: clipboard.readText(),
    html: clipboard.readHTML(),
    rtf: clipboard.readRTF(),
    image: clipboard.readImage(),
  };
  const primary = clipboard.readText('selection');
  clipboard.writeText(text);
  clipboard.writeText(text, 'selection');
  try {
    await press({ modifiers: ['shift'], key: 'insert' });
    await new Promise((done) => setTimeout(done, READ_MS));
  } finally {
    if (clipboard.readText() === text) {
      clipboard.clear();
      clipboard.write({
        ...(held.text && { text: held.text }),
        ...(held.html && { html: held.html }),
        ...(held.rtf && { rtf: held.rtf }),
        ...(!held.image.isEmpty() && { image: held.image }),
      });
    }
    if (clipboard.readText('selection') === text) clipboard.writeText(primary, 'selection');
  }
}
