/**
 * The windows the apps' views show in outside the main window: an overlay
 * over the person's other programs, on top of every other window, which
 * never takes the focus and lets the pointer's presses through when its
 * app says so; and a popover at the tray icon, which the tray's menu opens
 * and which closes when it loses the focus or on Escape. The window page
 * opens each one with `window.open`, named `hs-view:<id>` once this
 * process knows what it opens, and draws the view's frame into it, so the
 * view is framed, held to its policy and bridged by the window page as in
 * a tab.
 *
 * A window takes the size its view reports, or the rectangle its anchor
 * names, within its limits and the work area of its screen. It shows once
 * its view has reported a size, since a page shown before its view loaded
 * stays hidden to its frames, which then never lay out; a view that
 * reports none within `SIZE_WAIT_MS` closes, and one that reports an
 * empty size hides until it reports another, which shows it at the pointer
 * and on the screen of that moment. An overlay is a use of the platform's from
 * its first size to an empty one, and again from its next size.
 *
 * While the cover holds, every overlay hides and every popover closes, so
 * none lies over a request or a sheet that asks the person. Every window
 * closes when the window page loads again and when its attachment to the
 * platform ends. The platform hears of each overlay that closes other than
 * at its own request.
 */
import {
  screen,
  type BrowserWindow,
  type BrowserWindowConstructorOptions,
  type Display,
  type HandlerDetails,
  type Point,
  type Rectangle,
  type Size,
  type WebContents,
  type WindowOpenHandlerResponse,
} from 'electron';
import type { Client } from '@hearthscale/client';
import type { OverlayAnchor, ScreenPlace } from '@hearthscale/contract';
import { covered } from './cover.ts';
import { corner } from './overlays.ts';
import { answer, hear } from './window-channels.ts';

/** The least and the most a view's window takes on each side, in screen
 *  points, and the width it starts at before its view reports a size. */
const LEAST = 48;
const MOST = 720;
const START_WIDTH = 360;

/** How long a view's window waits for its view's first size. */
const SIZE_WAIT_MS = 10_000;

/** The name the window page opens a view's window under. */
const FRAME_NAME = /^hs-view:([A-Za-z0-9-]{1,80})$/;

/** What a view's window holds: an app's view over other programs, with
 *  where it shows and whether presses pass through it; or a popover at the
 *  tray icon. */
export type ViewPlacement =
  { kind: 'overlay'; anchor: OverlayAnchor; clickThrough: boolean } | { kind: 'popover' };

/** A popover an app places, as the tray's menu names it. */
export interface PlacedPopover {
  app: string;
  appName: string;
  surface: string;
  title: string;
}

interface Held {
  placement: ViewPlacement;
  /** The pointer, and the screen it was on, as the view last came to show. */
  pointer: Point;
  display: Display;
  window: BrowserWindow | null;
  /** The size the view reported last, in the window's CSS pixels; null
   *  before its first. */
  size: Size | null;
  /** Whether the view's last size was empty, which hides the window. */
  empty: boolean;
  /** The close of a window whose view reports no size in time. */
  waiting: ReturnType<typeof setTimeout> | null;
  /** What the platform was told last of whether the view shows, on its way in
   *  order. */
  told: Promise<unknown>;
}

/** A place of a window of a size at an edge or a corner of a work area,
 *  `margin` points in from it. */
function atPlace(area: Rectangle, size: Size, place: ScreenPlace, margin: number): Point {
  const left = area.x + margin;
  const right = area.x + area.width - size.width - margin;
  const top = area.y + margin;
  const bottom = area.y + area.height - size.height - margin;
  const middleX = area.x + (area.width - size.width) / 2;
  const middleY = area.y + (area.height - size.height) / 2;
  switch (place) {
    case 'top':
      return { x: middleX, y: top };
    case 'bottom':
      return { x: middleX, y: bottom };
    case 'left':
      return { x: left, y: middleY };
    case 'right':
      return { x: right, y: middleY };
    case 'top-left':
      return { x: left, y: top };
    case 'top-right':
      return { x: right, y: top };
    case 'bottom-left':
      return { x: left, y: bottom };
    case 'bottom-right':
      return { x: right, y: bottom };
  }
}

/** A point kept so a box of a size lies inside an area. */
function inside(area: Rectangle, size: Size, at: Point): Point {
  return {
    x: Math.round(Math.min(Math.max(at.x, area.x), area.x + area.width - size.width)),
    y: Math.round(Math.min(Math.max(at.y, area.y), area.y + area.height - size.height)),
  };
}

/** A side within the limits and an area's side. */
function within(side: number, room: number): number {
  return Math.max(LEAST, Math.min(MOST, room, Math.round(side)));
}

/** A side a view reports: a number of zero or more; undefined for none. */
function sideOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

export class ViewWindows {
  private readonly held = new Map<string, Held>();

  constructor(
    private readonly options: {
      /** The main window, whose page opens and fills the views' windows. */
      shell: BrowserWindow;
      trayBounds: () => Rectangle | null;
      client: () => Client | null;
      /** Hears the popovers the apps place, for the tray's menu. */
      popovers: (placed: PlacedPopover[]) => void;
    },
  ) {
    answer('hs:view-windows:expect', (_event, id: unknown, placement: unknown) =>
      this.expect(id, placement),
    );
    hear('hs:view-windows:fit', (_event, id: unknown, size: unknown) => this.fit(id, size));
    hear('hs:view-windows:close', (_event, id: unknown, reason: unknown) => {
      if (typeof id === 'string') this.close(id, typeof reason === 'string' ? reason : null);
    });
    hear('hs:view-windows:popovers', (_event, placed: unknown) => {
      if (Array.isArray(placed)) options.popovers(placed as PlacedPopover[]);
    });
    const contents = options.shell.webContents;
    contents.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) {
        this.closeAll('the Hearthscale window loaded again');
      }
    });
    contents.on('render-process-gone', () => this.closeAll('the Hearthscale window stopped'));
  }

  /** Whether a page is one of these windows', whose views get what they
   *  get in the main window but devices. */
  hosts(contents: WebContents): boolean {
    return [...this.held.values()].some((held) => held.window?.webContents === contents);
  }

  /** Asks the window page to open an app's popover at the tray icon. */
  openPopover(app: string, surface: string): void {
    this.options.shell.webContents.send('hs:view-windows:popover', app, surface);
  }

  /** The window page is about to open a view's window: what it holds. */
  private expect(id: unknown, placement: unknown): void {
    if (typeof id !== 'string' || !FRAME_NAME.test(`hs-view:${id}`)) {
      throw new Error('a view window has an id of letters, digits and dashes');
    }
    if (this.held.has(id)) throw new Error('a view window of this id is open');
    const kind = (placement as { kind?: unknown } | null)?.kind;
    if (kind !== 'overlay' && kind !== 'popover') {
      throw new Error('a view window holds an overlay or a popover');
    }
    const pointer = screen.getCursorScreenPoint();
    this.held.set(id, {
      placement: placement as ViewPlacement,
      pointer,
      display: screen.getDisplayNearestPoint(pointer),
      window: null,
      size: null,
      empty: false,
      waiting: null,
      told: Promise.resolve(),
    });
  }

  /** The options of the window the window page opens for a view it said it
   *  would open; null for any other window it asks for. */
  opening(details: HandlerDetails): WindowOpenHandlerResponse | null {
    const id = FRAME_NAME.exec(details.frameName)?.[1];
    const held = id === undefined ? undefined : this.held.get(id);
    if (!held || held.window || details.url !== 'about:blank') return null;
    const popover = held.placement.kind === 'popover';
    const options: BrowserWindowConstructorOptions = {
      show: false,
      width: START_WIDTH,
      height: LEAST,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: popover,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
    };
    return { action: 'allow', overrideBrowserWindowOptions: options };
  }

  /** The window the window page opened for a view. */
  created(window: BrowserWindow, frameName: string): void {
    const id = FRAME_NAME.exec(frameName)?.[1];
    const held = id === undefined ? undefined : this.held.get(id);
    if (id === undefined || !held || held.window) {
      window.destroy();
      return;
    }
    held.window = window;
    held.waiting = setTimeout(
      () => this.close(id, `the view reported no size within ${SIZE_WAIT_MS / 1000} seconds`),
      SIZE_WAIT_MS,
    );
    window.on('closed', () => this.close(id, 'its window closed'));
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const { placement } = held;
    if (placement.kind === 'popover') {
      window.setAlwaysOnTop(true, 'pop-up-menu');
      window.on('blur', () => this.close(id, null));
      window.webContents.on('before-input-event', (_event, input) => {
        if (input.type === 'keyDown' && input.key === 'Escape') this.close(id, null);
      });
      return;
    }
    window.setAlwaysOnTop(true, 'screen-saver');
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    if (placement.clickThrough) window.setIgnoreMouseEvents(true);
  }

  /** The size a view reported, which its window takes. A side the report
   *  leaves out keeps the last one, or the start before the first; an
   *  empty side hides the window until another size comes. */
  private fit(id: unknown, size: unknown): void {
    if (typeof id !== 'string') return;
    const held = this.held.get(id);
    const window = held?.window;
    if (!held || !window || window.isDestroyed()) return;
    const { width, height } = (size ?? {}) as { width?: unknown; height?: unknown };
    const next = {
      width: sideOf(width) ?? held.size?.width ?? START_WIDTH,
      height: sideOf(height) ?? held.size?.height ?? LEAST,
    };
    const wasEmpty = held.empty;
    const wasShown = held.size !== null && !wasEmpty;
    held.size = next;
    held.empty = next.width === 0 || next.height === 0;
    if (held.waiting) clearTimeout(held.waiting);
    held.waiting = null;
    if (wasShown === held.empty) this.tellShown(id, held, !held.empty);
    if (held.empty) {
      window.hide();
      return;
    }
    if (wasEmpty) {
      held.pointer = screen.getCursorScreenPoint();
      held.display = screen.getDisplayNearestPoint(held.pointer);
    }
    window.setBounds(this.boundsOf(held, window.webContents.getZoomFactor()));
    if (!covered() && !window.isVisible()) this.show(held);
  }

  /** Tells the platform that an overlay came to show or went empty: it is a
   *  use only while it shows. */
  private tellShown(id: string, held: Held, shown: boolean): void {
    if (held.placement.kind !== 'overlay') return;
    held.told = held.told
      .then(() => this.options.client()?.sensors.overlayShown(id, { shown }))
      .catch(() => {});
  }

  private show(held: Held): void {
    const window = held.window;
    if (!window || window.isDestroyed()) return;
    if (held.placement.kind === 'popover') {
      window.show();
      window.focus();
    } else window.showInactive();
  }

  /** Where a view's window lies: its size within the limits and its
   *  screen's work area, at its anchor. */
  private boundsOf(held: Held, zoom: number): Rectangle {
    const { placement } = held;
    const anchor = placement.kind === 'overlay' ? placement.anchor : null;
    if (anchor?.at === 'rect') {
      const { x, y, width, height } = anchor;
      const area = screen.getDisplayMatching({ x, y, width, height }).workArea;
      const size = { width: within(width, area.width), height: within(height, area.height) };
      return { ...inside(area, size, { x, y }), ...size };
    }
    const tray = this.options.trayBounds();
    const area =
      anchor === null && tray
        ? screen.getDisplayNearestPoint({ x: tray.x, y: tray.y }).workArea
        : held.display.workArea;
    const reported = held.size ?? { width: START_WIDTH, height: LEAST };
    const size = {
      width: within(reported.width * zoom, area.width),
      height: within(reported.height * zoom, area.height),
    };
    if (anchor === null) return { ...corner('tray', size, tray, held.pointer), ...size };
    if (anchor.at === 'pointer') return { ...corner('cursor', size, null, held.pointer), ...size };
    const at = atPlace(area, size, anchor.place, anchor.margin ?? 0);
    return { ...inside(area, size, at), ...size };
  }

  /** Follows the cover: while it holds, every overlay hides and every
   *  popover closes; once it ends, each overlay that has a size shows
   *  again. */
  cover(on: boolean): void {
    for (const [id, held] of [...this.held]) {
      const window = held.window;
      if (!window || window.isDestroyed()) continue;
      if (on && held.placement.kind === 'popover') this.close(id, null);
      else if (on) window.hide();
      else if (held.size !== null && !held.empty && held.waiting === null) this.show(held);
    }
  }

  /** Closes a view's window. The platform hears why an overlay closed,
   *  unless it asked for the close itself, which leaves `reason` null;
   *  the window page lets go of its frame. */
  close(id: string, reason: string | null): void {
    const held = this.held.get(id);
    if (!held) return;
    this.held.delete(id);
    if (held.waiting) clearTimeout(held.waiting);
    if (held.window && !held.window.isDestroyed()) held.window.destroy();
    const { shell } = this.options;
    if (!shell.isDestroyed()) shell.webContents.send('hs:view-windows:gone', id);
    if (held.placement.kind === 'overlay' && reason !== null) {
      void this.options
        .client()
        ?.sensors.overlayClosed(id, { reason })
        .catch(() => {});
    }
  }

  /** Closes every view over other programs: the person stopped all
   *  sensors and actions. */
  closeOverlays(reason: string): void {
    for (const [id, held] of [...this.held]) {
      if (held.placement.kind === 'overlay') this.close(id, reason);
    }
  }

  /** Closes every view's window. */
  closeAll(reason: string): void {
    for (const id of [...this.held.keys()]) this.close(id, reason);
  }
}
