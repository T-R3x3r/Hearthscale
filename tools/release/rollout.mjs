// A staged rollout: the share of installs that a release's update reaches,
// as `stagingPercentage` in each update file the release carries: the
// client's `latest.yml` and its per-system twins, and the Server's
// `server.json`. electron-updater and the Server weigh it against the place
// each install keeps, so the same installs stay in as the share grows; 100
// opens the release to every install. A new install takes the newest
// release whatever the share.
//
// A rollout starts in the release workflow: a run dispatched by hand with a
// share below 100 stages its release tree with `--dir` before it publishes,
// so no install takes the release before the share holds. A release from a
// pushed tag reaches every install. This tool then raises the share of the
// published release, step by step, up to 100.
//
//   node tools/release/rollout.mjs <tag> <percent>         a release on the feed repository, through `gh`
//   node tools/release/rollout.mjs --dir <dir> <percent>   a release tree: the release job's, or the mock feed's
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FEED = 'T-R3x3r/hearthscale-releases';
/** The update files an updater reads; `server.yml` and `server-arm64.yml` are
 *  the Server installer's manifests, which no updater reads. */
const UPDATE_FILE = /^(latest(-[a-z0-9]+)?\.yml|server\.json)$/;

const [first, second, third] = process.argv.slice(2);
const local = first === '--dir';
const percent = Number(local ? third : second);
const target = local ? second : first;
if (!target || !Number.isInteger(percent) || percent < 1 || percent > 100) {
  console.error('usage: node tools/release/rollout.mjs <tag> <percent> | --dir <dir> <percent>');
  console.error('percent is a whole number from 1 to 100');
  process.exit(1);
}

/** Sets the share in every update file of a folder; answers the files. */
function stage(dir) {
  const files = readdirSync(dir).filter((name) => UPDATE_FILE.test(name));
  if (files.length === 0) throw new Error(`${dir} holds no latest.yml`);
  for (const name of files) {
    const path = join(dir, name);
    if (name.endsWith('.json')) {
      const manifest = JSON.parse(readFileSync(path, 'utf8'));
      const staged = { ...manifest, stagingPercentage: percent };
      writeFileSync(path, `${JSON.stringify(staged, null, 2)}\n`);
      continue;
    }
    const kept = readFileSync(path, 'utf8')
      .split('\n')
      .filter((line) => !line.startsWith('stagingPercentage:'))
      .join('\n')
      .replace(/\n*$/, '\n');
    writeFileSync(path, `${kept}stagingPercentage: ${percent}\n`);
  }
  return files;
}

const gh = (...args) => execFileSync('gh', args, { stdio: ['ignore', 'pipe', 'inherit'] });

if (local) {
  for (const name of stage(target)) console.log(`${join(target, name)}: ${percent}%`);
} else {
  const dir = mkdtempSync(join(tmpdir(), 'hearthscale-rollout-'));
  try {
    gh(
      'release',
      'download',
      target,
      '--repo',
      FEED,
      '--pattern',
      '*.yml',
      '--pattern',
      'server.json',
      '--dir',
      dir,
    );
    const files = stage(dir);
    gh(
      'release',
      'upload',
      target,
      '--repo',
      FEED,
      '--clobber',
      ...files.map((name) => join(dir, name)),
    );
    for (const name of files) console.log(`${FEED} ${target} ${name}: ${percent}%`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
