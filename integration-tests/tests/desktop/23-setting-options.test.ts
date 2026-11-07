/**
 * A setting whose values only the computer knows: its manifest names a tool that
 * lists them, and the app's settings page draws them in a picker. The page asks
 * again when the pointer reaches the picker, so a value that arrived a moment ago
 * is there, and a saved value the list no longer holds stays in view. A picked
 * value reaches the backend. The list here is the backend's own, which a test
 * changes, so no device is needed. The list carries no press: the page asks with
 * none, so what needs a press is refused inside its tool, and a button's route
 * does not reach it. An older answer does not replace a newer one. A manifest that
 * names no such tool, one that changes something or reaches out, one its screens
 * may not call, or both ways of listing values, is refused. A setting's layout may
 * name a button, which sits beside its control in its row and runs a tool; a list
 * or a field of several lines fills its row and is refused one. The tool that
 * recommends a kind's models passes the same checks as a setting's list. The platform and
 * the Marketplace's parser refuse each of these in the same words. A button that
 * states a question asks it first, and runs its tool only on a yes.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { MANIFEST_API, linkApp, writeApp } from '../../lib/fixtures.ts';
import { launchDesktop, openSettings, until, visible, type Desktop } from '../../lib/desktop.ts';
import { parseManifest } from '../../../packages/contract/src/index.ts';

const BACKEND = `'use strict';
let ctx;
let options = [
  { value: '', label: 'System default' },
  { value: 'one', label: 'First device' },
];
let failing = null;
let slowNext = 0;
let wiped = 0;
module.exports = {
  activate(context) { ctx = context; },
  tools: {
    async devices() {
      if (failing) throw new Error(failing);
      const answer = options;
      const wait = slowNext;
      slowNext = 0;
      if (wait) await new Promise((done) => setTimeout(done, wait));
      return { options: answer };
    },
    async probe() {
      const label = await ctx.models.discover('hearthd', { task: 'text' }).then(
        () => 'it ran',
        (e) => e.message,
      );
      return { options: [{ value: '', label }] };
    },
    change(input) {
      options = input.options ?? options;
      failing = input.failing ?? null;
      slowNext = input.slowNext ?? 0;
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
  uses: ['models'],
  settings: {
    schema: {
      type: 'object',
      properties: {
        device: { type: 'string', title: 'Device', optionsFrom: 'devices', default: '' },
        reach: { type: 'string', title: 'Reach', optionsFrom: 'probe', default: '' },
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
            actions: [{ tool: 'try_device', title: 'Try it' }],
          },
          { kind: 'property', property: 'reach' },
          {
            kind: 'property',
            property: 'loud',
            actions: [{ tool: 'try_loud', title: 'Try this' }],
          },
          {
            kind: 'property',
            property: 'kept',
            actions: [
              { tool: 'try_loud', title: 'Try first' },
              {
                tool: 'wipe',
                title: 'Wipe',
                confirm: { title: 'Wipe everything?', body: 'This cannot be undone.' },
              },
            ],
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
    { ...tool('probe'), visibility: ['app'] },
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

/** What the platform and the Marketplace's parser each answer of a manifest. */
async function refusals(
  id: string,
  fields: Record<string, unknown>,
): Promise<{ platform: string; parser: string }> {
  const changed = { ...manifest, id, ...fields };
  const dir = await writeApp(daemon, changed, { 'backend.js': BACKEND });
  const platform = await daemon.client.apps.dev(dir).then(
    () => 'linked',
    (e: Error) => e.message,
  );
  try {
    parseManifest({ api: MANIFEST_API, ...changed });
    return { platform, parser: 'parsed' };
  } catch (e) {
    return { platform, parser: (e as Error).message };
  }
}

/** Asserts that both refuse a manifest in these words. */
async function refused(id: string, fields: Record<string, unknown>, words: RegExp): Promise<void> {
  const { platform, parser } = await refusals(id, fields);
  assert.match(platform, words, 'the platform');
  assert.match(parser, words, 'the parser');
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
    (await tip.count()) > 0 &&
    (await tip.innerText()).includes('The window that lists them closed.')
      ? true
      : null,
  );
  await call('change', { options: [{ value: '', label: 'System default' }] });
});

test('the list carries no press, and the route of a button does not reach its tool', async () => {
  const answer = await daemon.client.apps.settingOptions('lister', 'reach');
  const { options } = answer.structured as unknown as { options: { label: string }[] };
  assert.match(options[0]!.label, /only inside a call a person's press started/);
  await assert.rejects(
    daemon.client.apps.settingsTool('lister', 'devices'),
    /has no settings button for devices/,
  );
  await assert.rejects(
    daemon.client.apps.settingOptions('lister', 'names'),
    /has no list for the setting names/,
  );
});

test('an older answer of the list does not replace a newer one', async () => {
  await daemon.client.apps.setSettings('lister', { device: '' });
  await call('change', { options: [{ value: '', label: 'Older' }], slowNext: 2_000 });
  await reach();
  await new Promise((done) => setTimeout(done, 200));
  await call('change', { options: [{ value: '', label: 'Newer' }] });
  await reach();
  await shows('Newer');
  await new Promise((done) => setTimeout(done, 2_500));
  assert.equal((await picker().innerText()).trim(), 'Newer');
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
    JSON.stringify((await call('held')).names) === JSON.stringify(['Parakeet = para keet', 'Sarah'])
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

test('a row holds its buttons in their order', async () => {
  const buttons = desktop.page.locator('[data-row="kept"]').getByRole('button');
  await visible(desktop.page, buttons.last(), 'the buttons of the row');
  assert.deepEqual(
    (await buttons.allInnerTexts()).map((words) => words.trim()),
    ['Try first', 'Wipe'],
  );
});

test('a button on a setting that fills its row, or that names no tool, is refused', async () => {
  const withAction = (property: string, tool: string) => {
    const { settings } = manifest;
    return {
      settings: {
        ...settings,
        layout: [
          {
            title: 'Choices',
            items: Object.keys(settings.schema.properties).map((name) => ({
              kind: 'property',
              property: name,
              ...(name === property && { actions: [{ tool, title: 'Try' }] }),
            })),
          },
        ],
      },
    };
  };
  await refused(
    'lister-list',
    withAction('names', 'try_device'),
    /the setting "names" fills its row and takes no "actions"/,
  );
  await refused(
    'lister-lines',
    withAction('own', 'try_device'),
    /the setting "own" fills its row and takes no "actions"/,
  );
  await refused(
    'lister-none',
    withAction('tone', 'nope'),
    /settings group "Choices" names "nope", which is not declared/,
  );
});

test('a manifest that names no such tool, one that acts, one its screens may not call, or both ways of listing values, is refused', async () => {
  const listing = (device: Record<string, unknown>) => ({
    settings: { schema: { type: 'object', properties: { device } } },
  });
  const from = (optionsFrom: string) =>
    listing({ type: 'string', title: 'Device', optionsFrom, default: '' });
  await refused('absent', from('nope'), /setting "device" names "nope", which is not declared/);
  await refused(
    'both',
    listing({ type: 'string', title: 'Device', enum: ['a'], optionsFrom: 'devices', default: 'a' }),
    /setting "device" names both "enum" and "optionsFrom"/,
  );
  await refused(
    'acts',
    from('wipe'),
    /setting "device" names "wipe", which changes something or reaches out: a list runs with no press/,
  );
  await refused(
    'reaches',
    {
      ...from('fetches'),
      tools: [...manifest.tools, { ...tool('fetches'), outbound: true, visibility: ['app'] }],
    },
    /setting "device" names "fetches", which changes something or reaches out/,
  );
  await refused(
    'pressed',
    {
      ...from('person_only'),
      tools: [...manifest.tools, { ...tool('person_only'), visibility: ['person'] }],
    },
    /setting "device" names "person_only", which the app's screens may not call/,
  );
});

test('a tool that recommends models and acts, or that no screen may call, is refused', async () => {
  const need = (recommend: string) => ({
    models: { transcription: { required: false, recommend } },
  });
  await refused(
    'names-no-tool',
    need('nope'),
    /the transcription model names "nope", which is not declared/,
  );
  await refused(
    'recommends-and-acts',
    need('wipe'),
    /the transcription model names "wipe", which changes something or reaches out/,
  );
  await refused(
    'recommends-unseen',
    {
      ...need('person_only'),
      tools: [...manifest.tools, { ...tool('person_only'), visibility: ['person'] }],
    },
    /the transcription model names "person_only", which the app's screens may not call/,
  );
});
