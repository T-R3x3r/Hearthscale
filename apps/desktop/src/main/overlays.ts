/**
 * The apps' notes over other programs: one window to each app's note, on
 * top of every other window, which never takes the focus or a place in
 * the taskbar. It sits by the pointer, at the top or the bottom of the
 * screen the pointer is on, or by the tray; where the system gives no
 * tray bounds, at the top right of that screen. A press on the note, the
 * app or its own clock hides it. The note carries the app's name, which
 * the platform sets, and every note stays out of sight while the cover
 * holds (`cover.ts`), so no note lies over a request.
 */
import { join } from 'node:path';
import {
  BrowserWindow,
  ipcMain,
  screen,
  type IpcMainEvent,
  type Point,
  type Rectangle,
  type Size,
} from 'electron';
import type { ViewAppearance } from '@hearthscale/contract';
import type { ShownNote } from '../preload/overlay.ts';
import { TIMER_MOST_MS } from '../shared/capture.ts';

/** The note window's width, in CSS pixels, and its gap to the pointer. */
const WIDTH = 360;
const POINTER_GAP = 12;

type Place = 'cursor' | 'top' | 'bottom' | 'tray';

interface Shown {
  window: BrowserWindow;
  note: ShownNote;
  place: Place;
  /** Whether the page listens for its note. */
  ready: boolean;
  /** Whether the window was placed at the note's height. */
  placed: boolean;
  hide: ReturnType<typeof setTimeout> | null;
}

/** The top left corner of a window of a size at its place, inside the
 *  work area of the screen the place is on: past `pointer`, at the top or
 *  the bottom of the pointer's screen, or by the tray icon. */
export function corner(
  place: Place,
  size: Size,
  tray: Rectangle | null,
  pointer: Point,
): { x: number; y: number } {
  const { width, height } = size;
  const at = place === 'tray' && tray ? { x: tray.x, y: tray.y } : pointer;
  const area = screen.getDisplayNearestPoint(at).workArea;
  const inside = (x: number, y: number) => ({
    x: Math.round(Math.min(Math.max(x, area.x), area.x + area.width - width)),
    y: Math.round(Math.min(Math.max(y, area.y), area.y + area.height - height)),
  });
  const middle = area.x + (area.width - width) / 2;
  switch (place) {
    case 'cursor':
      return inside(pointer.x + POINTER_GAP, pointer.y + POINTER_GAP);
    case 'top':
      return inside(middle, area.y);
    case 'bottom':
      return inside(middle, area.y + area.height - height);
    case 'tray':
      return tray
        ? inside(
            tray.x + tray.width - width,
            tray.y < area.y + area.height / 2 ? tray.y + tray.height : tray.y - height,
          )
        : inside(area.x + area.width - width, area.y);
  }
}

export class Overlays {
  private readonly shown = new Map<string, Shown>();
  private appearance: ViewAppearance | null = null;
  /** Whether the cover holds. */
  private covered = false;

  constructor(private readonly trayBounds: () => Rectangle | null) {
    ipcMain.on('hs:overlay:ready', (event: IpcMainEvent) => {
      const shown = this.of(event);
      if (!shown) return;
      shown.ready = true;
      shown.window.webContents.send('hs:overlay:note', shown.note);
    });
    ipcMain.on('hs:overlay:fit', (event: IpcMainEvent, height: unknown) => {
      const shown = this.of(event);
      if (!shown || typeof height !== 'number' || !(height > 0)) return;
      this.place(shown, Math.ceil(height));
      shown.placed = true;
      if (!this.covered && !shown.window.isVisible()) shown.window.showInactive();
    });
    ipcMain.on('hs:overlay:dismiss', (event: IpcMainEvent) => {
      const app = [...this.shown].find(([, s]) => s.window.webContents === event.sender)?.[0];
      if (app) this.hide(app);
    });
  }

  private place(shown: Shown, height: number): void {
    const size = { width: WIDTH, height };
    const { x, y } = corner(shown.place, size, this.trayBounds(), screen.getCursorScreenPoint());
    shown.window.setBounds({ x, y, width: WIDTH, height });
  }

  private of(event: IpcMainEvent): Shown | undefined {
    return [...this.shown.values()].find((s) => s.window.webContents === event.sender);
  }

  /** The look the window wears, which each note shown from now on wears. */
  wear(appearance: ViewAppearance): void {
    this.appearance = appearance;
  }

  /** Hides every note while the cover holds, and shows them again once it
   *  ends. */
  cover(covered: boolean): void {
    this.covered = covered;
    for (const shown of this.shown.values()) {
      if (covered) shown.window.hide();
      else if (shown.placed) shown.window.showInactive();
    }
  }

  /** Shows an app's note in place of its last. */
  show(app: string, args: Record<string, unknown>): void {
    if (typeof args.text !== 'string') throw new Error('"text" is a string');
    if (typeof args.appName !== 'string') throw new Error('"appName" is a string');
    if (typeof args.hideAfter === 'number' && args.hideAfter > TIMER_MOST_MS) {
      throw new Error(`"hideAfter" is at most ${TIMER_MOST_MS} milliseconds`);
    }
    const note: ShownNote = {
      app: args.appName,
      text: args.text,
      ...(typeof args.title === 'string' && { title: args.title }),
      appearance: this.appearance,
    };
    const place: Place =
      args.at === 'top' || args.at === 'bottom' || args.at === 'tray' ? args.at : 'cursor';
    let shown = this.shown.get(app);
    if (shown) {
      if (shown.hide) clearTimeout(shown.hide);
      Object.assign(shown, { note, place });
    } else {
      shown = { window: this.open(), note, place, ready: false, placed: false, hide: null };
      this.shown.set(app, shown);
    }
    shown.hide =
      typeof args.hideAfter === 'number' ? setTimeout(() => this.hide(app), args.hideAfter) : null;
    if (shown.window.isVisible()) this.place(shown, shown.window.getBounds().height);
    if (shown.ready) shown.window.webContents.send('hs:overlay:note', note);
  }

  hide(app: string): void {
    const shown = this.shown.get(app);
    if (!shown) return;
    this.shown.delete(app);
    if (shown.hide) clearTimeout(shown.hide);
    if (!shown.window.isDestroyed()) shown.window.destroy();
  }

  hideAll(): void {
    for (const app of [...this.shown.keys()]) this.hide(app);
  }

  private open(): BrowserWindow {
    const window = new BrowserWindow({
      show: false,
      width: WIDTH,
      height: 1,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
      webPreferences: {
        preload: join(import.meta.dirname, '../preload/overlay.cjs'),
        sandbox: true,
      },
    });
    window.setAlwaysOnTop(true, 'screen-saver');
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const dev = process.env.ELECTRON_RENDERER_URL;
    const loaded = dev
      ? window.loadURL(`${dev}/overlay.html`)
      : window.loadFile(join(import.meta.dirname, '../renderer/overlay.html'));
    loaded.catch((e: unknown) => {
      if (!window.isDestroyed()) console.error('overlays: the note page did not load', e);
    });
    return window;
  }
}
