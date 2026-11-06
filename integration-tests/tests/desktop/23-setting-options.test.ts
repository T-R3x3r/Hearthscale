/**
 * A setting whose values only the computer knows: its manifest names a tool that
 * lists them, and the app's settings page draws them in a picker. The page asks
 * again when the pointer reaches the picker, so a value that arrived a moment ago
 * is there, and a saved value the list no longer holds stays in view. A picked
 * value reaches the backend. The list here is the backend's own, which a test
 * changes, so no device is needed. A manifest that names no such tool, or both
 * ways of listing values, is refused. A setting's layout may name a button, which
 * sits beside its control in its row and runs a tool; a list or a field of several
 * lines fills its row and is refused one. A button that states a question asks it
 * first, and runs its tool only on a yes.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { linkApp, writeApp } from '../../lib/fixtures.ts';
import { launchDesktop, openSettings, until, visible, type Desktop } from '../../lib/desktop.ts';

const BACKEND = `'use strict';
let ctx;
let options = [
  { value: '', label: 'System default' },
  { value: 'one', label: 'First device' },
];
let failing = null;
let wiped = 0;
module.exports = {
  activate(context) { ctx = context; },
  tools: {
    devices() {
      if (failing) throw new Error(failing);
      return { options };
    },
    change(input) {
      options = input.options ?? options;
      failing = input.failing ?? null;
      return { changed: true };
    },
    picked: async () => ({ device: (await ctx.settings.get()).device }),
    held: async () => await ctx.settings.get(),
    try_device: () => 'The device answered.',
    try_loud: () => 'The switch answered.',
    wipe() {
      wiped += 1;
      return 'Everything went.';
    },
    wipes: () => ({ wiped }),
  },
};
`;

const tool = (name: string) => ({
  name,
  title: name,
  description: `Does ${name}.`,
  input: { type: 'object', properties: {} },
  mutating: false,
  outbound: false,
});

const manifest = {
  id: 'lister',
  name: 'Test lister',
  version: '1.0.0',
  description: 'Lists what only the computer knows.',
  environment: { kind: 'process' },
  settings: {
    schema: {
      type: 'object',
      properties: {
        device: { type: 'string', title: 'Device', optionsFrom: 'devices', default: '' },
        names: {
          type: 'array',
          title: 'Names',
          items: { type: 'string', maxLength: 20 },
          maxItems: 3,
          placeholder: 'Add a name',
          default: [],
        },
        tone: { type: 'string', title: 'Tone', enum: ['Plain', 'Own'], default: 'Plain' },
        loud: { type: 'boolean', title: 'Loud', default: false },
        kept: { type: 'boolean', title: 'Keep things', default: true },
        own: {
          type: 'string',
          title: 'Own tone',
          multiline: true,
          placeholder: 'Write your own',
          default: '',
        },
      },
    },
    layout: [
      {
        title: 'Choices',
        items: [
          {
            kind: 'property',
            property: 'device',
            action: { tool: 'try_device', title: 'Try it' },
          },
          { kind: 'property', property: 'loud', action: { tool: 'try_loud', title: 'Try this' } },
          {
            kind: 'property',
            property: 'kept',
            action: {
              tool: 'wipe',
              title: 'Wipe',
              confirm: { title: 'Wipe everything?', body: 'This cannot be undone.' },
            },
          },
          { kind: 'property', property: 'names' },
          { kind: 'property', property: 'tone' },
          { kind: 'property', property: 'own', when: { property: 'tone', is: 'Own' } },
        ],
      },
    ],
  },
  tools: [
    { ...tool('devices'), visibility: ['app'] },
    { ...tool('try_device'), visibility: ['app'] },
    { ...tool('try_loud'), visibility: ['app'] },
    { ...tool('wipe'), visibility: ['app'], mutating: true },
    tool('wipes'),
    { ...tool('change'), input: { type: 'object', additionalProperties: true } },
    tool('picked'),
    tool('held'),
  ],
  capabilities: { tools: ['change', 'picked', 'held', 'wipes'] },
};

let daemon: Daemon;
let desktop: Desktop;

before(async () => {
  daemon = await startDaemon();
  await linkApp(daemon, await writeApp(daemon, manifest, { 'backend.js': BACKEND }));
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
  await openSettings(desktop.page);
  await desktop.page.locator('.hs-nav-column .hs-navrow', { hasText: 'Test lister' }).click();
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

const call = async (name: string, input: Record<string, unknown> = {}) =>
  (await daemon.client.capabilities.call('lister', `lister_${name}`, input))
    .structured as unknown as Record<string, unknown>;

const picker = () => desktop.page.getByRole('button', { name: 'Device', exact: true });

/** Reaches the picker, so the page asks for the list again. */
async function reach(): Promise<void> {
  await desktop.page.mouse.move(0, 0);
  await picker().hover();
}

async function shows(words: string): Promise<void> {
  await until(desktop.page, `the picker to show ${words}`, async () =>
    (await picker().innerText()).trim() === words ? true : null,
  );
}

test('the page lists what the tool answers, and a pick reaches the backend', async () => {
  const page = desktop.page;
  await visible(page, picker(), 'the picker');
  await shows('System default');
  await picker().click();
  await page.getByRole('menuitemcheckbox', { name: 'First device' }).click();
  await shows('First device');
  await until(page, 'the backend to hear the pick', async () =>
    (await call('picked')).device === 'one' ? true : null,
  );
});

test('a value that arrives shows when the pointer reaches the picker', async () => {
  const page = desktop.page;
  await call('change', {
    options: [
      { value: '', label: 'System default' },
      { value: 'one', label: 'First device' },
      { value: 'two', label: 'Second device' },
    ],
  });
  await reach();
  await until(page, 'the new value in the menu', async () => {
    await picker().click();
    const found = await page.getByRole('menuitemcheckbox', { name: 'Second device' }).count();
    await page.keyboard.press('Escape');
    return found > 0 ? true : null;
  });
});

test('a saved value the list no longer holds stays in view, as not available', async () => {
  await call('change', { options: [{ value: '', label: 'System default' }] });
  await reach();
  await shows('Not available');
});

test('a list the tool cannot give leaves the value, and says why', async () => {
  const page = desktop.page;
  await call('change', { failing: 'The window that lists them closed.' });
  await reach();
  const tip = page.locator('.hs-floating-tip');
  await until(page, 'the reason in a tip', async () =>
    (await tip.count()) > 0 && (await tip.innerText()).includes('The window that lists them closed.')
      ? true
      : null,
  );
  await call('change', { options: [{ value: '', label: 'System default' }] });
});

test('a list setting adds an entry as a chip, and a press takes it away', async () => {
  const page = desktop.page;
  const field = page.getByRole('textbox', { name: 'Names', exact: true });
  await visible(page, field, 'the field of the list');
  await field.fill('Parakeet = para keet');
  await field.press('Enter');
  await field.fill('Sarah');
  await field.press('Enter');
  await until(page, 'the backend to hold both', async () =>
    JSON.stringify((await call('held')).names) ===
    JSON.stringify(['Parakeet = para keet', 'Sarah'])
      ? true
      : null,
  );
  await page.locator('.hs-list-setting-chips .hs-chip', { hasText: 'Sarah' }).click();
  await until(page, 'the backend to hold one', async () =>
    JSON.stringify((await call('held')).names) === JSON.stringify(['Parakeet = para keet'])
      ? true
      : null,
  );
  assert.equal(await field.inputValue(), '');
});

test('a row shows by another setting, and a field of several lines saves when it loses the focus', async () => {
  const page = desktop.page;
  const own = page.getByLabel('Own tone', { exact: true });
  assert.equal(await own.count(), 0, 'it stays hidden at first');
  await page.getByRole('button', { name: 'Tone', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Own' }).click();
  await visible(page, own, 'the row once the other setting holds its value');
  await own.fill('First line\nSecond line');
  await own.blur();
  await until(page, 'the backend to hold the lines', async () =>
    (await call('held')).own === 'First line\nSecond line' ? true : null,
  );
  await page.getByRole('button', { name: 'Tone', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Plain' }).click();
  await until(page, 'the row to go', async () => ((await own.count()) === 0 ? true : null));
  assert.equal((await call('held')).own, 'First line\nSecond line', 'it keeps its value');
});

test('a button a setting names sits in its row beside the control and runs its tool', async () => {
  const page = desktop.page;
  for (const [row, title, words] of [
    ['device', 'Try it', 'The device answered.'],
    ['loud', 'Try this', 'The switch answered.'],
  ] as const) {
    const button = page.locator(`[data-row="${row}"]`).getByRole('button', { name: title });
    await visible(page, button, `the button in the row of ${row}`);
    await button.click();
    const tip = page.locator('.hs-floating-tip');
    await until(page, `the answer of ${title} in its tip`, async () =>
      (await tip.count()) > 0 && (await tip.innerText()).includes(words) ? true : null,
    );
  }
  assert.equal(
    await page.locator('.hs-settings-actions', { hasText: 'Try' }).count(),
    0,
    'no row holds a button alone',
  );
});

test('a button that states a question asks it first, and runs its tool only on a yes', async () => {
  const page = desktop.page;
  const button = page.locator('[data-row="kept"]').getByRole('button', { name: 'Wipe' });
  const dialog = page.getByRole('dialog').filter({ hasText: 'Wipe everything?' });
  await visible(page, button, 'the button in the row');
  await button.click();
  await visible(page, dialog, 'the question');
  assert.deepEqual(await call('wipes'), { wiped: 0 }, 'nothing runs while it asks');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await until(page, 'the question to go', async () => ((await dialog.count()) === 0 ? true : null));
  assert.deepEqual(await call('wipes'), { wiped: 0 }, 'Cancel runs nothing');
  await button.click();
  await dialog.getByRole('button', { name: 'Wipe' }).click();
  await until(page, 'the tool to run', async () =>
    (await call('wipes')).wiped === 1 ? true : null,
  );
  assert.deepEqual(await daemon.client.asks.list(), [], 'the yes is enough: no card asks again');
  const tip = page.locator('.hs-floating-tip');
  await until(page, 'the answer in its tip', async () =>
    (await tip.count()) > 0 && (await tip.innerText()).includes('Everything went.') ? true : null,
  );
});

test('a button on a setting that fills its row, or that names no tool, is refused', async () => {
  const refusal = async (id: string, property: string, tool: string) => {
    const { settings } = manifest;
    const dir = await writeApp(
      daemon,
      {
        ...manifest,
        id,
        settings: {
          ...settings,
          layout: [
            {
              title: 'Choices',
              items: Object.keys(settings.schema.properties).map((name) => ({
                kind: 'property',
                property: name,
                ...(name === property && { action: { tool, title: 'Try' } }),
              })),
            },
          ],
        },
      },
      { 'backend.js': BACKEND },
    );
    return daemon.client.apps.dev(dir).then(
      () => 'linked',
      (e: Error) => e.message,
    );
  };
  assert.match(
    await refusal('lister-list', 'names', 'try_device'),
    /the setting "names" fills its row and takes no "action"/,
  );
  assert.match(
    await refusal('lister-lines', 'own', 'try_device'),
    /the setting "own" fills its row and takes no "action"/,
  );
  assert.match(
    await refusal('lister-none', 'tone', 'nope'),
    /settings group "Choices" names "nope", which is not declared/,
  );
});

test('a manifest that names no such tool, or both ways of listing values, is refused', async () => {
  const refusal = async (id: string, device: Record<string, unknown>) => {
    const dir = await writeApp(
      daemon,
      {
        ...manifest,
        id,
        settings: { schema: { type: 'object', properties: { device } } },
      },
      { 'backend.js': BACKEND },
    );
    return daemon.client.apps.dev(dir).then(
      () => 'linked',
      (e: Error) => e.message,
    );
  };
  assert.match(
    await refusal('absent', { type: 'string', title: 'Device', optionsFrom: 'nope', default: '' }),
    /setting "device" names "nope", which is not declared/,
  );
  assert.match(
    await refusal('both', {
      type: 'string',
      title: 'Device',
      enum: ['a'],
      optionsFrom: 'devices',
      default: 'a',
    }),
    /setting "device" names both "enum" and "optionsFrom"/,
  );
});
