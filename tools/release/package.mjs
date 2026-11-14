// The Windows package, from the step list the release job runs, in the one
// order that works: the design system, the app UI kit and the shell's
// webview before the programs that embed them,
// the platform's, the client's native helper's and the Server's
// Rust programs and the Python every command finds before the staging that
// copies them out of their Cargo target directories, the site's build
// of the documentation the client carries, and electron-builder last, over
// a `resources` tree that is already complete. The shell needs the runtime
// that `shell/build-runtime.sh` writes to `build-output/shell-runtime`.
//
//   pnpm --filter @hearthscale/desktop package
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const output = join(repo, 'build-output');

function run(command, args, cwd) {
  console.log(`\n> ${command} ${args.join(' ')}`);
  execFileSync(command, args, { cwd: cwd ?? repo, stdio: 'inherit', shell: true });
}

run('node', ['tools/release/stamp-version.mjs']);
run('pnpm', ['--filter', '@hearthscale/ui', 'build']);
run('pnpm', ['--filter', '@hearthscale/app-ui', 'build']);
run('pnpm', ['--filter', '@hearthscale/inference-ui', 'build']);
run('cargo', ['build', '--release'], join(repo, 'apps', 'platform'));
run('node', ['tools/release/old-sandbox.mjs']);
run('node', ['tools/release/shell.mjs', join(output, 'shell-runtime')]);
run('node', ['tools/release/python.mjs']);
run('cargo', ['build', '--release'], join(repo, 'apps', 'helper'));
run('pnpm', ['--filter', '@hearthscale/desktop', 'build']);
run('pnpm', ['--filter', '@hearthscale/landing', 'build']);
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
