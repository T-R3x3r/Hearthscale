/**
 * An app's views over other programs, which its backend shows with
 * `ctx.overlay.view` and the client draws in windows of their own: a view
 * fills the rectangle its app names, or takes the size it reports at an
 * edge of the screen or beside the pointer, inside the work area and
 * from 48 to 720 points a side; its window is on top, never takes the
 * focus, and lets the pointer's presses through when its app says so,
 * which the window's extended style shows (no press is made). An app
 * shows at most eight at once. Every view hides while a card or a sheet
 * asks the person, and shows again after. A view there gets what its
 * manifest declares but no family of devices, so a device request from it
 * raises no card. A view that reports no size never shows and closes
 * after ten seconds, and one that asks to close is closed; the backend
 * hears why, and hears nothing of the closes it asked for itself. A view
 * that reports an empty size stays open and hidden past those ten seconds,
 * and once it reports a size it shows at the pointer of that moment. A view is
 * a use only while it shows.
 *
 * Every window is transparent, as the view draws nothing, and all but one
 * let presses through; the one that takes them stands at the middle of the
 * left edge of the screen for a moment.
 */
import { after, afterEach, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import { chatApp, linkApp, writeApp } from '../../lib/fixtures.ts';
import {
  launchDesktop,
  openSettings,
  permissionStates,
  requestDevice,
  until,
  viewFrame,
  visible,
  type Desktop,
} from '../../lib/desktop.ts';
import { logLines } from '../../lib/attach.ts';
import { requireFrom } from '../../lib/repo.ts';

let daemon: Daemon;
let desktop: Desktop;
let clientSurface: string;

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The primary screen's work area, where the rectangles lie. */
let area: Rect;

const tool = (name: string, properties: Record<string, unknown>) => ({
  name,
  title: name,
  description: `The ${name} of the app.`,
  input: { type: 'object', properties },
  mutating: false,
  outbound: false,
});

/** A backend that shows and closes its view over other programs on a
 *  call, and logs each close it hears. */
const BACKEND = `'use strict';
let ctx;
const attempt = async (fn) => {
  try {
    return { ok: (await fn()) ?? null };
  } catch (e) {
    return { error: e.message };
  }
};
module.exports = {
  activate(context) {
    ctx = context;
    ctx.overlay.on('closed', (closed) => void ctx.log('info', 'closed ' + JSON.stringify(closed)));
  },
  tools: {
    view: (input) => attempt(() => ctx.overlay.view('badge', input)),
    close: (input) => attempt(() => ctx.overlay.close(input.overlay)),
  },
};
`;

/** A view that reports the size its input names, asks to close when the
 *  input says so, and draws nothing. */
const BADGE = `import { App, PostMessageTransport } from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Badge', version: '1.0.0' }, {}, { autoResize: false });
window.report = (size) => app.sendSizeChanged(size);
app.ontoolinput = ({ arguments: input }) => {
  if (input?.size) void app.sendSizeChanged(input.size);
  if (input?.teardown) void app.requestTeardown();
};
await app.connect(new PostMessageTransport(window.parent, window.parent));
`;

before(async () => {
  ({ daemon } = await startWithModel());
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'lantern',
        name: 'Lantern',
        version: '1.0.0',
        description: 'Shows its view over other programs.',
        environment: { kind: 'process' },
        uses: ['desktop.overlay'],
        permissions: [
          'geolocation',
          { 'device.midi': {} },
          { 'device.hid': [{ vendorId: '1209' }] },
        ],
        surfaces: [
          {
            id: 'badge',
            kind: 'view',
            title: 'Badge',
            entry: 'views/badge.js',
            placements: ['overlay'],
          },
        ],
        tools: [
          tool('view', {
            anchor: { type: 'object' },
            clickThrough: { type: 'boolean' },
            input: { type: 'object' },
          }),
          tool('close', { overlay: { type: 'string' } }),
        ],
        capabilities: { tools: ['view', 'close'] },
      },
      { 'backend.js': BACKEND, 'views/badge.js': BADGE },
    ),
  );
  await chatApp(daemon, 'coder');
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
  clientSurface = await until(
    desktop.page,
    'the client’s attachment',
    async () =>
      (await daemon.client.hello()).attachments.find((a) => a.id !== daemon.surfaceId)?.id,
  );
  await until(desktop.page, 'the window to serve views over other programs', async () => {
    const { computers } = await daemon.client.sensors.get();
    const served = computers.find((c) => c.attachment === clientSurface);
    return served?.abilities.some((a) => a.sensor === 'desktop.overlay' && a.available);
  });
  area = await desktop.app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

/** The views a case opened and did not close. */
const opened = new Set<string>();

/** A case that failed with views open leaves none to the next. */
afterEach(async () => {
  if (!desktop.exited()) {
    for (const overlay of opened) if (await windowOf(overlay)) await close(overlay);
  }
  opened.clear();
});

// ---- Helpers ---------------------------------------------------------------

type Outcome = { ok?: unknown; error?: string };

/** One of the lantern's tools, called from the window. */
async function call(name: string, input: Record<string, unknown>): Promise<Outcome> {
  return (await daemon.client.capabilities.call('lantern', `lantern_${name}`, input))
    .structured as Outcome;
}

/** Shows the lantern's view; answers its id. */
async function show(
  anchor: Record<string, unknown>,
  input: Record<string, unknown>,
  clickThrough = true,
): Promise<string> {
  const shown = await call('view', { anchor, clickThrough, input });
  assert.equal(shown.error, undefined, `the view shows: ${shown.error}`);
  assert.equal(typeof shown.ok, 'string');
  opened.add(shown.ok as string);
  return shown.ok as string;
}

async function close(overlay: string): Promise<void> {
  opened.delete(overlay);
  assert.deepEqual(await call('close', { overlay }), { ok: true });
  await until(desktop.page, `the window of ${overlay} to close`, async () =>
    (await windowOf(overlay)) === null ? true : null,
  );
}

/** A view's window as the main process holds it, found by the name the
 *  window page opened it under; null when there is none. */
interface WindowFacts {
  bounds: Rect;
  /** The work area of the screen the window is on. */
  area: Rect;
  visible: boolean;
  focusable: boolean;
  focused: boolean;
  onTop: boolean;
  zoom: number;
  handle: number;
}

function windowOf(overlay: string): Promise<WindowFacts | null> {
  return desktop.app.evaluate(async ({ BrowserWindow, screen }, name) => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (w.isDestroyed()) continue;
      const own = await w.webContents.executeJavaScript('window.name').catch(() => '');
      if (own !== name) continue;
      const bounds = w.getBounds();
      // A window's handle is 8 bytes on Windows, and an X11 window's id of 4
      // bytes on Linux.
      const native = w.getNativeWindowHandle();
      return {
        bounds,
        area: screen.getDisplayMatching(bounds).workArea,
        visible: w.isVisible(),
        focusable: w.isFocusable(),
        focused: w.isFocused(),
        onTop: w.isAlwaysOnTop(),
        zoom: w.webContents.getZoomFactor(),
        handle: Number(native.length >= 8 ? native.readBigUInt64LE(0) : native.readUInt32LE(0)),
      };
    }
    return null;
  }, `hs-view:${overlay}`);
}

/** Waits until a view's window shows, or stays hidden, as asked. */
async function shown(overlay: string, on: boolean): Promise<WindowFacts> {
  try {
    return await until(
      desktop.page,
      `the window of ${overlay} to ${on ? 'show' : 'hide'}`,
      async () => {
        const facts = await windowOf(overlay);
        return facts && facts.visible === on ? facts : null;
      },
    );
  } catch (e) {
    const closed = heardCloses().find((c) => c.overlay === overlay);
    if (!closed) throw e;
    throw new Error(`${(e as Error).message}\nthe window closed: ${closed.reason}`);
  }
}

interface Koffi {
  load(library: string): { func(signature: string): (...args: unknown[]) => unknown };
  struct(name: string, fields: Record<string, string>): unknown;
  decode(pointer: unknown, type: unknown, count: number): { width: number; height: number }[];
}

let windowLong: ((handle: number, index: number) => unknown) | null = null;
let inputArea: ((window: number) => number) | null = null;

/** Whether the system passes the pointer's presses on a window through to
 *  the windows below it: on Windows its extended style holds
 *  `WS_EX_TRANSPARENT`, and on X11 its input shape, which Electron leaves
 *  one pixel, holds no more than one pixel. */
function passesPresses(handle: number): boolean {
  const koffi = requireFrom('apps/desktop')('koffi') as Koffi;
  if (process.platform === 'linux') {
    if (!inputArea) {
      const x11 = koffi.load('libX11.so.6');
      const display = x11.func('void *XOpenDisplay(const char *name)')(null);
      const free = x11.func('int XFree(void *data)');
      const rectangle = koffi.struct('XRectangle', {
        x: 'short',
        y: 'short',
        width: 'unsigned short',
        height: 'unsigned short',
      });
      const rectangles = koffi
        .load('libXext.so.6')
        .func(
          'void *XShapeGetRectangles(void *display, unsigned long window, int kind, _Out_ int *count, _Out_ int *ordering)',
        );
      const SHAPE_INPUT = 2;
      inputArea = (window) => {
        const count = [0];
        const list = rectangles(display, window, SHAPE_INPUT, count, [0]);
        const found = count[0]! > 0 ? koffi.decode(list, rectangle, count[0]!) : [];
        if (list) free(list);
        return found.reduce((sum, r) => sum + r.width * r.height, 0);
      };
    }
    return inputArea(handle) <= 1;
  }
  if (!windowLong) {
    windowLong = koffi
      .load('user32.dll')
      .func('intptr __stdcall GetWindowLongPtrW(intptr window, int index)');
  }
  const GWL_EXSTYLE = -20;
  const WS_EX_TRANSPARENT = 0x20;
  return (Number(windowLong(handle, GWL_EXSTYLE)) & WS_EX_TRANSPARENT) !== 0;
}

/** A rectangle within a point of another on each side named: the
 *  screen's scale rounds each side to whole pixels. */
function near(actual: Rect, expected: Partial<Rect>, what: string): void {
  for (const side of ['x', 'y', 'width', 'height'] as const) {
    const wanted = expected[side];
    if (wanted === undefined) continue;
    assert.ok(
      Math.abs(actual[side] - wanted) <= 1,
      `${what}: ${side} is ${actual[side]}, not ${wanted} (${JSON.stringify(actual)})`,
    );
  }
}

/** A side as a view's window takes it, from 48 to 720 points and no more
 *  than its screen holds. */
const within = (side: number, room: number) => Math.max(48, Math.min(720, room, Math.round(side)));

/** Every close the lantern's backend heard, oldest first. */
function heardCloses(): { overlay: string; reason: string }[] {
  return logLines(daemon.dataRoot).flatMap((line) => {
    const found = /\[app:lantern\] closed (.*)$/.exec(line);
    return found ? [JSON.parse(found[1]!) as { overlay: string; reason: string }] : [];
  });
}

/** The views the platform counts as shown by the lantern now. */
async function shownUses(): Promise<string[]> {
  const { active } = await daemon.client.sensors.get();
  return active
    .filter((u) => u.app === 'lantern' && u.sensor === 'desktop.overlay')
    .map((u) => u.id);
}

/** Waits until the platform counts these views as shown, and no others. */
async function usesAre(overlays: string[]): Promise<void> {
  const wanted = [...overlays].sort().join();
  await until(desktop.page, `the views in use to be [${wanted}]`, async () =>
    (await shownUses()).sort().join() === wanted ? true : null,
  );
}

/** Has a view report a size. */
async function report(overlay: string, size: { width: number; height: number }): Promise<void> {
  const frame = await viewFrame(await overlayPage(overlay), 'lantern');
  await frame.evaluate(
    (reported) => (window as unknown as { report(size: unknown): unknown }).report(reported),
    size,
  );
}

/** The page of a view's window, as Playwright reaches it. */
async function overlayPage(overlay: string): Promise<Page> {
  return until(desktop.page, `the page of ${overlay}`, async () => {
    for (const page of desktop.app.context().pages()) {
      if (page.isClosed()) continue;
      const name = await page.evaluate(() => window.name).catch(() => '');
      if (name === `hs-view:${overlay}`) return page;
    }
    return null;
  });
}

// ---- Placements --------------------------------------------------------------

test('a view fills the rectangle its app names, on top, without the focus, and lets presses through', async () => {
  const rect = { x: area.x + 64, y: area.y + 64, width: 240, height: 120 };
  const overlay = await show({ at: 'rect', ...rect }, { size: { width: 100, height: 50 } });
  const facts = await shown(overlay, true);
  near(facts.bounds, rect, 'the window fills the rectangle, whatever size its view reports');
  assert.equal(facts.focusable, false, 'the window cannot take the focus');
  assert.equal(facts.focused, false);
  // On Linux a window manager may keep a window that takes no focus above
  // the others without the state Electron reads, as GNOME does.
  if (process.platform === 'win32') {
    assert.equal(facts.onTop, true, 'the window is on top of every other');
  }
  assert.equal(passesPresses(facts.handle), true, 'presses pass through it');
  await usesAre([overlay]);

  const heardBefore = heardCloses().length;
  await close(overlay);
  assert.deepEqual(await shownUses(), []);
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(heardCloses().length, heardBefore, 'a close the backend asked for is not told');
});

test('a view at an edge of the screen takes the size it reports, and takes presses when its app says so', async () => {
  const overlay = await show(
    { at: 'screen', place: 'left', margin: 16 },
    { size: { width: 200, height: 100 } },
    false,
  );
  const facts = await shown(overlay, true);
  const width = within(200 * facts.zoom, facts.area.width);
  const height = within(100 * facts.zoom, facts.area.height);
  near(
    facts.bounds,
    {
      x: facts.area.x + 16,
      y: Math.round(facts.area.y + (facts.area.height - height) / 2),
      width,
      height,
    },
    'the window stands 16 points in from the middle of the left edge',
  );
  assert.equal(passesPresses(facts.handle), false, 'the view takes presses');
  assert.equal(facts.focusable, false, 'a view that takes presses still takes no focus');
  await close(overlay);
});

test('a view’s window keeps from 48 to 720 points a side', async () => {
  const overlay = await show(
    { at: 'rect', x: area.x + 64, y: area.y + 64, width: 1000, height: 20 },
    { size: { width: 10, height: 10 } },
  );
  const facts = await shown(overlay, true);
  near(
    facts.bounds,
    { x: area.x + 64, y: area.y + 64, width: within(1000, area.width), height: 48 },
    'the rectangle is held to the limits',
  );
  await close(overlay);
});

test('a view beside the pointer takes the size it reports, inside the screen’s work area', async () => {
  const overlay = await show({ at: 'pointer' }, { size: { width: 160, height: 80 } });
  const facts = await shown(overlay, true);
  near(
    facts.bounds,
    {
      width: within(160 * facts.zoom, facts.area.width),
      height: within(80 * facts.zoom, facts.area.height),
    },
    'the window takes the size its view reports',
  );
  // Within a point, as the screen's scale rounds each side to whole pixels.
  const { bounds, area: screenArea } = facts;
  assert.ok(
    bounds.x >= screenArea.x - 1 &&
      bounds.y >= screenArea.y - 1 &&
      bounds.x + bounds.width <= screenArea.x + screenArea.width + 1 &&
      bounds.y + bounds.height <= screenArea.y + screenArea.height + 1,
    `the window lies inside the work area: ${JSON.stringify(facts)}`,
  );
  await close(overlay);
});

// ---- The limit ----------------------------------------------------------------

test('an app shows at most eight views at once, and one more once one closes', async () => {
  const overlays: string[] = [];
  // Each view shows before the next is asked for: a window that opens
  // while another window's view loads can cost that view the events of
  // its frame, which this case does not measure.
  for (let i = 0; i < 8; i++) {
    const rect = { x: area.x + 64 + i * 56, y: area.y + 64, width: 48, height: 48 };
    overlays.push(await show({ at: 'rect', ...rect }, { size: { width: 48, height: 48 } }));
    await shown(overlays.at(-1)!, true);
  }
  await usesAre(overlays);

  assert.deepEqual(
    await call('view', {
      anchor: { at: 'rect', x: area.x + 64, y: area.y + 120, width: 48, height: 48 },
      clickThrough: true,
      input: { size: { width: 48, height: 48 } },
    }),
    { error: 'capability.denied: an app shows at most 8 views over other programs at once' },
  );
  assert.equal((await shownUses()).length, 8, 'the refused view holds no place');

  await close(overlays.shift()!);
  const ninth = await show(
    { at: 'rect', x: area.x + 64, y: area.y + 120, width: 48, height: 48 },
    { size: { width: 48, height: 48 } },
  );
  await shown(ninth, true);
  overlays.push(ninth);
  for (const overlay of overlays) await close(overlay);
  assert.deepEqual(await shownUses(), []);
});

// ---- The cover ----------------------------------------------------------------

/** Shows a view of 120 by 60 points near the work area's corner; answers
 *  its id once its window shows. */
async function showSmall(): Promise<string> {
  const overlay = await show(
    { at: 'rect', x: area.x + 64, y: area.y + 64, width: 120, height: 60 },
    { size: { width: 120, height: 60 } },
  );
  await shown(overlay, true);
  return overlay;
}

test('a view hides while a card waits for the person, and shows again once it is answered', async () => {
  const covered = await showSmall();

  const dir = await writeApp(daemon, {
    id: 'visitor',
    name: 'Visitor',
    version: '1.0.0',
    description: 'An app a link card asks about.',
  });
  const linking = daemon.client.apps.dev(dir).then(
    () => 'linked',
    () => 'refused',
  );
  const card = await until(desktop.page, 'the link card', async () =>
    (await daemon.client.asks.list()).find((a) => a.kind === 'app.dev'),
  );
  await visible(desktop.page, desktop.page.locator('.hs-ask'), 'the card in the window');
  await shown(covered, false);

  await daemon.client.asks.answer(card.id, { allow: false });
  assert.equal(await linking, 'refused');
  await shown(covered, true);
  await close(covered);
});

test('a view hides while a sheet asks the person, and shows again once it closes', async () => {
  const covered = await showSmall();
  const page = desktop.page;
  await openSettings(page);
  await page.locator('.hs-nav-column .hs-navrow', { hasText: 'Test coder' }).click();
  const row = page.locator('[data-row="level-coder"]');
  await visible(page, row, 'the app’s level row');
  await row.locator('.hs-level-control').click();
  await page.getByRole('menuitemcheckbox', { name: /^Bypass all permissions/ }).click();
  const sheet = page.locator('.hs-confirm-box[role="dialog"]');
  await visible(page, sheet, 'the bypass warning');
  await shown(covered, false);

  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await until(page, 'the sheet to close', async () => ((await sheet.count()) === 0 ? true : null));
  await shown(covered, true);
  assert.equal((await daemon.client.levels.get()).apps.coder, undefined, 'nothing changed');
  await close(covered);
});

// ---- Devices ------------------------------------------------------------------

test('a view in a window of its own gets what its app declares but no family of devices', async () => {
  const overlay = await show(
    { at: 'rect', x: area.x + 64, y: area.y + 64, width: 120, height: 60 },
    { size: { width: 120, height: 60 } },
  );
  await shown(overlay, true);
  const frame = await viewFrame(await overlayPage(overlay), 'lantern');
  assert.deepEqual(
    await permissionStates(frame, [{ name: 'geolocation' }, { name: 'midi' }, { name: 'camera' }]),
    ['granted', 'denied', 'denied'],
    'geolocation as declared; MIDI, though declared, is a family of devices',
  );

  const device = {
    deviceId: 'hid-pad',
    name: 'Test Pad',
    vendorId: 0x1209,
    productId: 0x0001,
    serialNumber: 'SN1',
    collections: [{ usagePage: 0xff00, usage: 0x01 }],
  };
  assert.equal(
    await requestDevice(desktop, {
      family: 'hid',
      app: 'lantern',
      devices: [device],
      window: `hs-view:${overlay}`,
    }),
    null,
    'a request from the view’s window is answered with no device',
  );
  assert.deepEqual(await daemon.client.asks.list(), [], 'no device card opened');
  await close(overlay);
});

// ---- Closes the backend did not ask for ----------------------------------------

test('a view that reports no size never shows and closes after ten seconds, and its backend hears why', async () => {
  const overlay = await show(
    { at: 'rect', x: area.x + 64, y: area.y + 64, width: 120, height: 60 },
    {},
  );
  await new Promise((r) => setTimeout(r, 3000));
  const waiting = await windowOf(overlay);
  assert.ok(waiting, 'the window waits for its view’s size');
  assert.equal(waiting.visible, false, 'a view with no size does not show');
  const closed = await until(desktop.page, 'the backend to hear the close', async () =>
    heardCloses().find((c) => c.overlay === overlay),
  );
  assert.deepEqual(closed, { overlay, reason: 'the view reported no size within 10 seconds' });
  assert.equal(await windowOf(overlay), null, 'the window is gone');
  assert.deepEqual(await shownUses(), []);
});

test(
  'a view that reports an empty size waits past ten seconds, and shows at the pointer of the moment it reports a size',
  { skip: process.platform !== 'win32' && 'the test moves the pointer through user32' },
  async () => {
    const koffi = requireFrom('apps/desktop')('koffi') as {
      load(library: string): { func(signature: string): (...args: unknown[]) => unknown };
    };
    const setPointer = koffi.load('user32.dll').func('bool __stdcall SetCursorPos(int x, int y)');
    setPointer(area.x + 40, area.y + 40);

    const overlay = await show({ at: 'pointer' }, { size: { width: 0, height: 0 } });
    await until(desktop.page, 'the window of the view', () => windowOf(overlay));
    await new Promise((r) => setTimeout(r, 11_000));
    const waiting = await windowOf(overlay);
    assert.ok(waiting, 'an empty size clears the wait for a size');
    assert.equal(waiting.visible, false, 'an empty view does not show');
    assert.equal(
      heardCloses().find((c) => c.overlay === overlay),
      undefined,
    );

    setPointer(area.x + area.width - 320, area.y + area.height - 240);
    const moved = await desktop.app.evaluate(({ screen }) => screen.getCursorScreenPoint());
    await report(overlay, { width: 160, height: 80 });
    const { bounds } = await shown(overlay, true);
    for (const side of ['x', 'y'] as const) {
      assert.ok(
        bounds[side] >= moved[side] && bounds[side] <= moved[side] + 64,
        `the window lies beside the pointer at ${JSON.stringify(moved)}: ${JSON.stringify(bounds)}`,
      );
    }
    await close(overlay);
  },
);

test('a view is a use only while it shows: from its first size to an empty one, and again from its next', async () => {
  const size = { width: 120, height: 60 };
  const empty = { width: 0, height: 0 };
  const overlay = await show(
    { at: 'rect', x: area.x + 64, y: area.y + 64, ...size },
    { size: empty },
  );
  await until(desktop.page, 'the window of the view', () => windowOf(overlay));
  await new Promise((r) => setTimeout(r, 1_000));
  assert.deepEqual(await shownUses(), [], 'a view that shows nothing is no use');

  await report(overlay, size);
  await shown(overlay, true);
  await usesAre([overlay]);

  await report(overlay, empty);
  await shown(overlay, false);
  await usesAre([]);
  assert.ok(
    (await daemon.client.sensors.log()).some(
      (entry) =>
        entry.app === 'lantern' &&
        entry.sensor === 'desktop.overlay' &&
        entry.act === 'stopped' &&
        entry.detail === 'its view has nothing to show',
    ),
    'the log tells where the use ended',
  );

  await report(overlay, size);
  await shown(overlay, true);
  await usesAre([overlay]);
  await close(overlay);
  await usesAre([]);
});

test('a view that asks to close is closed, and its backend hears it', async () => {
  const overlay = await show(
    { at: 'rect', x: area.x + 64, y: area.y + 64, width: 120, height: 60 },
    { size: { width: 120, height: 60 }, teardown: true },
  );
  const closed = await until(desktop.page, 'the backend to hear the close', async () =>
    heardCloses().find((c) => c.overlay === overlay),
  );
  assert.deepEqual(closed, { overlay, reason: 'the view asked to close' });
  await until(desktop.page, 'the window to go', async () =>
    (await windowOf(overlay)) === null ? true : null,
  );
  assert.deepEqual(await shownUses(), []);
});

test('quitting with a view open ends the client with no error', async () => {
  await show(
    { at: 'rect', x: area.x + 64, y: area.y + 64, width: 120, height: 60 },
    { size: { width: 120, height: 60 } },
  );
  const { clean } = await desktop.quit();
  assert.ok(clean, 'the client ended by itself');
  assert.deepEqual(
    desktop.log.filter((line) => line.includes('Object has been destroyed')),
    [],
  );
});
