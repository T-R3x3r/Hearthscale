// The Windows package, from the step list the release job runs, in the one
// order that works: the design system and the shell's webview before the
// programs that embed them, the sandbox helper before the platform build
// that carries it, the Server's Rust programs before the staging that
// copies them out of the Cargo target directory, and electron-builder last,
// over a `resources` tree that is already complete.
//
//   pnpm --filter @hearthscale/desktop package
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../', import.meta.url));
// Both build trees stay outside the checkout, because Dropbox holds file
// locks there that break a rebuild in place.
const target =
  process.env.CARGO_TARGET_DIR ??
  join(process.env.LOCALAPPDATA ?? process.env.HOME, 'hearthscale-target');
const output = join(process.env.LOCALAPPDATA ?? process.env.HOME, 'hearthscale-package');

function run(command, args, cwd) {
  console.log(`\n> ${command} ${args.join(' ')}`);
  execFileSync(command, args, {
    cwd: cwd ?? repo,
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, CARGO_TARGET_DIR: target },
  });
}

run('node', ['tools/release/stamp-version.mjs']);
run('pnpm', ['--filter', '@hearthscale/ui', 'build']);
run('pnpm', ['--filter', '@hearthscale/inference-ui', 'build']);
run('cargo', ['build', '--release'], join(repo, 'apps', 'srt-win'));
run('pnpm', ['--filter', 'hearthp', 'build']);
run('node', ['tools/release/link-resources.mjs']);
run('pnpm', ['--filter', '@hearthscale/desktop', 'build']);
run(
  'cargo',
  ['build', '--release', '-p', 'hearthd', '-p', 'hearthscale-server'],
  join(repo, 'apps', 'inference'),
);
run('node', ['tools/release/stage-resources.mjs']);
run(
  'pnpm',
  [
    'exec',
    'electron-builder',
    '--win',
    '--publish',
    'never',
    `--config.directories.output=${output}`,
  ],
  join(repo, 'apps', 'desktop'),
);
console.log(`\npackage: ${output}`);
