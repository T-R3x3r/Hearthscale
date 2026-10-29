/**
 * The capabilities the client's permission handlers give the pages of its
 * default session, read with `navigator.permissions.query`, which opens
 * no device and asks nothing. The shell's own page keeps the camera and
 * the microphone, which its sensors and dictation use, and the clipboard,
 * and nothing else. A view gets what its app's manifest declares and no
 * other: the camera, geolocation and writing to the clipboard by name,
 * MIDI as a family of devices, and MIDI's system exclusive messages only
 * where the manifest names them. A view whose app declares nothing gets
 * nothing, and the sandbox proxy between the shell and a view gets
 * nothing whatever the view's app declares.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { railViewApp } from '../../lib/fixtures.ts';
import {
  launchDesktop,
  permissionStates,
  until,
  viewFrame,
  type Desktop,
  type Queried,
} from '../../lib/desktop.ts';

let daemon: Daemon;
let desktop: Desktop;

/** Every capability a case reads, in this order. */
const QUERIED: Queried[] = [
  { name: 'camera' },
  { name: 'microphone' },
  { name: 'geolocation' },
  { name: 'clipboard-read' },
  { name: 'clipboard-write' },
  { name: 'midi' },
  { name: 'midi', sysex: true },
  { name: 'notifications' },
];

/** The states of `QUERIED` where only the named ones are granted. */
function grantedOnly(...granted: string[]): Record<string, string> {
  return Object.fromEntries(
    QUERIED.map((q) => {
      const key = q.sysex ? 'midi sysex' : q.name;
      return [key, granted.includes(key) ? 'granted' : 'denied'];
    }),
  );
}

/** What a frame is granted of `QUERIED`, by name. */
async function statesOf(frame: Parameters<typeof permissionStates>[0]) {
  const states = await permissionStates(frame, QUERIED);
  return Object.fromEntries(QUERIED.map((q, i) => [q.sysex ? 'midi sysex' : q.name, states[i]!]));
}

/** Opens an app from its rail plate and answers its view's frame. */
async function openView(page: Page, app: string) {
  const plate = page.locator(`.hs-rail-plate[aria-label="${app}"]`);
  await until(page, `the ${app} plate`, async () => ((await plate.count()) === 1 ? true : null));
  await plate.click();
  return viewFrame(page, app);
}

before(async () => {
  daemon = await startDaemon();
  await railViewApp(daemon, 'alpha', {
    permissions: ['camera', 'geolocation', 'clipboard-write', { 'device.midi': {} }],
  });
  await railViewApp(daemon, 'beta');
  await railViewApp(daemon, 'gamma', { permissions: [{ 'device.midi': { sysex: true } }] });
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

test('the shell’s own page keeps the camera, the microphone and the clipboard, and nothing else', async () => {
  assert.deepEqual(
    await statesOf(desktop.page.mainFrame()),
    grantedOnly('camera', 'microphone', 'clipboard-read', 'clipboard-write'),
  );
});

test('a view gets the capabilities its manifest declares, and no other', async () => {
  const frame = await openView(desktop.page, 'alpha');
  assert.deepEqual(
    await statesOf(frame),
    grantedOnly('camera', 'geolocation', 'clipboard-write', 'midi'),
    'no microphone, no reading of the clipboard, and MIDI without its system exclusive messages',
  );
});

test('a view whose app declares nothing gets nothing', async () => {
  const frame = await openView(desktop.page, 'beta');
  assert.deepEqual(await statesOf(frame), grantedOnly());
});

test('MIDI’s system exclusive messages go only to a view whose manifest names them', async () => {
  const frame = await openView(desktop.page, 'gamma');
  assert.deepEqual(await statesOf(frame), grantedOnly('midi', 'midi sysex'));
});

test('the sandbox proxy between the shell and a view gets nothing of what the view’s app declares', async () => {
  const proxy = await until(desktop.page, 'the proxy of the alpha view', async () =>
    desktop.page.frames().find((f) => f.url().startsWith('hs-view://proxy.alpha.view/')),
  );
  assert.deepEqual(await statesOf(proxy), grantedOnly());
});
