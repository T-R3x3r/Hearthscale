/**
 * A view's life in the window across what loads it again. A change of its
 * app's code, as `hearthscale dev` makes it, ends the view on the platform,
 * and the window loads it again in its place with the state it saved last;
 * a view that reloads itself connects again as a new document and reads
 * the state it saved last; and a form in a view submits, its `submit`
 * handler runs, and the frame goes nowhere. In a rail tab, a conversation
 * the view's first chat slot names, or null for a new one, becomes the
 * tab's, and a slot that names none shows the tab's and the view hears it.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Frame, Page } from 'playwright-core';
import { openStream, type Stream } from '../../lib/attach.ts';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import { linkApp, writeApp } from '../../lib/fixtures.ts';
import { launchDesktop, until, type Desktop } from '../../lib/desktop.ts';
import type { PlatformEvent } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let desktop: Desktop;
let stream: Stream;
let reloaderDir = '';

/** The view of the reloader app, built `build`: once connected it states
 *  its build, the state its host context gave it and `call`, which answers
 *  a request's result or its failure in words; its form counts each
 *  `submit`, and keeps the default when `prevent` is false. */
const reloaderPage = (build: string) => `import {
  App,
  McpUiMessageResultSchema as Answer,
  PostMessageTransport,
} from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Reloader', version: '1.0.0' }, {}, { autoResize: false });
const form = document.createElement('form');
form.id = 'form';
const field = document.createElement('input');
field.name = 'q';
field.value = 'words';
const go = document.createElement('button');
go.type = 'submit';
go.id = 'go';
go.textContent = 'Go';
form.append(field, go);
document.body.append(form);
window.submitted = 0;
window.prevent = true;
form.addEventListener('submit', (event) => {
  window.submitted += 1;
  if (window.prevent) event.preventDefault();
});
window.call = (method, params = {}) =>
  app.request({ method, params }, Answer).then(
    (answer) => ({ ok: answer }),
    (e) => ({ error: e.message }),
  );
await app.connect(new PostMessageTransport(window.parent, window.parent));
window.state = app.getHostContext()['hearthscale/widgetState'] ?? null;
window.build = ${JSON.stringify(build)};
`;

/** The view of the talker app: it reserves a chat slot over the page
 *  with the conversation `place` names, none until it is called, and
 *  keeps every `slot-session` it hears. */
const TALKER_PAGE = `import {
  App,
  McpUiMessageResultSchema as Answer,
  PostMessageTransport,
} from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Talker', version: '1.0.0' }, {}, { autoResize: false });
window.heard = [];
app.fallbackNotificationHandler = async (note) => {
  if (note.method === 'hearthscale/ui/slot-session') window.heard.push(note.params);
};
window.place = (named) =>
  app.request(
    {
      method: 'hearthscale/ui/slots',
      params: {
        slots: [
          {
            id: 'chat',
            kind: 'chat',
            ...(named.length > 0 && { session: named[0] }),
            insets: { left: 0, top: 0, right: 0, bottom: 0 },
          },
        ],
      },
    },
    Answer,
  );
await app.connect(new PostMessageTransport(window.parent, window.parent));
window.connected = true;
`;

type ReloaderView = {
  build?: string;
  state: unknown;
  submitted: number;
  prevent: boolean;
  call(method: string, params?: Record<string, unknown>): Promise<{ ok?: unknown; error?: string }>;
};

type TalkerView = {
  connected?: boolean;
  heard: { id: string; session: string | null }[];
  place(named: (string | null)[]): Promise<unknown>;
};

/** The frame of an app's view that holds a value, once one does. */
function frameWhere(page: Page, app: string, holds: string): Promise<Frame> {
  return until(page, `the view of ${app} where ${holds}`, async () => {
    for (const frame of page.frames()) {
      if (!frame.url().startsWith(`hs-view://${app}.view/`)) continue;
      if (await frame.evaluate(holds).catch(() => false)) return frame;
    }
    return null;
  });
}

/** Opens an app from its rail plate. */
async function openRail(page: Page, app: string): Promise<void> {
  const plate = page.locator(`.hs-rail-plate[aria-label="${app}"]`);
  await until(page, `the ${app} plate`, async () => ((await plate.count()) === 1 ? true : null));
  await plate.click();
}

/** The conversation the window reports for the talker's tab: an id, or
 *  null for a new one, once a report from `from` on holds `holds`. */
async function tabSession(
  holds: (session: string | null) => boolean,
  from: number,
): Promise<string | null> {
  const event = (await stream.waitFor(
    (e) => {
      if (e.type !== 'workspace.changed') return false;
      const tab = e.workspace.tiles.flatMap((t) => t.tabs).find((t) => t.app === 'talker');
      return tab !== undefined && holds(tab.session ?? null);
    },
    'the talker tab’s conversation',
    30_000,
    from,
  )) as Extract<PlatformEvent, { type: 'workspace.changed' }>;
  return (
    event.workspace.tiles.flatMap((t) => t.tabs).find((t) => t.app === 'talker')?.session ?? null
  );
}

before(async () => {
  ({ daemon } = await startWithModel());
  reloaderDir = await writeApp(
    daemon,
    {
      id: 'reloader',
      name: 'Test reloader',
      version: '1.0.0',
      description: 'An app whose view loads again.',
      environment: { kind: 'process' },
      uses: ['store'],
      surfaces: [
        {
          id: 'main',
          kind: 'view',
          title: 'reloader',
          entry: 'views/main.js',
          placements: ['rail'],
        },
      ],
    },
    { 'views/main.js': reloaderPage('first') },
  );
  await linkApp(daemon, reloaderDir);
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'talker',
        name: 'Test talker',
        version: '1.0.0',
        description: 'An app whose view places the chat.',
        environment: { kind: 'process' },
        agent: { name: 'Talker', model: { kind: 'chat', tools: true }, prompt: ['prompt.md'] },
        surfaces: [
          {
            id: 'chat',
            kind: 'view',
            title: 'talker',
            entry: 'views/chat.js',
            placements: ['rail'],
          },
        ],
      },
      { 'views/chat.js': TALKER_PAGE, 'prompt.md': 'You are the talker.' },
    ),
  );
  stream = await openStream(daemon.url, daemon.token);
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
  await openRail(desktop.page, 'reloader');
});

after(async () => {
  await stream?.close();
  await desktop?.close();
  await daemon?.stop();
});

test('a change of the app’s code loads its open view again in its place, with the state it saved last, and its requests answer', async () => {
  const page = desktop.page;
  const first = await frameWhere(page, 'reloader', `window.build === 'first'`);
  const saved = await first.evaluate(() =>
    (window as unknown as ReloaderView).call('hearthscale/ui/set-widget-state', {
      state: { kept: 1 },
    }),
  );
  assert.deepEqual(saved, { ok: {} });
  await writeFile(join(reloaderDir, 'views', 'main.js'), reloaderPage('second'));
  const second = await frameWhere(page, 'reloader', `window.build === 'second'`);
  assert.deepEqual(
    await second.evaluate(() => (window as unknown as ReloaderView).state),
    { kept: 1 },
    'the view starts with the state it saved',
  );
  assert.deepEqual(
    await second.evaluate(() =>
      (window as unknown as ReloaderView).call('hearthscale/store/get', { key: 'k' }),
    ),
    { ok: { value: null } },
    'the view reloaded under its new instance answers',
  );
});

test('a view that reloads itself connects again, reads the state it saved last, and its requests answer', async () => {
  const page = desktop.page;
  const view = await frameWhere(page, 'reloader', `window.build === 'second'`);
  await view.evaluate(() =>
    (window as unknown as ReloaderView).call('hearthscale/ui/set-widget-state', {
      state: { kept: 2 },
    }),
  );
  await view.evaluate(() => location.reload()).catch(() => undefined);
  const again = await frameWhere(
    page,
    'reloader',
    `window.build === 'second' && JSON.stringify(window.state) === '{"kept":2}'`,
  );
  assert.deepEqual(
    await again.evaluate(() =>
      (window as unknown as ReloaderView).call('hearthscale/store/get', { key: 'k' }),
    ),
    { ok: { value: null } },
  );
});

test('a form in a view submits: its handler runs, and the frame goes nowhere', async () => {
  const page = desktop.page;
  const view = await frameWhere(page, 'reloader', `window.build === 'second'`);
  const url = view.url();
  await view.click('#go');
  await until(page, 'the handled submit', async () =>
    (await view.evaluate(() => (window as unknown as ReloaderView).submitted)) === 1 ? true : null,
  );
  await view.evaluate(() => {
    (window as unknown as ReloaderView).prevent = false;
  });
  await view.click('#go');
  await until(page, 'the second submit', async () =>
    (await view.evaluate(() => (window as unknown as ReloaderView).submitted)) === 2 ? true : null,
  );
  await new Promise((r) => setTimeout(r, 1_000));
  assert.equal(view.url(), url, 'the frame stays on its document');
  assert.equal(
    await view.evaluate(() => (window as unknown as ReloaderView).submitted),
    2,
    'the same document still runs',
  );
});

test('in a rail tab, a conversation the first chat slot names, or null, becomes the tab’s, and a slot that names none shows the tab’s', async () => {
  const page = desktop.page;
  await openRail(page, 'talker');
  const view = await frameWhere(page, 'talker', 'window.connected === true');
  // A conversation the tab does not show yet.
  const named = await daemon.client.sessions.create({ app: 'talker', title: 'Named by the view' });
  const place = (session: (string | null)[]) =>
    view.evaluate((s) => (window as unknown as TalkerView).place(s), session);

  let from = stream.events.length;
  await place([named.id]);
  assert.equal(await tabSession((s) => s === named.id, from), named.id, 'the tab shows it');

  from = stream.events.length;
  await place([null]);
  assert.equal(await tabSession((s) => s === null, from), null, 'the tab shows a new one');

  await place([named.id]);
  await tabSession((s) => s === named.id, stream.events.length - 1);
  const heard = (await view.evaluate(() => (window as unknown as TalkerView).heard)).length;
  await place([]);
  const told = await until(page, 'the slot’s conversation told to the view', async () => {
    const all = await view.evaluate(() => (window as unknown as TalkerView).heard);
    return all.slice(heard).find((n) => n.id === 'chat') ?? null;
  });
  assert.deepEqual(
    told,
    { id: 'chat', session: named.id },
    'a slot that names none shows the tab’s',
  );
});
