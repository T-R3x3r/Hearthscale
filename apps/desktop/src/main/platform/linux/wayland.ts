/**
 * Other programs on a Wayland desktop. Wayland names no window in front and lets no
 * program read another, so an action goes to whichever window has the focus. Keys go
 * through the helper's virtual keyboard, by their place on the keyboard, so text goes
 * through the clipboard and never as keys. The client and the Server run through
 * XWayland, which names the X11 window in front, so a window of Hearthscale's own is
 * told apart from the rest.
 */
import { BrowserWindow, nativeImage } from 'electron';
import type { Helper } from '../../helper.ts';
import { AROUND_UNBUILT, type Combination, type Desktop } from '../platform.ts';
import type { InputAccess } from './input-access.ts';
import { inTurn, pasteWithKeys, selectionsThroughX11, type Selections } from './paste.ts';
import { activeProcess } from './x11.ts';

/** How long a program that holds a selection has to give it, a large picture
 *  included. */
const SELECTIONS_MS = 5000;

const LATE = 'The program that holds the clipboard did not answer, so nothing was pasted.';

/** Only an X11 window can take a selection with no focus. */
const NO_XWAYLAND = 'Typing into other programs needs XWayland, which this desktop does not have.';

export function waylandDesktop(helper: Helper, access: InputAccess): Desktop {
  const active = activeProcess();
  const press = async ({ modifiers, key }: Combination) => {
    const why = await access.ensure();
    if (why) throw new Error(why);
    await helper.press(modifiers, key, 0);
  };
  const selections = async (): Promise<Selections> => {
    const read = await Promise.race([
      helper.selections(),
      new Promise<'late'>((done) => setTimeout(() => done('late'), SELECTIONS_MS)),
    ]);
    if (read === 'late') throw new Error(LATE);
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
  const paste = (text: string) => inTurn(() => pasteWithKeys(text, press, selections));
  return {
    frontReason: 'Wayland does not name the program in front.',
    selectionReason: null,
    get typingReason() {
      return process.env.DISPLAY ? access.reason() : NO_XWAYLAND;
    },
    aroundReason: AROUND_UNBUILT,
    front: () => ({}),
    frontId: () => null,
    frontProcess: () =>
      BrowserWindow.getFocusedWindow() ? { pid: process.pid, path: process.execPath } : active(),
    type(text, _front, signal) {
      signal.throwIfAborted();
      return paste(text);
    },
    press: (combination) => inTurn(() => press(combination)),
    around: () => Promise.resolve(null),
    paste,
    windowProcess: () => null,
  };
}
