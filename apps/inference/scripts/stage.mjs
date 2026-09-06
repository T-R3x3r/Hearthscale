// Stages the bundle root a running hearthd reads beside its own executable:
// `<target>/<profile>/resources/inference/engines/<path>/` for every engine
// of this platform whose root is `bundle`, downloaded from the pinned
// release, verified against its sha256 and extracted flat. The installer
// places the same tree inside the app bundle.
//
//   node scripts/stage.mjs [--release]
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const profile = process.argv.includes('--release') ? 'release' : 'debug';
const target =
  process.env.CARGO_TARGET_DIR ?? join(process.env.LOCALAPPDATA ?? process.env.HOME, 'hearthscale-target');
const bundle = resolve(target, profile, 'resources', 'inference');
const platform = process.platform;
const arch = process.arch;
// The system's own tar reads zip and tar.gz alike; a tar earlier on PATH
// (Git's) reads only tar.
const tar = platform === 'win32' ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';

const set = JSON.parse(readFileSync(join(here, '..', 'engine-set.json'), 'utf8'));
const rows = set.engines.filter(
  (e) => e.root === 'bundle' && e.platform === platform && e.cpu.arch === arch,
);
if (rows.length === 0) throw new Error(`engine-set.json has no bundle engine for ${platform}-${arch}`);

async function download(url, sha256) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const got = createHash('sha256').update(bytes).digest('hex');
  if (got !== sha256) throw new Error(`${url}: sha256 ${got}, expected ${sha256}`);
  return bytes;
}

/** Every file under `dir`, at any depth, moved to the top of `into`. */
function flatten(dir, into) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) flatten(path, into);
    else renameSync(path, join(into, entry));
  }
}

for (const row of rows) {
  const dir = join(bundle, 'engines', row.path);
  if (existsSync(dir)) {
    console.log(`${row.path}: present`);
    continue;
  }
  const scratch = join(tmpdir(), `hearthscale-stage-${process.pid}`);
  rmSync(scratch, { recursive: true, force: true });
  mkdirSync(scratch, { recursive: true });
  mkdirSync(dir, { recursive: true });
  for (const asset of row.assets) {
    const name = asset.url.slice(asset.url.lastIndexOf('/') + 1);
    console.log(`${row.path}: downloading ${name}`);
    const archive = join(scratch, name);
    writeFileSync(archive, await download(asset.url, asset.sha256));
    const extracted = join(scratch, 'x');
    mkdirSync(extracted, { recursive: true });
    execFileSync(tar, ['-xf', archive, '-C', extracted], { stdio: 'inherit' });
    flatten(extracted, dir);
    rmSync(extracted, { recursive: true, force: true });
  }
  rmSync(scratch, { recursive: true, force: true });
  console.log(`${row.path}: staged`);
}
mkdirSync(bundle, { recursive: true });
writeFileSync(join(bundle, 'catalog.json'), readFileSync(join(here, '..', 'catalog.json')));
console.log(`bundle root: ${bundle}`);
