/**
 * The keys of an app's hotkey, which the person records on the app's
 * settings page. A hotkey declared without keys reads Not set and is not
 * active. While the recorder records, the modifiers held show in it, a
 * letter alone and Escape record nothing, and every hotkey is let go so
 * its keys reach the window. A modifier of one side or a spare key records
 * alone when it comes up, which the native helper then holds, with no key
 * registered and no key pressed on the system. Keys that type text or that other
 * programs or the system use are refused in the platform's words and
 * kept nowhere; keys the rules take are kept by the platform, shown on the
 * page and registered by the main process. The Keybindings page lists each
 * hotkey under its app, with the same keys. The first app to hold a
 * combination keeps it: another app's hotkey with the same keys stays
 * off and names the holder, the holder's keys are refused to the other,
 * and a Reset hands the keys on.
 *
 * Keys reach the window's own page through Playwright, and no key is
 * pressed on the system. The main process's `globalShortcut` is held to a
 * record of its registrations before any hotkey has keys, so no key
 * combination is registered with the system; the combination the cases
 * keep, Control+Alt+Shift+F9, is one no program here uses. On Wayland the
 * helper holds every hotkey and the record stays empty; `22-typing` presses a
 * real combination there.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { linkApp, writeApp } from '../../lib/fixtures.ts';
import { launchDesktop, openSettings, until, visible, type Desktop } from '../../lib/desktop.ts';
import { dataFile } from '../../lib/extensions.ts';

let daemon: Daemon;
let desktop: Desktop;

/** Whether the helper holds every hotkey, so the system's shortcuts hold none. */
const throughHelper = process.platform === 'linux' && process.env.XDG_SESSION_TYPE === 'wayland';

/** The combination the cases keep. */
const KEYS = 'Control+Alt+Shift+F9';
/** As the page shows it. */
const SHOWN = 'Ctrl+Alt+Shift+F9';

/** Links an app whose backend a hotkey starts. */
async function hotkeyApp(id: string, trigger: Record<string, unknown>): Promise<void> {
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id,
        name: `Test ${id}`,
        version: '1.0.0',
        description: `A test app named ${id} that a hotkey starts.`,
        environment: { kind: 'process' },
        triggers: [trigger],
      },
      { 'backend.js': "'use strict';\nmodule.exports = { activate() {} };\n" },
    ),
  );
}

/** What the main process's `globalShortcut` was asked: every call, and
 *  the combinations registered now. */
interface Shortcuts {
  calls: [string, string][];
  held: string[];
}

before(async () => {
  daemon = await startDaemon();
  await hotkeyApp('dictation', { name: 'talk', kind: 'hotkey' });
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
  await desktop.app.evaluate(({ globalShortcut }) => {
    const shortcuts: Shortcuts = { calls: [], held: [] };
    Object.assign(globalThis, { shortcuts });
    globalShortcut.register = (keys: string) => {
      shortcuts.calls.push(['register', keys]);
      shortcuts.held.push(keys);
      return true;
    };
    globalShortcut.unregister = (keys: string) => {
      shortcuts.calls.push(['unregister', keys]);
      shortcuts.held = shortcuts.held.filter((k) => k !== keys);
    };
  });
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

// ---- Helpers ---------------------------------------------------------------

const shortcuts = () =>
  desktop.app.evaluate(() => (globalThis as unknown as { shortcuts: Shortcuts }).shortcuts);

/** Waits until exactly these combinations are registered. */
async function registered(page: Page, keys: string[]): Promise<void> {
  const held = throughHelper ? [] : keys;
  await until(page, `the main process to hold ${JSON.stringify(held)}`, async () =>
    JSON.stringify((await shortcuts()).held) === JSON.stringify(held) ? true : null,
  );
}

/** The trigger's state as the platform lists it. */
async function stateOf(app: string, name: string) {
  return (await daemon.client.triggers.list()).find(
    (s) => s.app === app && s.trigger.name === name,
  );
}

/** Opens an app's settings page. */
async function appPage(page: Page, name: string): Promise<void> {
  await openSettings(page);
  await page.locator('.hs-nav-column .hs-navrow', { hasText: name }).click();
  await until(page, `the page of ${name}`, async () =>
    (await page.locator('.hs-page .hs-sethead .hs-settings-name').innerText()) === name
      ? true
      : null,
  );
}

/** The row of a hotkey on its app's page, titled as its name reads. */
const keysRow = (page: Page, title: string) =>
  page.locator('.hs-info-row', {
    has: page.locator('.hs-setting-title', { hasText: new RegExp(`^${title}$`) }),
  });

/** What the recorder shows when it does not record: the keys or Not set. */
async function shownKeys(row: Locator): Promise<string> {
  return (await row.locator('.hs-key-binding').innerText()).trim();
}

async function bindingTip(page: Page, row: Locator): Promise<string> {
  await row.locator('.hs-key-binding').hover();
  const tip = page.locator('.hs-floating-tip');
  await visible(page, tip, 'the recorder’s tip');
  const words = (await tip.innerText()).trim();
  await page.mouse.move(0, 0);
  return words;
}

/** The words of a row's help, as its tip shows them on hover. */
async function helpOf(page: Page, row: Locator): Promise<string> {
  await row.locator(':is(.hs-help-mark, .hs-help-button)').hover();
  const tip = page.locator('.hs-floating-tip');
  await visible(page, tip, 'the help tip');
  const words = (await tip.innerText()).trim();
  await page.mouse.move(0, 0);
  return words;
}

/** Starts the recorder of a row and waits until it records. */
async function record(page: Page, row: Locator): Promise<void> {
  await row.locator('.hs-key-binding').click();
  await visible(page, row.locator('.hs-key-record'), 'the recorder');
}

/** Records a combination into a row. */
async function recordKeys(page: Page, row: Locator, keys: string): Promise<void> {
  await record(page, row);
  await page.keyboard.press(keys);
  await until(page, 'the recorder to stop', async () =>
    (await row.locator('.hs-key-record').count()) === 0 ? true : null,
  );
}

/** The refusal the app's page shows. */
const notice = (page: Page) => page.locator('.hs-settings-note[role="alert"]');

/** Waits until the page shows a refusal in these words. */
async function refusedIn(page: Page, words: string): Promise<void> {
  await until(page, `the refusal “${words}”`, async () =>
    (await notice(page).count()) > 0 && (await notice(page).innerText()).trim() === words
      ? true
      : null,
  );
}

// ---- One app's keys -------------------------------------------------------------

test('a hotkey declared without keys reads Not set, and is not active until it has some', async () => {
  const page = desktop.page;
  await appPage(page, 'Test dictation');
  const row = keysRow(page, 'Talk');
  await visible(page, row, 'the row of the talk hotkey');
  assert.equal(await shownKeys(row), 'Not set');
  assert.equal(await row.locator('.hs-key-binding').getAttribute('data-set'), 'false');
  assert.equal(await bindingTip(page, row), 'Press to change', 'the button’s tip names the action');
  assert.equal((await row.locator('.hs-status').innerText()).trim(), 'Not active');
  assert.equal(await helpOf(page, row), 'Set keys to use this hotkey.');
  assert.equal((await stateOf('dictation', 'talk'))?.keys, undefined);
  assert.deepEqual((await shortcuts()).held, []);
});

test('while it records, the recorder shows the modifiers held, they record together when they come up, and a letter alone or Escape records nothing', async () => {
  const page = desktop.page;
  const row = keysRow(page, 'Talk');
  await record(page, row);
  const pill = row.locator('.hs-key-record');
  assert.equal((await pill.innerText()).trim(), 'Press keys…');
  await page.keyboard.down('ControlLeft');
  await page.keyboard.down('ShiftLeft');
  await until(page, 'the held modifiers in the recorder', async () =>
    (await pill.innerText()).trim() === 'Left Ctrl+Left Shift' ? true : null,
  );
  assert.equal(await pill.count(), 1, 'it waits while they are down');
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.up('ControlLeft');
  await until(page, 'the modifiers on the page', async () =>
    (await shownKeys(row)) === 'Left Ctrl+Left Shift' ? true : null,
  );
  assert.equal((await stateOf('dictation', 'talk'))?.keys, 'LeftControl+LeftShift');
  await row.getByRole('button', { name: 'Reset' }).click();
  await until(page, 'the keys to go', async () =>
    (await shownKeys(row)) === 'Not set' ? true : null,
  );

  await record(page, row);
  await page.keyboard.press('k');
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(await pill.count(), 1, 'a letter alone is no hotkey; it still records');
  await page.keyboard.press('Escape');
  await until(page, 'the recorder to stop', async () => ((await pill.count()) === 0 ? true : null));
  assert.equal(await shownKeys(row), 'Not set');
  assert.equal((await stateOf('dictation', 'talk'))?.keys, undefined, 'nothing was kept');
});

test('a modifier of one side and a spare key record alone, and the page names them', async () => {
  const page = desktop.page;
  const row = keysRow(page, 'Talk');
  for (const [press, kept, shown] of [
    ['ControlRight', 'RightControl', 'Right Ctrl'],
    ['AltRight', 'RightAlt', 'Right Alt'],
    ['ShiftLeft', 'LeftShift', 'Left Shift'],
    ['F9', 'F9', 'F9'],
  ] as const) {
    await record(page, row);
    await page.keyboard.press(press);
    await until(page, `the recorder to take ${press}`, async () =>
      (await row.locator('.hs-key-record').count()) === 0 ? true : null,
    );
    await until(page, `${shown} on the page`, async () =>
      (await shownKeys(row)) === shown ? true : null,
    );
    assert.equal((await stateOf('dictation', 'talk'))?.keys, kept);
    assert.deepEqual((await shortcuts()).held, [], 'the helper holds a key alone');
  }

  await record(page, row);
  await page.keyboard.down('ControlRight');
  await page.keyboard.press('k');
  await page.keyboard.up('ControlRight');
  await until(page, 'the recorder to take the combination', async () =>
    (await row.locator('.hs-key-record').count()) === 0 ? true : null,
  );
  await until(page, 'a second key to make it a combination', async () =>
    (await shownKeys(row)) === 'Ctrl+K' ? true : null,
  );
  await row.getByRole('button', { name: 'Reset' }).click();
  await until(page, 'the keys to go', async () =>
    (await shownKeys(row)) === 'Not set' ? true : null,
  );
});

test('keys that type text or that the system uses are refused in words and kept nowhere', async () => {
  const page = desktop.page;
  const row = keysRow(page, 'Talk');
  await recordKeys(page, row, 'Shift+K');
  await refusedIn(page, 'Shift+K, which types text in every program, cannot be a hotkey.');
  await recordKeys(page, row, 'Control+C');
  await refusedIn(page, 'Control+C, which other programs or the system use, cannot be a hotkey.');
  assert.equal(await shownKeys(row), 'Not set');
  assert.equal((await stateOf('dictation', 'talk'))?.keys, undefined);
  assert.deepEqual((await shortcuts()).held, [], 'nothing is registered');
});

test('keys the rules take are kept by the platform, shown on the page and registered', async () => {
  const page = desktop.page;
  const row = keysRow(page, 'Talk');
  await recordKeys(page, row, KEYS);
  await until(page, 'the keys on the page', async () =>
    (await shownKeys(row)) === SHOWN ? true : null,
  );
  assert.equal(await notice(page).count(), 0, 'no refusal');
  assert.equal(await row.locator('.hs-key-binding').getAttribute('data-set'), 'true');
  assert.equal(await row.locator('.hs-status').count(), 0, 'the hotkey is active');
  assert.equal((await stateOf('dictation', 'talk'))?.keys, KEYS);
  const kept = await dataFile<{ keys: Record<string, string>; hotkeys: Record<string, string> }>(
    daemon,
    'triggers.json',
  );
  assert.equal(kept.keys['dictation/talk'], KEYS);
  assert.equal(kept.hotkeys['alt+control+shift+f9'], 'dictation/talk');
  await registered(page, [KEYS]);
});

test('Control+Space can be a hotkey', async () => {
  const page = desktop.page;
  const row = keysRow(page, 'Talk');
  await recordKeys(page, row, 'Control+Space');
  await until(page, 'the keys on the page', async () =>
    (await shownKeys(row)) === 'Ctrl+Space' ? true : null,
  );
  assert.equal(await notice(page).count(), 0, 'no refusal');
  await recordKeys(page, row, KEYS);
  await registered(page, [KEYS]);
});

test('the Keybindings page lists a hotkey under its app, and a change shows on both pages', async () => {
  const page = desktop.page;
  await openSettings(page, 'Keybindings');
  await visible(
    page,
    page.getByText('Test dictation', { exact: true }).last(),
    'the app’s section',
  );
  const row = page.locator('.hs-info-row', {
    has: page.locator('.hs-setting-title', { hasText: /^Talk$/ }),
  });
  assert.equal(await shownKeys(row), SHOWN);
  const other = 'Control+Alt+Shift+F10';
  await recordKeys(page, row, other);
  await until(page, 'the keys on the Keybindings page', async () =>
    (await shownKeys(row)) === 'Ctrl+Alt+Shift+F10' ? true : null,
  );
  assert.equal((await stateOf('dictation', 'talk'))?.keys, other);
  await appPage(page, 'Test dictation');
  const own = keysRow(page, 'Talk');
  assert.equal(await shownKeys(own), 'Ctrl+Alt+Shift+F10');
  await recordKeys(page, own, KEYS);
  await registered(page, [KEYS]);
});

test(
  'the recorder lets go of every hotkey while it records, and takes them back after',
  { skip: throughHelper && 'the helper holds the hotkeys on Wayland' },
  async () => {
    const page = desktop.page;
    const row = keysRow(page, 'Talk');
    const before = (await shortcuts()).calls.length;
    await record(page, row);
    await registered(page, []);
    assert.deepEqual(
      (await shortcuts()).calls.slice(before),
      [['unregister', KEYS]],
      'the keys are let go, so they reach the window',
    );
    await page.keyboard.press('Escape');
    await registered(page, [KEYS]);
    assert.equal(await shownKeys(row), SHOWN, 'Escape keeps the keys in force');
  },
);

// ---- Two apps, one combination ----------------------------------------------------

test('a hotkey whose keys another app holds stays off and names the holder', async () => {
  const page = desktop.page;
  await hotkeyApp('notes', { name: 'capture', kind: 'hotkey', keys: KEYS });
  const state = await until(page, 'the notes hotkey in the platform', () =>
    stateOf('notes', 'capture'),
  );
  assert.equal(state.keys, KEYS);
  assert.equal(state.takenBy, 'dictation', 'the first holder keeps the keys');

  await appPage(page, 'Test notes');
  const row = keysRow(page, 'Capture');
  await visible(page, row, 'the row of the capture hotkey');
  assert.equal(await shownKeys(row), SHOWN);
  await visible(
    page,
    page.getByText(`Starts when you press ${SHOWN} in any program`),
    'the keys in the words of the page, in the Access list',
  );
  assert.equal((await row.locator('.hs-status').innerText()).trim(), 'Not active');
  assert.equal(await helpOf(page, row), 'Test dictation holds these keys.');
  assert.equal(
    await row.getByRole('button', { name: 'Reset' }).count(),
    0,
    'the declared keys have nothing to reset to',
  );
  await registered(page, [KEYS]);
});

test('Reset hands the keys to the next app, and the holder’s keys are refused to another', async () => {
  const page = desktop.page;
  await appPage(page, 'Test dictation');
  const row = keysRow(page, 'Talk');
  await row.getByRole('button', { name: 'Reset' }).click();
  await until(page, 'the keys to go', async () =>
    (await shownKeys(row)) === 'Not set' ? true : null,
  );
  assert.equal((await stateOf('dictation', 'talk'))?.keys, undefined);
  const notes = await until(page, 'the notes hotkey to hold its keys', async () => {
    const state = await stateOf('notes', 'capture');
    return state && !state.takenBy ? state : null;
  });
  assert.equal(notes.keys, KEYS);
  await registered(page, [KEYS]);

  await recordKeys(page, row, KEYS);
  await refusedIn(page, `Test notes holds ${KEYS}.`);
  assert.equal(await shownKeys(row), 'Not set');
  assert.equal((await stateOf('dictation', 'talk'))?.keys, undefined);
});
