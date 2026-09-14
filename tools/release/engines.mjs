// The inference bundle root: every engine of one platform whose
// `engine-set.json` row says `root: "bundle"`, fetched from its pinned
// release, verified against its sha256 and extracted flat into
// `<bundle>/engines/<path>/`, plus the release's `catalog.json`. A running
// `hearthd` reads this tree beside its own executable, and the installed
// client carries the same tree at `resources/inference`.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const inference = fileURLToPath(new URL('../../apps/inference/', import.meta.url));
// One extractor for both archive shapes: bsdtar reads zip and tar.gz
// alike. Windows ships it as `tar` in System32, where a tar earlier on
// PATH (Git's) cannot shadow it; macOS ships it as `tar`; Linux ships GNU
// tar instead, which reads no zip, so a Linux release machine takes
// `bsdtar` from libarchive-tools.
const tar =
  process.platform === 'win32'
    ? join(process.env.SystemRoot, 'System32', 'tar.exe')
    : process.platform === 'linux'
      ? 'bsdtar'
      : 'tar';

async function download(url, sha256) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const got = createHash('sha256').update(bytes).digest('hex');
  if (got !== sha256) throw new Error(`${url}: sha256 ${got}, expected ${sha256}`);
  return bytes;
}

/** Every file under `dir`, at any depth, moved to the top of `into`. A
 *  symbolic link moves as a link: the macOS archive names each dylib by
 *  version through links, and one whose target has already moved would
 *  not survive a stat that followed it. */
function flatten(dir, into) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (lstatSync(path).isDirectory()) flatten(path, into);
    else renameSync(path, join(into, entry));
  }
}

/** Moves a finished directory into place. Windows refuses the move while
 *  another program holds a handle on a file that was just written, and
 *  Dropbox holds one on everything inside the checkout. */
async function moveInto(from, to) {
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(from, to);
      return;
    } catch (e) {
      if (attempt === 20 || (e.code !== 'EBUSY' && e.code !== 'EPERM')) throw e;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}

/** Fills `bundle` for this platform. Each engine directory is assembled
 *  outside the destination and moved in only once every asset has been
 *  verified, so an interrupted run leaves no directory that a later run
 *  would read as present. */
export async function stageInferenceBundle(bundle) {
  const set = JSON.parse(readFileSync(join(inference, 'engine-set.json'), 'utf8'));
  const rows = set.engines.filter(
    (e) => e.root === 'bundle' && e.platform === process.platform && e.cpu.arch === process.arch,
  );
  if (rows.length === 0) {
    throw new Error(`engine-set.json has no bundle engine for ${process.platform}-${process.arch}`);
  }
  for (const row of rows) {
    const dir = join(bundle, 'engines', row.path);
    if (existsSync(dir)) {
      console.log(`${row.path}: present`);
      continue;
    }
    const scratch = join(tmpdir(), `hearthscale-stage-${process.pid}`);
    rmSync(scratch, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
    mkdirSync(join(scratch, 'x'), { recursive: true });
    for (const asset of row.assets) {
      const name = asset.url.slice(asset.url.lastIndexOf('/') + 1);
      console.log(`${row.path}: downloading ${name}`);
      const archive = join(scratch, name);
      writeFileSync(archive, await download(asset.url, asset.sha256));
      const extracted = join(scratch, 'x');
      execFileSync(tar, ['-xf', archive, '-C', extracted], { stdio: 'inherit' });
      rmSync(archive, { force: true });
    }
    const staged = join(scratch, 'engine');
    mkdirSync(staged, { recursive: true });
    flatten(join(scratch, 'x'), staged);
    mkdirSync(join(bundle, 'engines'), { recursive: true });
    await moveInto(staged, dir);
    rmSync(scratch, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
    console.log(`${row.path}: staged`);
  }
  mkdirSync(bundle, { recursive: true });
  writeFileSync(join(bundle, 'catalog.json'), readFileSync(join(inference, 'catalog.json')));
}
