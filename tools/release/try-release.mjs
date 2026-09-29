// The release as a user meets it, on this machine and against no public
// release: the loopback feed over the last `package` output, and the
// bootstrapper pointed at it. The bootstrapper downloads the package,
// verifies it, installs it silently and starts the installed client, which
// runs on the real data root exactly as a released build does.
//
//   pnpm --filter @hearthscale/desktop package     the client package and its latest.yml
//   cargo build --release                          in apps/installer
//   node tools/release/try-release.mjs
//
// The feed stops when the bootstrapper exits.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const feedDir = join(repo, 'build-output');
const installer = join(
  process.env.CARGO_TARGET_DIR ?? join(repo, 'apps', 'installer', 'target'),
  'release',
  'hearthscale-installer.exe',
);
for (const [what, path] of [
  ['the package feed', join(feedDir, 'latest.yml')],
  ['the bootstrapper', installer],
]) {
  if (!existsSync(path)) {
    console.error(`${what} is missing: ${path}`);
    process.exit(1);
  }
}

const feed = spawn(
  process.execPath,
  [fileURLToPath(new URL('mock-update-server.mjs', import.meta.url)), feedDir],
  { stdio: 'inherit' },
);
// The client the bootstrapper starts inherits this environment, and the
// Electron binary runs as plain Node while that variable is set.
const env = { ...process.env, HEARTHSCALE_MOCK_UPDATES: '1' };
delete env.ELECTRON_RUN_AS_NODE;
const run = spawn(installer, [], { env, stdio: 'inherit' });
run.on('exit', (code) => {
  feed.kill();
  process.exit(code ?? 0);
});
