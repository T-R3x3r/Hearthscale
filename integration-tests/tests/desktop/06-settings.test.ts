/**
 * The settings mode shows the daemon's state and writes through it: the
 * nav lists the fixed pages and every installed app under its
 * group; Providers draws each provider the daemon holds with its status
 * and model count, the scripted provider's address and switches, the
 * Server supervision's own words for this device, and the role the chat
 * runs on; a switch flipped there changes the provider in the daemon. An
 * app's page shows its facts, and its Disable and Enable reach the daemon
 * and the sidebar.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { ENGINE_PORT, startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { linkApp, railChatApp, writeApp } from '../../lib/fixtures.ts';
import {
  composer,
  launchDesktop,
  openSettings,
  until,
  visible,
  type Desktop,
} from '../../lib/desktop.ts';
import type { ProviderSummary } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;
let card: string;
let desktop: Desktop;
let scripted: ProviderSummary;

const STATUS_WORDS: Record<ProviderSummary['status'], string> = {
  ready: 'Ready',
  unreachable: 'Not reachable',
  unauthenticated: 'Not signed in',
  error: 'Not usable',
  stopped: 'Installed, not running',
};

before(async () => {
  ({ daemon, model, card } = await startWithModel());
  await railChatApp(daemon, 'journal');
  await railChatApp(daemon, 'atlas');
  await linkApp(
    daemon,
    await writeApp(daemon, {
      id: 'helper-kit',
      name: 'Helper kit',
      version: '2.1.0',
      description: 'A headless app that brings nothing but its name.',
    }),
  );
  scripted = (await daemon.client.providers.list()).find((p) => p.label === 'Scripted')!;
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
  await visible(desktop.page, composer(desktop.page), 'the composer');
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

test('the nav lists the fixed pages, then every app under Apps', async () => {
  const page = desktop.page;
  await openSettings(page);
  const column = page.locator('.hs-nav-column');
  await visible(page, column.locator('.hs-navrow').first(), 'the settings nav');
  assert.deepEqual(await column.locator('.hs-navhead').allInnerTexts(), [
    'General',
    'Platform',
    'Apps',
  ]);
  const named = (await daemon.client.apps.list()).map((a) => a.manifest.name);
  assert.deepEqual([...named].sort(), ['Helper kit', 'Test atlas', 'Test journal']);
  assert.deepEqual(await column.locator('.hs-navrow').allInnerTexts(), [
    'General',
    'Appearance',
    'Keybindings',
    'Providers',
    'Model API',
    'Permissions',
    'Connectors',
    'Memory',
    'File search',
    'Skills',
    'Sensors',
    'Privacy',
    ...named,
  ]);
});

test('Providers lists every provider the daemon holds, with its status and models', async () => {
  const page = desktop.page;
  await openSettings(page, 'Providers');
  const providers = await daemon.client.providers.list();
  const { cards } = await daemon.client.models.list();
  for (const p of providers) {
    const id = p.kind === 'hearthd' && !p.remote ? 'device' : p.id;
    const row = page.locator(`[data-row="${id}"]`);
    await visible(page, row, `the row of ${p.label}`);
    const title = (await row.locator('.hs-setting-title').innerText()).trim();
    assert.equal(title, p.kind === 'hearthd' && !p.remote ? 'This device' : p.label);
    const count = cards.filter((c) => c.provider === p.id && c.state === 'ready').length;
    const value =
      p.status === 'ready'
        ? `${STATUS_WORDS.ready}, ${count} model${count === 1 ? '' : 's'}`
        : STATUS_WORDS[p.status];
    const shown = (await row.locator('.hs-setting-value').innerText()).trim();
    assert.equal(shown.split('\n')[0], value, p.label);
  }
});

test('the scripted provider shows its address, its switches and its model', async () => {
  const page = desktop.page;
  const row = page.locator(`[data-row="${scripted.id}"]`);
  const value = row.locator('.hs-setting-value');
  assert.equal((await value.innerText()).trim().split('\n')[0], 'Ready, 1 model');
  await visible(page, value.getByRole('button', { name: 'Check again' }), 'the check in its row');
  await visible(page, value.getByRole('button', { name: 'Remove' }), 'the removal in its row');
  const cloud = page.locator('.hs-settings-content');
  assert.ok(
    (await cloud.locator('.hs-settings-section').allInnerTexts())
      .map((t) => t.trim())
      .includes('Cloud'),
    'the provider sits under Cloud',
  );
  const address = page.locator(`[data-row="${scripted.id}-url"] input`);
  assert.equal(await address.inputValue(), model.url);
  const tools = page.locator(`[data-row="${scripted.id}-tools"] [role="switch"]`);
  const vision = page.locator(`[data-row="${scripted.id}-vision"] [role="switch"]`);
  assert.equal(await tools.getAttribute('aria-checked'), 'true');
  assert.equal(await vision.getAttribute('aria-checked'), 'false');

  const { cards } = await daemon.client.models.list();
  const chatCard = cards.find((c) => c.id === card)!;
  const role = page.locator('[data-row="role-chat"]');
  assert.equal((await role.locator('.hs-select').innerText()).trim(), chatCard.label);
});

test('this device’s row says what the Server supervision sees', async () => {
  const page = desktop.page;
  const state = await page.evaluate(() =>
    (
      window as unknown as { hearthscale: { server: { state(): Promise<unknown> } } }
    ).hearthscale.server.state(),
  );
  assert.deepEqual(
    state,
    { kind: 'conflict', reason: `port ${ENGINE_PORT} is held by another program` },
    'the test holds the engine port, so supervision reports the conflict',
  );
  const row = page.locator('[data-row="device"]');
  assert.equal(
    (await row.locator('.hs-setting-sub').innerText()).trim(),
    `port ${ENGINE_PORT} is held by another program`,
  );
  assert.equal(
    await page.getByRole('button', { name: 'Settings in the Server' }).count(),
    0,
    'no Server window is offered while no Server runs here',
  );
});

test('a switch flipped on Providers changes the provider in the daemon', async () => {
  const page = desktop.page;
  const vision = page.locator(`[data-row="${scripted.id}-vision"] [role="switch"]`);
  await vision.click();
  await until(page, 'the daemon to mark the provider as reading pictures', async () => {
    const now = (await daemon.client.providers.list()).find((p) => p.id === scripted.id);
    return now?.vision === true ? now : null;
  });
  await until(page, 'the switch to show on', async () =>
    (await vision.getAttribute('aria-checked')) === 'true' ? true : null,
  );
  await vision.click();
  await until(page, 'the daemon to clear it again', async () => {
    const now = (await daemon.client.providers.list()).find((p) => p.id === scripted.id);
    return now?.vision === false ? now : null;
  });
});

test('an app’s page shows its facts, and Disable and Enable reach the daemon', async () => {
  const page = desktop.page;
  await page.locator('.hs-nav-column .hs-navrow', { hasText: 'Test atlas' }).click();
  const head = page.locator('.hs-page .hs-sethead');
  await visible(page, head, 'the app’s page');
  assert.equal(await head.locator('.hs-settings-name').innerText(), 'Test atlas');
  assert.equal(await head.locator('.hs-settings-sub').innerText(), 'A test chat app named atlas.');
  const record = await daemon.client.apps.get('atlas');
  const facts = Object.fromEntries(
    await page
      .locator('.hs-page .hs-fact-row')
      .evaluateAll((rows) =>
        rows.map((r) => [
          r.querySelector('.hs-fact-label')?.textContent ?? '',
          (r.querySelector('.hs-fact-value') as HTMLElement | null)?.innerText.trim() ?? '',
        ]),
      ),
  ) as Record<string, string>;
  assert.equal(facts.State, 'Enabled');
  assert.equal(facts.Type, 'App');
  assert.equal(facts.Version, '1.0.0');
  assert.equal(facts['Linked from'], record.devPath);

  await head.getByRole('button', { name: 'Disable' }).click();
  await until(page, 'the daemon to disable the app', async () =>
    (await daemon.client.apps.get('atlas')).state === 'disabled' ? true : null,
  );
  await until(page, 'the page to say it is switched off', async () =>
    (await page.locator('.hs-page .hs-fact-row', { hasText: 'State' }).innerText()).includes(
      'Switched off',
    )
      ? true
      : null,
  );
  await head.getByRole('button', { name: 'Enable' }).click();
  await until(page, 'the daemon to enable it again', async () =>
    (await daemon.client.apps.get('atlas')).state === 'enabled' ? true : null,
  );
});

test('a headless app’s page names its type', async () => {
  const page = desktop.page;
  await page.locator('.hs-nav-column .hs-navrow', { hasText: 'Helper kit' }).click();
  await until(page, 'the headless app’s page', async () =>
    (await page.locator('.hs-page .hs-sethead .hs-settings-name').innerText()) === 'Helper kit'
      ? true
      : null,
  );
  const type = page.locator('.hs-page .hs-fact-row', { hasText: /^Type/ });
  assert.equal((await type.locator('.hs-fact-value').innerText()).trim(), 'Headless app');
  const version = page.locator('.hs-page .hs-fact-row', { hasText: 'Version' });
  assert.equal((await version.locator('.hs-fact-value').innerText()).trim(), '2.1.0');
});
