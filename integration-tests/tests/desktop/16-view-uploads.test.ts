/**
 * A view's `hearthscale/ui/upload-file` of a large Blob. The client reads
 * the Blob in parts and streams them to the platform, which keeps the
 * asset by the hash of its bytes, so an asset whose id is the hash of the
 * Blob's bytes and whose size is the Blob's arrived whole.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { railViewApp } from '../../lib/fixtures.ts';
import { launchDesktop, until, viewFrame, type Desktop } from '../../lib/desktop.ts';

const MiB = 1024 * 1024;
/** The size of the Blob, in MiB. */
const SIZE_MIB = 300;

/** The view of the app: once it has connected to its host, `uploadBlob`
 *  builds a Blob of `mib` MiB, byte `j` of MiB `i` being `(7i + j) % 251`,
 *  uploads it and answers its asset. */
const UPLOAD_PAGE = `import {
  App,
  McpUiMessageResultSchema as Answer,
  PostMessageTransport,
} from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Upload page', version: '1.0.0' }, {}, { autoResize: false });
await app.connect(new PostMessageTransport(window.parent, window.parent));
window.uploadBlob = async (mib) => {
  const part = new Uint8Array(${MiB});
  let blob = new Blob([]);
  for (let i = 0; i < mib; i++) {
    for (let j = 0; j < part.length; j++) part[j] = (7 * i + j) % 251;
    blob = new Blob([blob, part]);
  }
  const answer = await app.request(
    {
      method: 'hearthscale/ui/upload-file',
      params: { name: 'large.bin', mediaType: 'application/octet-stream', blob },
    },
    Answer,
  );
  return answer.asset;
};
`;

/** The SHA-256 of the bytes `UPLOAD_PAGE` builds. */
function hashOf(mib: number): string {
  const hash = createHash('sha256');
  const part = new Uint8Array(MiB);
  for (let i = 0; i < mib; i++) {
    for (let j = 0; j < part.length; j++) part[j] = (7 * i + j) % 251;
    hash.update(part);
  }
  return hash.digest('hex');
}

let daemon: Daemon;
let desktop: Desktop;

before(async () => {
  daemon = await startDaemon();
  await railViewApp(daemon, 'uploader', {}, { 'views/main.js': UPLOAD_PAGE });
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

test(`a view uploads a Blob of ${SIZE_MIB} MiB, and it arrives whole`, async () => {
  const page = desktop.page;
  const plate = page.locator('.hs-rail-plate[aria-label="uploader"]');
  await until(page, 'the uploader plate', async () => ((await plate.count()) === 1 ? true : null));
  await plate.click();
  const frame = await viewFrame(page, 'uploader');
  await frame.waitForFunction(
    () => typeof (window as { uploadBlob?: unknown }).uploadBlob === 'function',
  );

  const asset = await frame.evaluate(
    (mib) => (window as unknown as { uploadBlob(mib: number): Promise<string> }).uploadBlob(mib),
    SIZE_MIB,
  );
  assert.equal(asset, hashOf(SIZE_MIB), 'the asset is kept by the hash of the Blob’s bytes');
  const head = await fetch(`${daemon.url}/assets/${asset}`, {
    headers: { authorization: `Bearer ${daemon.token}`, range: 'bytes=0-0' },
  });
  assert.equal(head.status, 206);
  assert.equal(head.headers.get('content-range'), `bytes 0-0/${SIZE_MIB * MiB}`);
  await head.body?.cancel();
});
