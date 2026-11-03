/**
 * The Server's own updates, read from a stand-in for the release's
 * `server.json` on the address `HEARTHSCALE_MOCK_UPDATES` names. A newer
 * version is offered with its notes, one staged for a share of installs
 * reaches only the installs that share covers, and an older one is not
 * offered. An install needs the package for this system, and a package
 * whose signature fails changes nothing: the Server says why, and runs on.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { createServer, type Server as HttpServer } from 'node:http';
import { join } from 'node:path';
import { CACHE, startServer, until, type Server } from '../../lib/server.ts';

interface Shown {
  version: string;
  package: string;
  available: { version: string; notes: string } | null;
  installing: { received: number; total: number } | null;
  error: string | null;
}

const FEED = 'http://127.0.0.1:7284';
const PACKAGE = `${process.platform === 'win32' ? 'windows' : process.platform}-x86_64-hearthd`;
/** The one program every Server of the suite runs. */
const BIN = join(CACHE, 'bin');
const PROGRAM = join(BIN, process.platform === 'win32' ? 'hearthd.exe' : 'hearthd');

const digest = async () =>
  createHash('sha256')
    .update(await readFile(PROGRAM))
    .digest('hex');

let server: Server;
let feed: HttpServer;
/** What the stand-in answers for `server.json`. */
let manifest: Record<string, unknown> = {};

before(async () => {
  feed = createServer((req, res) => {
    if (req.url === '/server.json') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(manifest));
      return;
    }
    res.setHeader('content-type', 'application/octet-stream');
    res.end(Buffer.from('not a release'));
  });
  await new Promise<void>((resolve) => feed.listen(7284, '127.0.0.1', resolve));
  ({ server } = await startServer({
    models: [],
    stage: (s) => {
      s.env = { HEARTHSCALE_MOCK_UPDATES: '1' };
    },
  }));
});

after(async () => {
  await server?.stop();
  await new Promise<void>((resolve) => feed.close(() => resolve()));
});

const check = () => server.post<Shown>('/local/server-update/check');

test('a newer version is offered with its notes, a staged one only where its share reaches, and an older one not at all', async () => {
  manifest = { version: '99.0.0', notes: 'Faster loads.', platforms: {} };
  const offered = await check();
  assert.equal(offered.package, 'archive');
  assert.deepEqual(offered.available, { version: '99.0.0', notes: 'Faster loads.' });

  manifest = { ...manifest, stagingPercentage: 0 };
  assert.equal((await check()).available, null, 'a share of none reaches no install');

  manifest = { version: '0.0.1', notes: '', platforms: {} };
  assert.equal((await check()).available, null);
});

test('an install needs the package for this system, and one whose signature fails changes nothing', async () => {
  manifest = { version: '99.0.0', notes: 'Faster loads.', platforms: {} };
  await check();
  const missing = await server.raw('POST', '/local/server-update/install');
  assert.equal(missing.status, 409);
  assert.equal(
    (missing.body as { error: { message: string } }).error.message,
    `The release has no ${PACKAGE} package.`,
  );

  const program = await server.get<{ startedAt: number }>('/local/host');
  const bytes = await digest();
  const beside = (await readdir(BIN)).sort();
  manifest = {
    version: '99.0.0',
    notes: 'Faster loads.',
    platforms: { [PACKAGE]: { url: `${FEED}/hearthd.zip`, signature: 'bm90IGEgc2lnbmF0dXJl' } },
  };
  await check();
  assert.equal((await server.raw('POST', '/local/server-update/install')).status, 204);
  const failed = await until(
    async () => {
      const shown = await server.get<Shown>('/local/server-update');
      return shown.installing === null && shown.error ? shown : undefined;
    },
    () => 'the install to fail',
    120_000,
  );
  assert.match(failed.error!, /signature|minisign|base64|decode/i);
  assert.equal(
    (await server.get<{ startedAt: number }>('/local/host')).startedAt,
    program.startedAt,
    'the Server runs on, not started again',
  );
  assert.equal(await digest(), bytes, 'the program is the same');
  assert.deepEqual((await readdir(BIN)).sort(), beside, 'no staging or backup is left beside it');
});
