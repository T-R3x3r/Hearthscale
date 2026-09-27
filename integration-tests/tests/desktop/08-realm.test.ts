/**
 * An app with a page of its own: the shell draws it in a `<webview>` guest
 * on the app's partition, loading the daemon's realm document, and main
 * mints the guest a realm token on the window's attachment. The page's
 * module gets the bridge, draws into the slot the shell names, and talks
 * to the daemon through it: it creates a session of its own app, keeps a
 * value in its store (on disk under the app's data), and is refused a
 * session of another app. The page itself holds no token and no Node.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import { chatApp, linkApp, writeApp } from '../../lib/fixtures.ts';
import { actOf, inRealm, launchDesktop, until, visible, type Desktop } from '../../lib/desktop.ts';

let daemon: Daemon;
let desktop: Desktop;
let clientSurface: string;
let otherSession: string;
let authorityBefore: number;

interface Report {
  app?: { id: string; name: string; version: string };
  slot?: { kind: string };
  created?: string;
  stored?: unknown;
  listed?: string[];
  other?: string;
  badKey?: string;
  error?: string;
}

/** The page's module: it draws a heading and a report of what the daemon
 *  answered it through the bridge. */
const pageModule = (other: string) => `
export default function (hs) {
  hs.view((root, slot) => {
    const heading = document.createElement('h1');
    heading.textContent = 'Canvas page for ' + hs.app.name;
    const out = document.createElement('pre');
    out.id = 'report';
    root.append(heading, out);
    (async () => {
      const report = { app: hs.app, slot };
      try {
        const created = await hs.sessions.create({ title: 'Made by the page' });
        report.created = created.id;
        await hs.storage.remote.set('greeting', { words: 'hello from the page' });
        report.stored = await hs.storage.remote.get('greeting');
        report.listed = (await hs.sessions.list()).map((s) => s.id);
        try {
          await hs.storage.remote.set('a key with spaces', 1);
          report.badKey = 'stored';
        } catch (e) {
          report.badKey = String((e && e.message) || e);
        }
        try {
          await hs.sessions.open(${JSON.stringify(other)});
          report.other = 'opened';
        } catch (e) {
          report.other = String((e && e.message) || e);
        }
      } catch (e) {
        report.error = String((e && e.message) || e);
      }
      out.textContent = JSON.stringify(report);
      document.documentElement.dataset.done = 'true';
    })();
  });
}
`;

before(async () => {
  ({ daemon } = await startWithModel());
  await chatApp(daemon, 'other');
  otherSession = (await daemon.client.sessions.create({ app: 'other', title: 'Not yours' })).id;
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'canvas',
        name: 'Canvas app',
        version: '1.0.0',
        description: 'An app that draws its own page.',
        agent: { name: 'Canvas agent', model: { kind: 'chat', tools: true }, prompt: ['p.md'] },
        contributes: { main: { kind: 'own', title: 'Canvas' } },
      },
      { 'p.md': 'You help with the canvas.', 'ui.js': pageModule(otherSession) },
    ),
  );
  authorityBefore = (await daemon.client.authority()).length;
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
  const hello = await until(desktop.page, 'the client’s attachment', async () => {
    const now = await daemon.client.hello();
    return now.attachments.length === 2 ? now : null;
  });
  clientSurface = hello.attachments.find((a) => a.id !== daemon.surfaceId)!.id;
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

test('the shell draws the app’s page in a guest on its own partition', async () => {
  const page = desktop.page;
  await page.locator('.hs-app-row', { hasText: 'Canvas' }).click();
  const guest = page.locator('webview.hs-realm-guest');
  await visible(page, guest, 'the realm guest');
  assert.equal(await guest.count(), 1);
  assert.equal(await guest.getAttribute('src'), `${daemon.url}/realm/canvas`);
  assert.equal(await guest.getAttribute('partition'), 'persist:app-canvas');
  assert.equal(
    await page.locator('.hs-realm-slot').getAttribute('data-shown'),
    'true',
    'the slot is on screen',
  );
  assert.equal(await page.locator('.hs-composer-editor').count(), 0, 'no shell chat for it');

  const heading = await until(page, 'the page’s heading', () =>
    inRealm<string | null>(page, 'canvas', `document.querySelector('h1')?.textContent ?? null`),
  );
  assert.equal(heading, 'Canvas page for Canvas app');
  assert.equal(
    await inRealm<string>(page, 'canvas', 'location.href'),
    `${daemon.url}/realm/canvas`,
  );
});

test('main mints the guest a realm token on the window’s attachment', async () => {
  const minted = (await daemon.client.authority())
    .slice(authorityBefore)
    .filter((e) => e.type === 'token.minted');
  assert.deepEqual(minted.map(actOf), [{ type: 'token.minted', kind: 'realm', app: 'canvas' }]);
  assert.deepEqual(minted[0]!.by, { kind: 'surface', id: clientSurface });
});

async function pageReport(): Promise<Report> {
  const page = desktop.page;
  const raw = await until(page, 'the page’s report', () =>
    inRealm<string | null>(
      page,
      'canvas',
      `document.documentElement.dataset.done === 'true' ? document.getElementById('report').textContent : null`,
    ),
  );
  return JSON.parse(raw) as Report;
}

test('the page creates and lists sessions of its own app, and is refused another’s', async () => {
  const report = await pageReport();
  assert.equal(report.error, undefined, `the page's calls succeed: ${report.error}`);
  assert.deepEqual(report.app, { id: 'canvas', name: 'Canvas app', version: '1.0.0' });
  assert.equal(report.slot?.kind, 'main');

  const created = await daemon.client.sessions.get(report.created!);
  assert.equal(created.app, 'canvas');
  assert.equal(created.title, 'Made by the page');
  assert.deepEqual(report.listed, [report.created], 'the page lists its own app’s sessions only');
  assert.ok(report.other && report.other !== 'opened', 'another app’s session is refused');
  const surface = await daemon.raw('GET', `/sessions/${otherSession}`);
  assert.equal(surface.status, 200, 'the same session answers the window itself');
});

test('the store answers the app’s realm only', async () => {
  const surface = await daemon.raw('GET', '/apps/canvas/store/greeting');
  assert.equal(surface.status, 403, 'a window’s own token is refused');
  assert.equal((surface.body as { error: string }).error, 'scope');
});

test('the page’s store keeps a value on disk under the app’s data', async () => {
  const report = await pageReport();
  assert.deepEqual(
    report.stored,
    { words: 'hello from the page' },
    'the page reads back the value it stored',
  );
  const onDisk = JSON.parse(
    await readFile(join(daemon.dataRoot, 'app-data', 'canvas', 'store.json'), 'utf8'),
  ) as Record<string, unknown>;
  assert.deepEqual(onDisk, { greeting: { words: 'hello from the page' } });
});

test('a store write the daemon refuses reaches the page as an error', async () => {
  const report = await pageReport();
  const direct = await daemon.raw(
    'PUT',
    `/apps/canvas/store/${encodeURIComponent('a key with spaces')}`,
    { value: 1 },
    await daemon.client.tokens.realm('canvas', 'probe'),
  );
  assert.equal(direct.status, 400, 'the daemon refuses a key with spaces');
  assert.notEqual(report.badKey, 'stored', 'the page’s set rejects with the refusal');
});

test('the page holds neither a token nor Node', async () => {
  const page = desktop.page;
  const facts = await inRealm<{
    require: string;
    process: string;
    bridge: string[];
    hello: number;
    sessions: number;
  }>(
    page,
    'canvas',
    `(async () => ({
      require: typeof require,
      process: typeof process,
      bridge: Object.keys(window.hearthscale).sort(),
      hello: (await fetch('/hello')).status,
      sessions: (await fetch('/sessions')).status,
    }))()`,
  );
  assert.equal(facts.require, 'undefined');
  assert.equal(facts.process, 'undefined');
  assert.equal(facts.hello, 200, 'the daemon answers the page’s own origin without a token');
  assert.equal(facts.sessions, 401, 'the page has no token of its own to call with');
  assert.equal(
    facts.bridge.some((k) => /token/i.test(k)),
    false,
    `the bridge names no token: ${facts.bridge.join(', ')}`,
  );
});

test('a session the page created is listed under its app in the sidebar', async () => {
  const page = desktop.page;
  await until(page, 'the page’s session in the sidebar', async () =>
    (await page.locator('.hs-session-row .hs-session-label').allInnerTexts()).includes(
      'Made by the page',
    )
      ? true
      : null,
  );
});
