/**
 * What a view asks of the window, and what a click inside it allows. A
 * chat slot that takes the place of a composer slot under the same id
 * leaves the room of its composer under its last row. A view deletes a
 * conversation of its app with `hearthscale/sessions/delete` only on a
 * click inside it: called from the view's own code with no click, the
 * request is refused and the conversation stays. A view opens Settings at
 * its own app's page with `hearthscale/ui/open-settings` only on a click
 * inside it, and a request that names another app is refused. The view's
 * code runs here through the main process with no user activation, as
 * Playwright's own `evaluate` runs with one.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import { linkApp, writeApp } from '../../lib/fixtures.ts';
import { launchDesktop, until, viewFrame, visible, type Desktop } from '../../lib/desktop.ts';

let daemon: Daemon;
let desktop: Desktop;

/** The origins of the view of the requests app and of its proxy. */
const VIEW = 'hs-view://requests.view';
const PROXY = 'hs-view://proxy.requests.view';

/** The view of the requests app: `call` answers a request's result or its
 *  failure in words; `place` reserves one slot of a kind under the id
 *  `talk`, below the buttons; and a press of each button makes its
 *  request, its outcome in `window.pressed`. */
const REQUESTS_PAGE = `import {
  App,
  McpUiMessageResultSchema as Answer,
  PostMessageTransport,
} from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Requests', version: '1.0.0' }, {}, { autoResize: false });
window.pressed = {};
window.call = (method, params = {}) =>
  app.request({ method, params }, Answer).then(
    (answer) => ({ ok: answer }),
    (e) => ({ error: e.message }),
  );
window.place = (kind) =>
  window.call('hearthscale/ui/slots', {
    slots: [{ id: 'talk', kind, insets: { left: 0, top: 48, right: 0, bottom: 0 } }],
  });
const button = (id, request) => {
  const press = document.createElement('button');
  press.type = 'button';
  press.id = id;
  press.textContent = id;
  press.addEventListener('click', () => {
    window.pressed[id] = request();
  });
  document.body.append(press);
};
button('delete', () => window.call('hearthscale/sessions/delete', { id: window.target }));
button('settings', () => window.call('hearthscale/ui/open-settings'));
button('settings-of-another', () =>
  window.call('hearthscale/ui/open-settings', { app: 'another' }),
);
await app.connect(new PostMessageTransport(window.parent, window.parent));
window.connected = true;
`;

type Outcome = { ok?: unknown; error?: string };

/** Runs an expression in a document of the shell's window, on its origin,
 *  with no user activation, and answers its value once it settles. */
function quietly<T>(origin: string, expression: string): Promise<T> {
  return desktop.app.evaluate(
    async ({ BrowserWindow }, asked) => {
      const shell = BrowserWindow.getAllWindows().find(
        (w) => !w.isDestroyed() && w.webContents.getURL().includes('/renderer/index.html'),
      );
      if (!shell) throw new Error('the shell window is not open');
      const frame = shell.webContents.mainFrame.framesInSubtree.find(
        (f) => f.origin === asked.origin,
      );
      if (!frame) throw new Error(`no document of ${asked.origin} is loaded`);
      return frame.executeJavaScript(asked.expression, false);
    },
    { origin, expression },
  ) as Promise<T>;
}

/** The outcome of a press of a button of the view, once it settles. */
function pressed(page: Page, id: string): Promise<Outcome> {
  return until(page, `the outcome of ${id}`, () =>
    quietly<Outcome | null>(VIEW, `window.pressed[${JSON.stringify(id)}] ?? null`),
  );
}

before(async () => {
  ({ daemon } = await startWithModel());
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'requests',
        name: 'Test requests',
        version: '1.0.0',
        description: 'An app whose view makes requests of the window.',
        environment: { kind: 'process' },
        uses: ['sessions'],
        agent: { name: 'Requests', model: { kind: 'chat', tools: true }, prompt: ['prompt.md'] },
        surfaces: [
          {
            id: 'main',
            kind: 'view',
            title: 'requests',
            entry: 'views/main.js',
            placements: ['rail'],
          },
        ],
      },
      { 'views/main.js': REQUESTS_PAGE, 'prompt.md': 'You answer requests.' },
    ),
  );
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
  const plate = desktop.page.locator('.hs-rail-plate[aria-label="requests"]');
  await until(desktop.page, 'the requests plate', async () =>
    (await plate.count()) === 1 ? true : null,
  );
  await plate.click();
  await viewFrame(desktop.page, 'requests');
  await until(desktop.page, 'the view to connect', () =>
    quietly<boolean | null>(VIEW, 'window.connected ?? null'),
  );
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

test('a chat slot that takes the place of a composer slot of the same id leaves the room of its composer under its last row', async () => {
  const page = desktop.page;
  const slot = page.locator('.hs-slot[data-slot="talk"]');
  assert.deepEqual(await quietly<Outcome>(VIEW, `window.place('composer')`), { ok: {} });
  await visible(page, slot.locator('.hs-composer'), 'the composer slot');
  assert.deepEqual(await quietly<Outcome>(VIEW, `window.place('chat')`), { ok: {} });
  await visible(page, slot.locator('.hs-chat-scroll'), 'the chat slot');
  await until(page, 'the room of the composer under the rows', async () => {
    const measured = await slot.evaluate((el) => {
      const rows = el.querySelector<HTMLElement>('.hs-chat-scroll');
      const box = el.querySelector<HTMLElement>('.hs-compose-box');
      return rows && box
        ? { room: rows.style.getPropertyValue('--compose-height'), composer: box.offsetHeight }
        : null;
    });
    return measured && measured.composer > 0 && measured.room === `${measured.composer}px`
      ? measured
      : null;
  });
});

test('hearthscale/sessions/delete from a view is refused without a click inside it, and deletes the conversation on one', async () => {
  const page = desktop.page;
  const kept = await daemon.client.sessions.create({ app: 'requests' });
  const gone = await daemon.client.sessions.create({ app: 'requests' });
  const refused = await quietly<Outcome>(
    VIEW,
    `window.call('hearthscale/sessions/delete', { id: ${JSON.stringify(kept.id)} })`,
  );
  assert.match(refused.error ?? '', /runs only on a click inside the view/);
  assert.equal((await daemon.client.sessions.get(kept.id)).id, kept.id, 'the conversation stays');

  await quietly(VIEW, `window.target = ${JSON.stringify(gone.id)}`);
  await (await viewFrame(page, 'requests')).click('#delete');
  assert.deepEqual(await pressed(page, 'delete'), { ok: {} });
  await assert.rejects(() => daemon.client.sessions.get(gone.id), 'the clicked one is gone');
  assert.equal((await daemon.client.sessions.get(kept.id)).id, kept.id);
});

test('hearthscale/ui/open-settings opens Settings at the page of the view’s own app on a click inside it, and names no other app', async () => {
  const page = desktop.page;
  const nav = page.locator('.hs-nav-column:has(input[aria-label="Search settings"])');
  await until(page, 'the last click inside the view to expire', () =>
    quietly<boolean | null>(PROXY, 'navigator.userActivation.isActive ? null : true'),
  );
  const refused = await quietly<Outcome>(VIEW, `window.call('hearthscale/ui/open-settings')`);
  assert.match(refused.error ?? '', /on a click inside the view/);

  const view = await viewFrame(page, 'requests');
  await view.click('#settings-of-another');
  assert.match((await pressed(page, 'settings-of-another')).error ?? '', /takes no params/);
  assert.equal(await nav.isVisible(), false, 'Settings stays closed');

  await view.click('#settings');
  assert.deepEqual(await pressed(page, 'settings'), { ok: {} });
  await visible(
    page,
    nav.locator('.hs-navrow[data-sel="true"]', { hasText: 'Test requests' }),
    'the page of the view’s own app in Settings',
  );
});
