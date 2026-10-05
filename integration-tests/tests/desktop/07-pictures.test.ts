/**
 * Pictures pasted into the composer. In a conversation that exists, a
 * pasted picture is uploaded into it at once as an asset holding exactly
 * the pasted bytes, and its tile draws from the client's own asset
 * scheme; sent, it is a part of the message, the transcript shows it, and
 * a model that reads pictures gets its pixels. Before the first message a
 * pasted picture is held and uploaded by the send that creates the
 * conversation. A pasted file that is neither a picture nor a sound and
 * has no place on disk is refused in words.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32, deflateSync } from 'node:zlib';
import type { Page } from 'playwright-core';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { railChatApp } from '../../lib/fixtures.ts';
import {
  composer,
  launchDesktop,
  sendMessage,
  until,
  visible,
  type Desktop,
} from '../../lib/desktop.ts';
import type { Entry } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;
let desktop: Desktop;
let session: string;

/** A PNG of the given size, each pixel a colour of its own. */
function png(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const rows: number[] = [];
  for (let y = 0; y < height; y++) {
    rows.push(0);
    for (let x = 0; x < width; x++) rows.push((x * 40) % 256, (y * 60) % 256, 128);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.from(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Pastes files into the composer's editor as the clipboard would. */
async function paste(
  page: Page,
  files: { name: string; type: string; base64: string }[],
): Promise<void> {
  await composer(page).click();
  await page.evaluate((list) => {
    const editor = document.querySelector('.hs-composer-editor') as HTMLElement;
    const data = new DataTransfer();
    for (const f of list) {
      const bytes = Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0));
      data.items.add(new File([bytes], f.name, { type: f.type }));
    }
    editor.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  }, files);
}

/** The asset ids the shelf's tiles draw, from their `hs-asset:` addresses. */
async function shelfAssets(page: Page): Promise<string[]> {
  const sources = await page
    .locator('.hs-composer-shelf .hs-shelf-tile img')
    .evaluateAll((imgs) => imgs.map((i) => (i as HTMLImageElement).getAttribute('src') ?? ''));
  return sources.map((s) => /^hs-asset:\/\/([^/]+)\/$/.exec(s)?.[1] ?? `(not an asset: ${s})`);
}

/** The drawn size of the last picture that matches, or null while it is
 *  not drawn. */
async function drawn(page: Page, selector: string): Promise<[number, number] | null> {
  return page.evaluate((sel) => {
    const img = [...document.querySelectorAll(sel)].at(-1) as HTMLImageElement | undefined;
    return img && img.complete && img.naturalWidth > 0
      ? ([img.naturalWidth, img.naturalHeight] as [number, number])
      : null;
  }, selector);
}

before(async () => {
  ({ daemon, model } = await startWithModel());
  await railChatApp(daemon, 'gallery');
  const scripted = (await daemon.client.providers.list()).find((p) => p.label === 'Scripted')!;
  await daemon.client.providers.update(scripted.id, { vision: true });
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
  await visible(desktop.page, composer(desktop.page), 'the composer');
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

test('a picture pasted before the first message is held, then sent with it', async () => {
  const page = desktop.page;
  const picture = png(5, 3);
  await paste(page, [
    { name: 'harbour.png', type: 'image/png', base64: picture.toString('base64') },
  ]);
  const tile = page.locator('.hs-composer-shelf .hs-shelf-tile img');
  await visible(page, tile, 'the held tile');
  assert.match((await tile.getAttribute('src')) ?? '', /^blob:/, 'a held picture draws locally');
  assert.equal(
    await page.locator('.hs-shelf-tile-open').getAttribute('aria-label'),
    'Show harbour.png',
  );
  assert.deepEqual(await daemon.client.sessions.list({ app: 'gallery' }), [], 'nothing sent yet');

  model.queue({ text: 'A small harbour picture.' });
  await sendMessage(page, 'What does this show?');
  const [created] = await until(page, 'the session the send created', async () => {
    const list = await daemon.client.sessions.list({ app: 'gallery' });
    return list.length === 1 ? list : null;
  });
  session = created!.id;
  const entries = await daemon.waitFor(session, (es) => es.some((e) => e.type === 'turn.finished'));
  const message = entries.find((e) => e.type === 'user.message');
  assert.ok(message && message.type === 'user.message');
  assert.equal(message.parts.length, 2);
  assert.deepEqual(message.parts[0], { kind: 'text', text: 'What does this show?' });
  const part = message.parts[1]!;
  assert.ok(part.kind === 'asset');
  assert.equal(part.name, 'harbour.png');
  assert.equal(part.mediaType, 'image/png');
  const bytes = await fetch(`${daemon.url}/assets/${part.asset}`, {
    headers: { authorization: `Bearer ${daemon.token}` },
  });
  assert.equal(bytes.status, 200);
  assert.deepEqual(Buffer.from(await bytes.arrayBuffer()), picture, 'the asset holds the bytes');
  assert.equal(
    await page.locator('.hs-composer-shelf').count(),
    0,
    'the shelf is empty after the send',
  );
});

test('a picture pasted into a conversation is uploaded at once and drawn from the asset', async () => {
  const page = desktop.page;
  const picture = png(7, 4);
  await paste(page, [
    { name: 'lighthouse.png', type: 'image/png', base64: picture.toString('base64') },
  ]);
  const [asset] = await until(page, 'the uploaded tile', async () => {
    const ids = await shelfAssets(page);
    return ids.length === 1 ? ids : null;
  });
  assert.match(asset!, /^[A-Za-z0-9_-]+$/, `the tile draws an asset: ${asset}`);
  const held = await fetch(`${daemon.url}/assets/${asset}`, {
    headers: { authorization: `Bearer ${daemon.token}` },
  });
  assert.equal(held.status, 200, 'the daemon holds the asset before any send');
  assert.equal(held.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await held.arrayBuffer()), picture);
  assert.deepEqual(
    await until(page, 'the tile drawn from the asset scheme', () =>
      drawn(page, '.hs-composer-shelf .hs-shelf-tile img'),
    ),
    [7, 4],
  );

  const before = (await daemon.client.sessions.entries(session)).length;
  const requestsBefore = model.turnRequests.length;
  model.queue({ text: 'A lighthouse at dusk.' });
  await sendMessage(page, 'And this one?');
  const entries = await daemon.waitFor(session, (es) =>
    es.slice(before).some((e) => e.type === 'turn.finished'),
  );
  const message = entries
    .slice(before)
    .find((e): e is Extract<Entry, { type: 'user.message' }> => e.type === 'user.message');
  assert.ok(message);
  assert.deepEqual(message.parts, [
    { kind: 'text', text: 'And this one?' },
    { kind: 'asset', asset, name: 'lighthouse.png', mediaType: 'image/png' },
  ]);

  const request = model.turnRequests.slice(requestsBefore)[0]!;
  const last = request.messages.filter((m) => m.role === 'user').at(-1)!;
  assert.ok(Array.isArray(last.content), 'a picture rides as a part of the message');
  const images = (last.content as { type: string; image_url?: { url: string } }[]).filter(
    (p) => p.type === 'image_url',
  );
  assert.equal(images.length, 1, 'the model reads one picture');
  assert.equal(images[0]!.image_url!.url, `data:image/png;base64,${picture.toString('base64')}`);

  const tiles = page.locator('.hs-user-turn .hs-user-tile img');
  await until(page, 'two pictures in the transcript', async () =>
    (await tiles.count()) === 2 ? true : null,
  );
  assert.equal(await tiles.nth(1).getAttribute('src'), `hs-asset://${asset}/`);
  assert.deepEqual(
    await until(page, 'the sent picture drawn', () =>
      drawn(page, '.hs-user-turn .hs-user-tile img'),
    ),
    [7, 4],
  );
  assert.equal(
    await page.locator('.hs-user-turn .hs-user-tile').nth(1).getAttribute('aria-label'),
    'Show lighthouse.png',
  );
});

test('a pasted file with no place on disk that is not a picture is refused in words', async () => {
  const page = desktop.page;
  await paste(page, [
    { name: 'notes.txt', type: 'text/plain', base64: Buffer.from('a line').toString('base64') },
  ]);
  const refused = page.locator('.hs-composer-shelf .hs-shelf-refused[role="alert"]');
  await visible(page, refused, 'the refusal');
  assert.equal(
    await refused.innerText(),
    'notes.txt has no place on this computer, so it cannot be attached.',
  );
  assert.equal(await page.locator('.hs-composer-shelf .hs-shelf-tile').count(), 0);
  assert.equal(await page.locator('.hs-composer-shelf .hs-shelf-file').count(), 0);
});
