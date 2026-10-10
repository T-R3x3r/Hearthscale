/**
 * The desktop client meets a daemon that is already running: it reads the
 * discovery file on the data root it is given, registers one attachment
 * with the bootstrap token (the daemon lists it and its authority log
 * records it), and draws the rail with the apps the daemon holds that
 * place a surface in it, an app linked while it runs included. Quitting
 * detaches it and leaves the daemon serving.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import { linkApp, railChatApp, writeApp } from '../../lib/fixtures.ts';
import { actOf, composer, launchDesktop, until, visible, type Desktop } from '../../lib/desktop.ts';
import { discoveryFile } from '../../lib/attach.ts';

let daemon: Daemon;
let desktop: Desktop | null = null;
let harnessSurface: string;
let clientSurface: string;
let authorityBefore: number;

/** The words the empty chat greets with, one per new conversation. */
const GREETINGS = [
  'Ready when you are.',
  "What's on the agenda today?",
  'What should we work on?',
  "What's on your mind?",
];

before(async () => {
  ({ daemon } = await startWithModel());
  harnessSurface = daemon.surfaceId;
  await railChatApp(daemon, 'alpha');
  await railChatApp(daemon, 'beta');
  await linkApp(
    daemon,
    await writeApp(daemon, {
      id: 'gamma-headless',
      name: 'Gamma headless',
      version: '1.0.0',
      description: 'A headless app, which places no surface.',
    }),
  );
  authorityBefore = (await daemon.client.authority()).length;
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

test('the client attaches to the daemon on its data root through the discovery file', async () => {
  const before = discoveryFile(daemon.dataRoot)!.parsed;
  assert.equal(before.pid, daemon.process.pid);
  assert.equal(before.port, daemon.port);
  const hello = await daemon.client.hello();
  assert.deepEqual(
    hello.attachments.map((a) => a.id),
    [harnessSurface],
    'only the harness is attached before the launch',
  );

  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
  const line = await desktop.waitForLog(/attached to the daemon on /);
  assert.equal(line.trim(), `attached to the daemon on ${daemon.url}`);
  assert.equal(
    desktop.log.some((l) => /started the daemon on /.test(l)),
    false,
    'no daemon of its own is started',
  );

  const attached = await until(desktop.page, 'the daemon to list a second attachment', async () => {
    const now = await daemon.client.hello();
    return now.attachments.length === 2 ? now.attachments : null;
  });
  const client = attached.find((a) => a.id !== harnessSurface);
  assert.ok(client, 'the client holds an attachment of its own');
  assert.deepEqual(client, { id: client.id, commands: true });
  clientSurface = client.id;

  const acts = (await daemon.client.authority()).slice(authorityBefore);
  const registered = acts.filter((e) => e.type === 'surface.registered');
  assert.equal(registered.length, 1, 'one registration for one window');
  assert.deepEqual(actOf(registered[0]!), {
    type: 'surface.registered',
    id: clientSurface,
    commands: true,
  });

  const state = await desktop.page.evaluate(() => window.hearthscale.platform.daemon());
  assert.deepEqual(state, {
    kind: 'running',
    url: daemon.url,
    instanceId: hello.instanceId,
    owned: false,
  });

  assert.deepEqual(
    discoveryFile(daemon.dataRoot)!.parsed,
    before,
    'the discovery file is the daemon’s, untouched',
  );
});

test('the client keeps its own files under the home it runs in', async () => {
  assert.ok(desktop);
  const root = join(desktop.localAppData, 'Hearthscale');
  for (const dir of ['desktop', join('shared', 'themes'), join('shared', 'icons')]) {
    assert.ok(existsSync(join(root, dir)), `${dir} is created under the temporary LOCALAPPDATA`);
  }
  const sharedDir = await desktop.page.evaluate(() => window.hearthscale.themesDir);
  assert.equal(sharedDir.toLowerCase(), join(desktop.sharedDir, 'themes').toLowerCase());
});

/** The names of the apps on the rail, in its order. */
const railApps = (page: Page) =>
  page
    .locator('.hs-rail-plate')
    .evaluateAll((plates) => plates.map((plate) => plate.getAttribute('aria-label')));

test('the rail shows every linked app with a rail surface, and no headless app', async () => {
  assert.ok(desktop);
  const page = desktop.page;
  await until(page, 'two app plates on the rail', async () =>
    (await railApps(page)).length === 2 ? true : null,
  );
  assert.deepEqual(await railApps(page), ['alpha', 'beta']);
  assert.equal(await page.getByText('Gamma headless').count(), 0, 'a headless app has no plate');

  // The rail's first app opens on its empty chat.
  const crumb = page.locator('.hs-lane-crumb-app');
  await visible(page, crumb, 'the app in the lane');
  assert.equal(await crumb.innerText(), 'alpha');
  await visible(page, composer(page), 'the chat composer');
  const greeting = await page.locator('.hs-chat-greeting').innerText();
  assert.ok(GREETINGS.includes(greeting), `the empty chat greets: ${greeting}`);
  assert.equal(
    await page.locator('.hs-composer-placeholder').innerText(),
    'Ask anything, @ to add a file, / for a command or a skill',
  );

  // The other app opens on a press of its plate, as a tab beside the
  // first, on its own empty chat.
  await page.locator('.hs-rail-plate[aria-label="beta"]').click();
  const shown = page.locator('.hs-lane-tab[data-sel="true"] .hs-tab-label');
  await until(page, 'beta on screen', async () =>
    (await shown.innerText()) === 'beta' ? true : null,
  );
});

test('an app linked while the client runs appears on the rail', async () => {
  assert.ok(desktop);
  const page = desktop.page;
  await railChatApp(daemon, 'delta');
  await until(page, 'the delta plate', async () =>
    (await railApps(page)).includes('delta') ? true : null,
  );
  assert.deepEqual(await railApps(page), ['alpha', 'beta', 'delta']);
});

test('a session started elsewhere opens in its app’s tab, as a notification’s click opens it', async () => {
  assert.ok(desktop);
  const page = desktop.page;
  const session = await daemon.client.sessions.create({ app: 'alpha', title: 'Planned elsewhere' });
  await desktop.app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.getAllWindows()[0]!.webContents.send('hs:open-session', id);
  }, session.id);
  // The lane is a strip by now: the tab in front carries the title after
  // its app's name, as a lone tab's breadcrumb does.
  const title = page.locator('.hs-lane-tab[data-sel="true"] .hs-lane-crumb-title');
  await until(page, 'the session title in the lane', async () =>
    (await title.innerText()) === 'Planned elsewhere' ? true : null,
  );
  assert.equal((await daemon.client.sessions.get(session.id)).app, 'alpha');
});

test('quitting detaches the client and leaves the daemon serving', async () => {
  assert.ok(desktop);
  const { clean } = await desktop.quit();
  assert.equal(clean, true, 'the client quit within the bound');
  assert.equal(desktop.exited(), true, 'the Electron process ended');

  const hello = await daemon.client.hello();
  assert.deepEqual(
    hello.attachments.map((a) => a.id),
    [harnessSurface],
    'the client’s attachment is gone',
  );
  const detached = (await daemon.client.authority())
    .slice(authorityBefore)
    .filter((e) => e.type === 'surface.detached');
  assert.deepEqual(
    detached.map(actOf),
    [{ type: 'surface.detached', id: clientSurface, reason: 'detached' }],
    'the client detached itself rather than timing out',
  );
  const file = discoveryFile(daemon.dataRoot)!.parsed;
  assert.equal(file.pid, daemon.process.pid, 'the daemon still owns its data root');
  assert.equal(daemon.process.exitCode, null, 'the daemon keeps running');
  await desktop.close();
  desktop = null;
});
