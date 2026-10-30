/**
 * The files a view hands over and reads, each streamed. A view's
 * `hearthscale/ui/upload-file` of a large Blob: the client reads the Blob
 * in parts and streams them to the platform, which keeps the asset by the
 * hash of its bytes, so an asset whose id is the hash of the Blob's bytes
 * and whose size is the Blob's arrived whole. A view reads its assets'
 * bytes at the address its host context names, by `fetch` whole or by one
 * range and as the source of a sound, and no other conversation's. A
 * view's `ui/download-file` on a click inside it saves where the save
 * dialog points, a large Blob streamed into the file and a text as MCP
 * Apps writes it.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Frame } from 'playwright-core';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { chatApp, railViewApp } from '../../lib/fixtures.ts';
import { launchDesktop, until, viewFrame, type Desktop } from '../../lib/desktop.ts';

const MiB = 1024 * 1024;
/** The size of the large Blob, in MiB. */
const SIZE_MIB = 300;

/** The view of the app. Once it has connected to its host: `largeBlob`
 *  builds a Blob of `mib` MiB, byte `j` of MiB `i` being `(7i + j) % 251`;
 *  `upload` uploads a Blob and answers its asset; `sound` builds a WAV of
 *  one second of a tone; `read` fetches an asset's bytes at the address
 *  the host context names, with a `Range` when one is given; `duration`
 *  loads an asset as a sound's source and answers its length, or the
 *  error it met; and a press of the button saves `window.saving` with
 *  `ui/download-file`, its outcome in `window.saved`. */
const FILES_PAGE = `import {
  App,
  McpUiMessageResultSchema as Answer,
  PostMessageTransport,
} from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Files page', version: '1.0.0' }, {}, { autoResize: false });
const button = document.createElement('button');
button.type = 'button';
button.id = 'save';
button.textContent = 'Save';
document.body.append(button);
await app.connect(new PostMessageTransport(window.parent, window.parent));
const base = app.getHostContext()['hearthscale/assetBytes'].url;
window.largeBlob = (mib) => {
  const part = new Uint8Array(${MiB});
  let blob = new Blob([]);
  for (let i = 0; i < mib; i++) {
    for (let j = 0; j < part.length; j++) part[j] = (7 * i + j) % 251;
    blob = new Blob([blob, part]);
  }
  return blob;
};
window.upload = async (blob, name, mediaType) =>
  (
    await app.request(
      { method: 'hearthscale/ui/upload-file', params: { name, mediaType, blob } },
      Answer,
    )
  ).asset;
window.sound = () => {
  const rate = 16000;
  const bytes = new DataView(new ArrayBuffer(44 + rate * 2));
  const text = (at, words) => [...words].forEach((c, i) => bytes.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  bytes.setUint32(4, 36 + rate * 2, true);
  text(8, 'WAVEfmt ');
  bytes.setUint32(16, 16, true);
  bytes.setUint16(20, 1, true);
  bytes.setUint16(22, 1, true);
  bytes.setUint32(24, rate, true);
  bytes.setUint32(28, rate * 2, true);
  bytes.setUint16(32, 2, true);
  bytes.setUint16(34, 16, true);
  text(36, 'data');
  bytes.setUint32(40, rate * 2, true);
  for (let i = 0; i < rate; i++) {
    bytes.setInt16(44 + i * 2, Math.round(8000 * Math.sin((2 * Math.PI * 440 * i) / rate)), true);
  }
  return new Blob([bytes.buffer], { type: 'audio/wav' });
};
window.read = async (asset, range) => {
  const res = await fetch(base + asset, range ? { headers: { range } } : {});
  const bytes = new Uint8Array(await res.arrayBuffer());
  return {
    status: res.status,
    type: res.headers.get('content-type'),
    range: res.headers.get('content-range'),
    size: bytes.length,
    head: Array.from(bytes.subarray(0, 16)),
  };
};
window.duration = (asset) =>
  new Promise((resolve) => {
    const sound = new Audio();
    sound.preload = 'auto';
    sound.addEventListener('loadedmetadata', () => resolve(sound.duration));
    sound.addEventListener('error', () => resolve('error ' + (sound.error && sound.error.code)));
    sound.src = base + asset;
  });
button.addEventListener('click', () => {
  window.saved = app
    .downloadFile({ contents: [window.saving] })
    .then((answer) => ({ isError: answer.isError === true }))
    .catch((e) => ({ error: e.message }));
});
`;

/** The bytes `largeBlob` builds, as a fold of every part. */
function largeParts(mib: number, each: (part: Uint8Array) => void): void {
  const part = new Uint8Array(MiB);
  for (let i = 0; i < mib; i++) {
    for (let j = 0; j < part.length; j++) part[j] = (7 * i + j) % 251;
    each(part);
  }
}

/** The SHA-256 of the bytes `largeBlob` builds. */
function hashOf(mib: number): string {
  const hash = createHash('sha256');
  largeParts(mib, (part) => hash.update(part));
  return hash.digest('hex');
}

/** The SHA-256 of a file's bytes, read as they stream. */
async function fileHash(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

let daemon: Daemon;
let desktop: Desktop;
let frame: Frame;

before(async () => {
  daemon = await startDaemon();
  await railViewApp(daemon, 'files', {}, { 'views/main.js': FILES_PAGE });
  await chatApp(daemon, 'notes');
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
  const page = desktop.page;
  const plate = page.locator('.hs-rail-plate[aria-label="files"]');
  await until(page, 'the files plate', async () => ((await plate.count()) === 1 ? true : null));
  await plate.click();
  frame = await viewFrame(page, 'files');
  await frame.waitForFunction(() => typeof (window as { read?: unknown }).read === 'function');
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

type FilesView = {
  largeBlob(mib: number): Blob;
  upload(blob: Blob, name: string, mediaType: string): Promise<string>;
  sound(): Blob;
  read(
    asset: string,
    range?: string,
  ): Promise<{
    status: number;
    type: string | null;
    range: string | null;
    size: number;
    head: number[];
  }>;
  duration(asset: string): Promise<number | string>;
  saving: unknown;
  saved: Promise<{ isError?: boolean; error?: string }> | undefined;
};

test(`a view uploads a Blob of ${SIZE_MIB} MiB, and it arrives whole`, async () => {
  const asset = await frame.evaluate((mib) => {
    const view = window as unknown as FilesView;
    return view.upload(view.largeBlob(mib), 'large.bin', 'application/octet-stream');
  }, SIZE_MIB);
  assert.equal(asset, hashOf(SIZE_MIB), 'the asset is kept by the hash of the Blob’s bytes');
  const head = await fetch(`${daemon.url}/assets/${asset}`, {
    headers: { authorization: `Bearer ${daemon.token}`, range: 'bytes=0-0' },
  });
  assert.equal(head.status, 206);
  assert.equal(head.headers.get('content-range'), `bytes 0-0/${SIZE_MIB * MiB}`);
  await head.body?.cancel();

  const tail = await frame.evaluate(
    ({ asset, from }) => (window as unknown as FilesView).read(asset, `bytes=${from}-`),
    { asset, from: SIZE_MIB * MiB - 16 },
  );
  const last = new Uint8Array(MiB);
  largeParts(SIZE_MIB, (part) => last.set(part));
  assert.deepEqual(tail, {
    status: 206,
    type: 'application/octet-stream',
    range: `bytes ${SIZE_MIB * MiB - 16}-${SIZE_MIB * MiB - 1}/${SIZE_MIB * MiB}`,
    size: 16,
    head: Array.from(last.subarray(MiB - 16)),
  });
});

test('a view reads its assets’ bytes at its address, whole, by range and as a sound’s source, and no other conversation’s', async () => {
  const asset = await frame.evaluate(() => {
    const view = window as unknown as FilesView;
    return view.upload(view.sound(), 'tone.wav', 'audio/wav');
  });
  const whole = await frame.evaluate((id) => (window as unknown as FilesView).read(id), asset);
  assert.deepEqual(
    [whole.status, whole.type, whole.range, whole.size],
    [200, 'audio/wav', null, 44 + 16000 * 2],
  );
  assert.deepEqual(whole.head.slice(0, 4), [...Buffer.from('RIFF')]);
  const part = await frame.evaluate(
    (id) => (window as unknown as FilesView).read(id, 'bytes=8-11'),
    asset,
  );
  assert.deepEqual(
    [part.status, part.range, part.head],
    [206, `bytes 8-11/${44 + 16000 * 2}`, [...Buffer.from('WAVE')]],
  );
  const length = await frame.evaluate((id) => (window as unknown as FilesView).duration(id), asset);
  assert.equal(typeof length, 'number', `the sound loads: ${length}`);
  assert.ok(Math.abs((length as number) - 1) < 0.05, `the sound lasts a second: ${length}`);

  const other = await daemon.client.sessions.create({ app: 'notes' });
  const elsewhere = await daemon.client.assets.upload(
    other.id,
    'other.txt',
    'text/plain',
    new TextEncoder().encode('in another conversation'),
  );
  const theirs = await frame.evaluate(
    (id) => (window as unknown as FilesView).read(id),
    elsewhere.id,
  );
  assert.equal(theirs.status, 404, 'a view reads only what its conversation or its app holds');
});

test(`a view saves a Blob of ${SIZE_MIB} MiB through the save dialog on a click, streamed into the file, and a text as MCP Apps writes it`, async () => {
  const target = join(desktop.home, 'saved.bin');
  await desktop.app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = (async () => ({
      canceled: false,
      filePath: path,
    })) as unknown as typeof dialog.showSaveDialog;
  }, target);

  /** Presses the view's button, which saves what `saving` holds, and
   *  answers the outcome. */
  const press = async () => {
    await frame.click('#save');
    return frame.evaluate(() => (window as unknown as FilesView).saved!);
  };

  await frame.evaluate((mib) => {
    const view = window as unknown as FilesView;
    view.saving = {
      type: 'resource',
      resource: {
        uri: 'file:///large.bin',
        mimeType: 'application/octet-stream',
        blob: view.largeBlob(mib),
      },
    };
  }, SIZE_MIB);
  assert.deepEqual(await press(), { isError: false });
  assert.equal((await stat(target)).size, SIZE_MIB * MiB);
  assert.equal(await fileHash(target), hashOf(SIZE_MIB), 'the file holds the Blob’s bytes');

  await frame.evaluate(() => {
    (window as unknown as FilesView).saving = {
      type: 'resource',
      resource: { uri: 'file:///notes.txt', mimeType: 'text/plain', text: 'saved as text' },
    };
  });
  assert.deepEqual(await press(), { isError: false });
  assert.equal(await readFile(target, 'utf8'), 'saved as text');
});
