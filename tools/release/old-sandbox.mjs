// Builds `srt-win.exe`, the helper of the sandbox that earlier versions set up
// on Windows, into `apps/platform/target/release`. The installer runs its
// `uninstall` to take that sandbox off a computer. Its source stays in the
// history, at the last commit that holds it.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const COMMIT = '2b45fbe8';

const TARGET = process.env.CARGO_BUILD_TARGET ?? '';
const repo = fileURLToPath(new URL('../../', import.meta.url));
const release = join(
  process.env.CARGO_TARGET_DIR ?? join(repo, 'apps', 'platform', 'target'),
  TARGET,
  'release',
);
const work = join(release, 'old-sandbox');
const archive = join(release, 'old-sandbox.tar');

execFileSync('git', ['fetch', '--quiet', 'origin', 'main'], { cwd: repo, stdio: 'inherit' });
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
execFileSync('git', ['archive', `--output=${archive}`, COMMIT, 'apps/srt-win'], { cwd: repo });
execFileSync('tar', ['-xf', 'old-sandbox.tar', '-C', 'old-sandbox'], { cwd: release });
rmSync(archive);
const crate = join(work, 'apps', 'srt-win');
execFileSync('cargo', ['build', '--release'], {
  cwd: crate,
  stdio: 'inherit',
  env: { ...process.env, CARGO_TARGET_DIR: join(crate, 'target') },
});
copyFileSync(join(crate, 'target', TARGET, 'release', 'srt-win.exe'), join(release, 'srt-win.exe'));
console.log(`old sandbox helper: ${join(release, 'srt-win.exe')}`);
