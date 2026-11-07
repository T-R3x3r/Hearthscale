/**
 * Other programs on a Wayland desktop. Wayland names no window in front and lets no
 * program read another, so an action goes to whichever window has the focus. Keys go
 * through the helper's virtual keyboard, by their place on the keyboard, so text goes
 * through the clipboard and never as keys. The client itself runs through XWayland,
 * and its own focus is the one thing it can tell.
 */
import { BrowserWindow, nativeImage } from 'electron';
import type { Helper } from '../../helper.ts';
import { AROUND_UNBUILT, type Combination, type Desktop } from '../platform.ts';
import type { InputAccess } from './input-access.ts';
import { pasteWithKeys, selectionsThroughX11, type Selections } from './paste.ts';

/** How long a program that holds a selection has to give it. */
const SELECTIONS_MS = 1000;

export function waylandDesktop(helper: Helper, access: InputAccess): Desktop {
  const press = async ({ modifiers, key }: Combination) => {
    const why = await access.ensure();
    if (why) throw new Error(why);
    await helper.press(modifiers, key, 0);
  };
  const selections = async (): Promise<Selections> => {
    const read = await Promise.race([
      helper.selections(),
      new Promise<null>((done) => setTimeout(() => done(null), SELECTIONS_MS)),
    ]);
    if (read === null) return selectionsThroughX11();
    const { text, html, rtf, png } = read.clipboard;
    return {
      text: text ?? '',
      html: html ?? '',
      rtf: rtf ?? '',
      image: png
        ? nativeImage.createFromBuffer(Buffer.from(png, 'base64'))
        : nativeImage.createEmpty(),
      primary: read.primary ?? '',
    };
  };
  const paste = (text: string) => pasteWithKeys(text, press, selections);
  return {
    frontReason: 'Wayland does not name the program in front.',
    selectionReason: null,
    get typingReason() {
      return access.reason();
    },
    aroundReason: AROUND_UNBUILT,
    front: () => ({}),
    frontId: () => null,
    frontProcess: () =>
      BrowserWindow.getFocusedWindow() ? { pid: process.pid, path: process.execPath } : null,
    type(text, _front, signal) {
      signal.throwIfAborted();
      return paste(text);
    },
    press,
    around: () => Promise.resolve(null),
    paste,
    windowProcess: () => null,
  };
}
