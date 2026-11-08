/**
 * The devices an app's view asks for, picked by the person on a card.
 * No device is real: each request comes as Chromium hands it to the
 * client when a view calls `requestDevice`, the default session's
 * `select-hid-device` or `select-usb-device` from the frame of the view
 * and the shell's `select-bluetooth-device`, with a list of devices the
 * test names. The card offers only the devices of the family that match
 * the filters the app declares and are not protected: no HID device with
 * a keyboard, a mouse or a security key among its usages, no USB device
 * of mass storage, with a boot keyboard, or with only interfaces of
 * classes no view opens. A HID or USB device picked stays the app's as a
 * `device` grant, and another app's view is asked again; a Bluetooth
 * device is the view's for its request alone. An app that declares no
 * family gets no card. The card shows at every permission level.
 *
 * A serial port is left out: the client names the app of a port's pick
 * from the serial check that app's view passed just before, which only a
 * real request on a real port passes.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import { railViewApp } from '../../lib/fixtures.ts';
import {
  launchDesktop,
  requestDevice,
  until,
  viewFrame,
  visible,
  type Desktop,
} from '../../lib/desktop.ts';
import type { Ask, Grant, PermissionLevel } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let desktop: Desktop;

/** A HID device of the vendor the apps name, of its own usages only. */
const PAD = {
  deviceId: 'hid-pad',
  name: 'Test Pad',
  vendorId: 0x1209,
  productId: 0x0001,
  serialNumber: 'SN1',
  collections: [{ usagePage: 0xff00, usage: 0x01 }],
};

/** HID devices of that vendor that no view is offered. */
const PROTECTED_HID = [
  {
    deviceId: 'hid-keyboard',
    name: 'Test Keyboard',
    vendorId: 0x1209,
    productId: 0x0002,
    serialNumber: 'K1',
    collections: [{ usagePage: 0x01, usage: 0x06 }],
  },
  {
    deviceId: 'hid-mouse',
    name: 'Test Mouse',
    vendorId: 0x1209,
    productId: 0x0003,
    serialNumber: 'M1',
    collections: [{ usagePage: 0x01, usage: 0x02 }],
  },
  {
    deviceId: 'hid-keypad',
    name: 'Test Keypad',
    vendorId: 0x1209,
    productId: 0x0004,
    serialNumber: 'P1',
    collections: [
      { usagePage: 0xff00, usage: 0x01 },
      { usagePage: 0x01, usage: 0x07 },
    ],
  },
  {
    deviceId: 'hid-keys',
    name: 'Test Key Codes',
    vendorId: 0x1209,
    productId: 0x0005,
    serialNumber: 'C1',
    collections: [{ usagePage: 0x07, usage: 0x00 }],
  },
  {
    deviceId: 'hid-security-key',
    name: 'Test Security Key',
    vendorId: 0x1209,
    productId: 0x0006,
    serialNumber: 'S1',
    collections: [{ usagePage: 0xf1d0, usage: 0x01 }],
  },
];

/** A HID device of another vendor than the apps name. */
const OTHER_PAD = {
  deviceId: 'hid-other',
  name: 'Other Pad',
  vendorId: 0x2341,
  productId: 0x0001,
  serialNumber: 'O1',
  collections: [{ usagePage: 0xff00, usage: 0x01 }],
};

/** A USB device of the vendor the pad app names, of a vendor class. */
const BOARD = {
  deviceId: 'usb-board',
  productName: 'Test Board',
  vendorId: 0x1209,
  productId: 0x0010,
  serialNumber: 'B1',
  deviceClass: 0xff,
  configurations: [{ interfaces: { alternates: [{ interfaceClass: 0xff }] } }],
};

/** USB devices of that vendor that no view is offered. */
const PROTECTED_USB = [
  {
    deviceId: 'usb-storage',
    productName: 'Test Stick',
    vendorId: 0x1209,
    productId: 0x0011,
    serialNumber: 'T1',
    deviceClass: 0x08,
    configurations: [{ interfaces: { alternates: [{ interfaceClass: 0x08 }] } }],
  },
  {
    deviceId: 'usb-keyboard',
    productName: 'Test USB Keyboard',
    vendorId: 0x1209,
    productId: 0x0012,
    serialNumber: 'U1',
    deviceClass: 0x00,
    configurations: [
      {
        interfaces: {
          alternates: [
            { interfaceClass: 0x03, interfaceSubclass: 0x01, interfaceProtocol: 0x01 },
            { interfaceClass: 0xff },
          ],
        },
      },
    ],
  },
  {
    deviceId: 'usb-headset',
    productName: 'Test Headset',
    vendorId: 0x1209,
    productId: 0x0013,
    serialNumber: 'H1',
    deviceClass: 0x00,
    configurations: [
      { interfaces: { alternates: [{ interfaceClass: 0x01 }, { interfaceClass: 0x03 }] } },
    ],
  },
];

before(async () => {
  ({ daemon } = await startWithModel());
  await railViewApp(
    daemon,
    'pad',
    {
      agent: {
        name: 'Agent of pad',
        model: { kind: 'chat', tools: true },
        prompt: ['prompt.md'],
      },
      permissions: [
        { 'device.hid': [{ vendorId: '1209' }] },
        { 'device.usb': [{ vendorId: '1209' }] },
        { 'device.bluetooth': [{ namePrefix: 'Pulse' }] },
      ],
    },
    { 'prompt.md': 'You are the test agent of pad.' },
  );
  await railViewApp(daemon, 'board', { permissions: [{ 'device.hid': [{ vendorId: '1209' }] }] });
  await railViewApp(daemon, 'plain');
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
  for (const app of ['plain', 'board', 'pad']) await openView(desktop.page, app);
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

// ---- Helpers ---------------------------------------------------------------

/** Opens an app from its rail plate and answers its view's frame. */
async function openView(page: Page, app: string) {
  const plate = page.locator(`.hs-rail-plate[aria-label="${app}"]`);
  await until(page, `the ${app} plate`, async () => ((await plate.count()) === 1 ? true : null));
  await plate.click();
  return viewFrame(page, app);
}

/** The one device card open on the daemon. */
function deviceCard(): Promise<Ask> {
  return until(desktop.page, 'a device card', async () => {
    const open = await daemon.client.asks.list();
    return open.length === 1 && open[0]!.kind === 'device' ? open[0] : null;
  });
}

/** The card in the window, by the question it asks. */
const cardIn = (page: Page, question: string) =>
  page.locator('.hs-ask', { has: page.locator('.hs-ask-title', { hasText: question }) });

/** The card ignores presses for half a second after it appears. */
const pastTheGuard = () => new Promise((r) => setTimeout(r, 700));

/** Cancels the card in the window and waits until the daemon closes it. */
async function cancel(page: Page, question: string): Promise<void> {
  const card = await visible(page, cardIn(page, question), `the card “${question}”`);
  await pastTheGuard();
  await card.getByRole('button', { name: 'Cancel' }).click();
  await until(page, 'the card to close', async () =>
    (await daemon.client.asks.list()).length === 0 ? true : null,
  );
}

const deviceGrants = async (): Promise<Grant[]> =>
  (await daemon.client.grants.list()).filter((g) => g.right === 'device');

/** A request whose answer comes at once with no device and no card. */
async function noCard(answer: Promise<string | null>, what: string): Promise<void> {
  assert.equal(await answer, null, `${what} is answered with no device`);
  assert.deepEqual(await daemon.client.asks.list(), [], `${what} raises no card`);
}

// ---- HID and USB ---------------------------------------------------------------

/** The client offers a HID or USB device only where the helper reads the
 *  keyboards and mice, which it does on Windows alone. */
const noInputs =
  process.platform !== 'win32' && 'the helper reads the keyboards and mice on Windows only';

test(
  'a HID request offers only the matching devices that are not protected, and the pick stays the app’s',
  { skip: noInputs },
  async () => {
    const page = desktop.page;
    const picking = requestDevice(desktop, {
      family: 'hid',
      app: 'pad',
      devices: [...PROTECTED_HID, OTHER_PAD, PAD],
    });
    const ask = await deviceCard();
    assert.deepEqual(ask.principal, { kind: 'app', id: 'pad' });
    assert.equal(ask.facts.family, 'hid');
    assert.deepEqual(
      ask.options.map((o) => [o.id, o.label, o.grant?.right, o.grant?.subject]),
      [['hid-pad', 'Test Pad', 'device', 'hid:1209:0001:SN1']],
      'no keyboard, mouse, keypad, key codes or security key, and no other vendor',
    );

    const question = 'Which HID device should Test pad use?';
    const card = await visible(page, cardIn(page, question), 'the HID card in the window');
    assert.deepEqual(
      (await card.locator('.hs-ask-option').allInnerTexts()).map((t) => t.replace(/^\d+\s*/, '')),
      ['Test Pad'],
    );
    await pastTheGuard();
    await card.locator('.hs-ask-option', { hasText: 'Test Pad' }).click();
    assert.equal(await picking, 'hid-pad', 'the view gets the device picked');

    const grants = await deviceGrants();
    assert.equal(grants.length, 1);
    assert.deepEqual(grants[0]!.principal, { kind: 'app', id: 'pad' });
    assert.equal(grants[0]!.subject, 'hid:1209:0001:SN1');
    assert.equal(grants[0]!.session, undefined, 'the pick lasts');
  },
);

test(
  'a USB request leaves out mass storage, boot keyboards and devices of protected classes only',
  { skip: noInputs },
  async () => {
    const picking = requestDevice(desktop, {
      family: 'usb',
      app: 'pad',
      devices: [...PROTECTED_USB, BOARD],
    });
    const ask = await deviceCard();
    assert.equal(ask.facts.family, 'usb');
    assert.deepEqual(
      ask.options.map((o) => [o.id, o.label, o.grant?.subject]),
      [['usb-board', 'Test Board', 'usb:1209:0010:B1']],
    );
    await cancel(desktop.page, 'Which USB device should Test pad use?');
    assert.equal(await picking, null, 'Cancel answers no device');
    assert.equal((await deviceGrants()).length, 1, 'Cancel grants nothing');
  },
);

test(
  'a device one app picked is asked for again by another app’s view',
  { skip: noInputs },
  async () => {
    const picking = requestDevice(desktop, { family: 'hid', app: 'board', devices: [PAD] });
    const ask = await deviceCard();
    assert.deepEqual(ask.principal, { kind: 'app', id: 'board' });
    assert.deepEqual(
      ask.options.map((o) => [o.id, o.grant?.principal, o.grant?.subject]),
      [['hid-pad', { kind: 'app', id: 'board' }, 'hid:1209:0001:SN1']],
      'a pick would be the board’s own',
    );
    await cancel(desktop.page, 'Which HID device should Test board use?');
    assert.equal(await picking, null);
    const grants = await deviceGrants();
    assert.deepEqual(
      grants.map((g) => g.principal),
      [{ kind: 'app', id: 'pad' }],
      'the pad’s pick is still the pad’s alone',
    );
  },
);

test('a view whose app declares no such family gets no card', async () => {
  await noCard(
    requestDevice(desktop, { family: 'hid', app: 'plain', devices: [PAD] }),
    'a HID request of an app that declares no devices',
  );
  await noCard(
    requestDevice(desktop, { family: 'usb', app: 'board', devices: [BOARD] }),
    'a USB request of an app that declares HID only',
  );
});

test('the card shows at every permission level', { skip: noInputs }, async () => {
  const levels: PermissionLevel[] = ['manual', 'skip', 'bypass'];
  if (!(await daemon.client.levels.get()).autoUnavailable) levels.splice(1, 0, 'auto');
  try {
    for (const level of levels) {
      await daemon.client.levels.set('pad', level);
      const picking = requestDevice(desktop, { family: 'hid', app: 'pad', devices: [PAD] });
      const ask = await deviceCard();
      assert.equal(ask.facts.family, 'hid', `the card at ${level}`);
      await cancel(desktop.page, 'Which HID device should Test pad use?');
      assert.equal(await picking, null);
    }
  } finally {
    await daemon.client.levels.set('pad', null);
  }
});

// ---- Bluetooth -------------------------------------------------------------------

/** A Bluetooth scan's report as Chromium hands it to the shell's page,
 *  for the view that has the keyboard; answers the device picked, or
 *  null. */
function bluetoothScan(devices: { deviceName: string; deviceId: string }[]) {
  return desktop.app.evaluate(({ BrowserWindow }, found) => {
    const shell = BrowserWindow.getAllWindows().find((w) =>
      w.webContents.getURL().includes('/renderer/index.html'),
    );
    if (!shell) throw new Error('the shell’s window is not open');
    return new Promise<string | null>((done) => {
      shell.webContents.emit(
        'select-bluetooth-device',
        { preventDefault() {} },
        found,
        (id: string) => done(id || null),
      );
    });
  }, devices);
}

/** Gives an app's view the keyboard with a press of its button. */
async function focusView(app: string): Promise<void> {
  const frame = await openView(desktop.page, app);
  await frame.locator('#press').click();
}

test('a Bluetooth scan offers the devices whose name the filter starts, for the request alone', async () => {
  await focusView('pad');
  const grants = (await deviceGrants()).length;
  const picking = bluetoothScan([
    { deviceName: 'Other Band', deviceId: 'bt-band' },
    { deviceName: 'Pulse Strap', deviceId: 'bt-strap' },
  ]);
  const ask = await deviceCard();
  assert.deepEqual(ask.principal, { kind: 'app', id: 'pad' });
  assert.equal(ask.facts.family, 'bluetooth');
  assert.deepEqual(
    ask.options.map((o) => [o.id, o.label, o.grant]),
    [['bt-strap', 'Pulse Strap', undefined]],
    'no grant: Electron keeps no Bluetooth permission',
  );
  const card = await visible(
    desktop.page,
    cardIn(desktop.page, 'Which Bluetooth device should Test pad use?'),
    'the Bluetooth card in the window',
  );
  await pastTheGuard();
  await card.locator('.hs-ask-option', { hasText: 'Pulse Strap' }).click();
  assert.equal(await picking, 'bt-strap');
  assert.equal((await deviceGrants()).length, grants, 'the pick adds no grant');
});

test('a Bluetooth scan for a view whose app declares no Bluetooth gets no card', async () => {
  await focusView('plain');
  await noCard(
    bluetoothScan([{ deviceName: 'Pulse Strap', deviceId: 'bt-strap' }]),
    'a scan for the plain app',
  );
});
