/**
 * The size of a package. An app package holds at most 2,000,000,000 bytes
 * in 20,000 files and a theme 64 MiB in 2000: `hearthscale pack` refuses
 * a theme past either limit; the Marketplace install unpacks a package of
 * 20,000 files, and refuses, before it unpacks anything, one of more
 * entries or one whose entries declare more bytes, and while it unpacks,
 * an entry whose bytes are not the length it declares, leaving nothing
 * behind.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { MANIFEST_API } from '../../lib/fixtures.ts';
import { CatalogueServer, pack, packageEntry } from '../../lib/market.ts';
import { runCli } from '../../lib/cli.ts';
import { refused } from '../../lib/sessions.ts';
import { requireFrom } from '../../lib/repo.ts';
import type { MarketEntry, PlatformEvent } from '../../../packages/contract/src/index.ts';

type ZipInput = Record<string, Uint8Array | [Uint8Array, { level: 0 }]>;
const { zipSync } = requireFrom('apps/desktop')('fflate') as {
  zipSync(files: ZipInput): Uint8Array;
};

let daemon: Daemon;
let catalogue: CatalogueServer;
/** The facts every package of a chat app publishes. */
let facts: string[] = [];

/** The files an app package holds at most, and a theme. */
const MOST_FILES = 20_000;
const THEME_FILES = 2000;
const MOST_BYTES = 2_000_000_000;
const THEME_BYTES = 64 * 1024 * 1024;

const text = (value: string) => new TextEncoder().encode(value);
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

function manifest(id: string) {
  return {
    api: MANIFEST_API,
    id,
    name: `Package ${id}`,
    version: '1.0.0',
    description: `The package ${id}, from the Marketplace.`,
    agent: {
      name: `${id} agent`,
      model: { kind: 'chat', tools: true },
      prompt: ['prompt/main.md'],
    },
  };
}

/** The name of the n-th asset of a package, in the order they sort. */
const assetName = (n: number) => `assets/part-${String(n).padStart(5, '0')}.txt`;

/** Writes a chat app's folder, as a package's source holds it. */
async function appFolder(id: string): Promise<string> {
  const dir = join(daemon.scratch, 'pkgs', id);
  await mkdir(join(dir, 'prompt'), { recursive: true });
  await writeFile(join(dir, 'app.json'), JSON.stringify(manifest(id), null, 2));
  await writeFile(join(dir, 'prompt', 'main.md'), `You are the agent of ${id}.`);
  return dir;
}

/** The entries of `count` assets of a package. */
function assets(count: number): ZipInput {
  const out: ZipInput = {};
  for (let n = 0; n < count; n++) out[assetName(n)] = text(`part ${n}`);
  return out;
}

/** The entries of a chat app's zip, with `extra` beside its manifest and
 *  prompt. */
function appZip(id: string, extra: ZipInput = {}): Uint8Array {
  return zipSync({
    'app.json': text(JSON.stringify(manifest(id))),
    'prompt/main.md': text(`You are the agent of ${id}.`),
    ...extra,
  });
}

/** A zip whose entry `name` declares `size` bytes unpacked, in its local
 *  header and in the central directory, its bytes as they were. */
function declaring(zip: Uint8Array, name: string, size: number): Uint8Array {
  const out = Buffer.from(zip);
  const named = Buffer.from(name);
  for (let at = 0; at + 46 <= out.length; at++) {
    const signature = out.readUInt32LE(at);
    if (signature === 0x04034b50) {
      const length = out.readUInt16LE(at + 26);
      if (out.subarray(at + 30, at + 30 + length).equals(named)) out.writeUInt32LE(size, at + 22);
    } else if (signature === 0x02014b50) {
      const length = out.readUInt16LE(at + 28);
      if (out.subarray(at + 46, at + 46 + length).equals(named)) out.writeUInt32LE(size, at + 24);
    }
  }
  return new Uint8Array(out);
}

/** A listing of a zip of a chat app, served under its id. */
function listed(id: string, bytes: Uint8Array): MarketEntry {
  catalogue.artifacts.set(`${id}.zip`, { bytes });
  return packageEntry(
    manifest(id),
    {
      zip: '',
      bytes,
      sha256: sha256(bytes),
      size: bytes.byteLength,
      tag: '1.0.0',
      facts,
      output: '',
    },
    catalogue.artifactUrl(`${id}.zip`),
    { kind: 'headless' },
  );
}

function installs(events: PlatformEvent[], id: string): { phase: string; error?: string }[] {
  return events.flatMap((e) =>
    e.type === 'market.install' && e.id === id
      ? [{ phase: e.phase, ...(e.error !== undefined && { error: e.error }) }]
      : [],
  );
}

async function staging(): Promise<string[]> {
  return readdir(join(daemon.dataRoot, 'market-staging')).catch(() => []);
}

before(async () => {
  catalogue = await new CatalogueServer().start();
  daemon = await startDaemon({ env: { HEARTHSCALE_MARKET_URL: catalogue.url } });
  facts = (await pack(await appFolder('template'))).facts;
});

after(async () => {
  await daemon?.stop();
  await catalogue?.close();
});

// ---- Pack ----------------------------------------------------------------

test('pack refuses a theme of more than 2000 files or more than 64 MiB', async () => {
  const theme = async (id: string) => {
    const dir = join(daemon.scratch, 'themes', id);
    await mkdir(join(dir, 'icons'), { recursive: true });
    await mkdir(join(dir, 'fonts'), { recursive: true });
    await writeFile(
      join(dir, 'manifest.json'),
      JSON.stringify({ id, name: id, version: '1.0.0', description: 'A theme of the tests.' }),
    );
    await writeFile(join(dir, 'theme.css'), ':root { --hs-radius: 12px; }\n');
    return dir;
  };
  const crowded = await theme('crowded');
  for (let n = 0; n < THEME_FILES - 2; n++) {
    await writeFile(
      join(crowded, 'icons', `icon-${n}.svg`),
      '<svg xmlns="http://www.w3.org/2000/svg"/>',
    );
  }
  const fits = await runCli(['pack', crowded], { dataRoot: daemon.dataRoot }, 120_000);
  assert.equal(fits.code, 0, fits.stderr);
  assert.match(fits.stdout, new RegExp(`^packed ${THEME_FILES} files into `));
  await writeFile(
    join(crowded, 'icons', 'one-more.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg"/>',
  );
  assert.deepEqual(await runCli(['pack', crowded], { dataRoot: daemon.dataRoot }, 120_000), {
    code: 1,
    stdout: '',
    stderr: `${crowded} does not pack:\n  the package holds ${THEME_FILES + 1} files, more than the ${THEME_FILES} a Marketplace install takes\n`,
  });

  const heavy = await theme('heavy');
  const css = Buffer.byteLength(':root { --hs-radius: 12px; }\n');
  const manifestBytes = Buffer.byteLength(
    JSON.stringify({
      id: 'heavy',
      name: 'heavy',
      version: '1.0.0',
      description: 'A theme of the tests.',
    }),
  );
  const font = THEME_BYTES - css - manifestBytes + 1;
  await writeFile(join(heavy, 'fonts', 'big.woff2'), Buffer.alloc(font));
  assert.deepEqual(await runCli(['pack', heavy], { dataRoot: daemon.dataRoot }, 120_000), {
    code: 1,
    stdout: '',
    stderr: `${heavy} does not pack:\n  the package unpacks to ${THEME_BYTES + 1} bytes, more than the ${THEME_BYTES} a Marketplace install takes\n`,
  });
  await writeFile(join(heavy, 'fonts', 'big.woff2'), Buffer.alloc(font - 1));
  const exact = await runCli(['pack', heavy], { dataRoot: daemon.dataRoot }, 120_000);
  assert.equal(exact.code, 0, exact.stderr);
});

// ---- Install ---------------------------------------------------------------

test('the install unpacks a package of 20,000 files', async () => {
  catalogue.list([listed('many', appZip('many', assets(MOST_FILES - 2)))]);
  await daemon.client.market.refresh();
  const events = await daemon.collectEvents(async () => {
    await daemon.client.market.install('many');
  });
  assert.deepEqual(
    installs(events, 'many').map((e) => e.phase),
    ['downloading', 'verifying', 'unpacking', 'installed'],
  );
  const record = await daemon.client.apps.get('many');
  assert.equal(record.state, 'enabled');
  const unpacked = await readdir(join(daemon.dataRoot, 'apps', 'many', 'assets'));
  assert.equal(unpacked.length, MOST_FILES - 2);
  assert.ok(unpacked.includes('part-19997.txt'));
  assert.deepEqual(await staging(), []);
  await daemon.client.apps.remove('many');
  assert.equal(existsSync(join(daemon.dataRoot, 'apps', 'many')), false);
});

test('an archive past a limit, or whose entry unpacks to another length than it declares, is refused and leaves nothing', async () => {
  const plenty = text('a'.repeat(1000));
  const cases: [string, Uint8Array, string][] = [
    [
      'crowded',
      appZip('crowded', assets(MOST_FILES - 1)),
      `market.artifact: crowded: the archive holds more than ${MOST_FILES} entries`,
    ],
    [
      'swollen-total',
      declaring(
        appZip('swollen-total', { 'assets/big.txt': plenty }),
        'assets/big.txt',
        MOST_BYTES + 1,
      ),
      `market.artifact: swollen-total: the archive unpacks to more than ${MOST_BYTES} bytes`,
    ],
    [
      'understated',
      declaring(appZip('understated', { 'assets/big.txt': plenty }), 'assets/big.txt', 10),
      'market.artifact: understated: "assets/big.txt": File is larger than its declared uncompressed size',
    ],
    [
      'overstated',
      declaring(appZip('overstated', { 'assets/big.txt': plenty }), 'assets/big.txt', 5000),
      'market.artifact: overstated: "assets/big.txt" unpacks to 1000 bytes and declares 5000',
    ],
    [
      'stored',
      declaring(
        appZip('stored', { 'assets/kept.txt': [plenty, { level: 0 }] }),
        'assets/kept.txt',
        900,
      ),
      'market.artifact: stored: the archive stores 1000 bytes for "assets/kept.txt" and declares 900',
    ],
  ];
  catalogue.list(cases.map(([id, bytes]) => listed(id, bytes)));
  await daemon.client.market.refresh();
  const events = await daemon.collectEvents(async () => {
    for (const [id, , words] of cases) {
      await refused(daemon.client.market.install(id), 403, 'refused', words);
    }
  });
  for (const [id, , words] of cases) {
    const seen = installs(events, id);
    assert.equal(seen.at(-1)?.phase, 'failed', `${id}: ${JSON.stringify(seen)}`);
    assert.equal(seen.at(-1)?.error, words);
    assert.equal(existsSync(join(daemon.dataRoot, 'apps', id)), false, id);
    assert.ok(!(await daemon.client.apps.list()).some((a) => a.id === id), id);
  }
  assert.deepEqual(await staging(), [], 'no unpacked file stays in staging');
  assert.deepEqual((await daemon.client.market.list()).installed, []);
});
