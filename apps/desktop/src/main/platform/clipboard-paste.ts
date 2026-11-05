/**
 * Pasting through the clipboard where the system tells no one when a program
 * read it: the text goes on the clipboard, the paste keys go out, and after a
 * fixed wait the text, HTML, rich text and picture the clipboard held come
 * back.
 */
import { clipboard } from 'electron';
import type { Combination } from './platform.ts';

/** How long a paste leaves the text on the clipboard. */
const PASTE_SETTLE_MS = 250;

export async function pasteThroughClipboard(
  text: string,
  press: (combination: Combination) => Promise<void>,
): Promise<void> {
  const held = {
    text: clipboard.readText(),
    html: clipboard.readHTML(),
    rtf: clipboard.readRTF(),
    image: clipboard.readImage(),
  };
  clipboard.writeText(text);
  try {
    await press({ modifiers: ['ctrl'], key: 'v' });
    await new Promise((done) => setTimeout(done, PASTE_SETTLE_MS));
  } finally {
    clipboard.clear();
    clipboard.write({
      ...(held.text && { text: held.text }),
      ...(held.html && { html: held.html }),
      ...(held.rtf && { rtf: held.rtf }),
      ...(!held.image.isEmpty() && { image: held.image }),
    });
  }
}
