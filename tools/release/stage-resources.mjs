// Copies the platform, the inference programs and the client's native
// helper into `apps/desktop/resources` — the tree the client reads at
// `process.resourcesPath` once installed, and from the repository while a
// development run has no `resources` of its own.
//
//   node tools/release/stage-resources.mjs
//
// The programs are copied out of the Cargo target directories, which
// `CARGO_TARGET_DIR` can move anywhere, so no `extraResources` entry can
// name a fixed source for them.
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const EXE = process.platform === 'win32' ? '.exe' : '';
const repo = fileURLToPath(new URL('../../', import.meta.url));
const resources = join(repo, 'apps', 'desktop', 'resources');

/** The release folder of one Cargo workspace, for the target the build names. */
function releaseOf(workspace) {
  return join(
    process.env.CARGO_TARGET_DIR ?? join(repo, 'apps', workspace, 'target'),
    process.env.CARGO_BUILD_TARGET ?? '',
    'release',
  );
}

/** The Server program, under the name this platform's install layout gives
 *  it. macOS takes Tauri's application bundle whole, because a bundle is
 *  sealed over its own contents and the executable alone is not the
 *  program; Windows and Linux take the bare executable. */
function stageServer(release, into) {
  if (process.platform === 'darwin') {
    const bundle = join(into, 'Hearthscale Server.app');
    rmSync(bundle, { recursive: true, force: true });
    cpSync(join(release, 'bundle', 'macos', 'Hearthscale Server.app'), bundle, {
      recursive: true,
    });
    return;
  }
  copyFileSync(
    join(release, `hearthscale-server${EXE}`),
    join(into, process.platform === 'win32' ? 'Hearthscale Server.exe' : 'hearthscale-server'),
  );
}

/** A package's folder as Node's lookup finds it from `from`: the nearest
 *  `node_modules/<name>` up the tree. */
function packageDir(from, name) {
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', ...name.split('/'));
    if (existsSync(join(candidate, 'package.json'))) return candidate;
    if (dirname(dir) === dir) return null;
  }
}

/** The MCP SDK and zod with every package they depend on, which the
 *  platform copies for the connectors to import, as one `node_modules`
 *  tree. */
function stageSdk(into) {
  const sdk = packageDir(repo, '@modelcontextprotocol/sdk');
  if (!sdk) throw new Error('node_modules holds no @modelcontextprotocol/sdk; run pnpm install');
  const queue = [
    ['@modelcontextprotocol/sdk', repo],
    ['zod', sdk],
  ];
  const copied = new Set();
  while (queue.length > 0) {
    const [name, from] = queue.shift();
    if (copied.has(name)) continue;
    const source = packageDir(from, name);
    if (!source) continue;
    copied.add(name);
    cpSync(source, join(into, 'node_modules', ...name.split('/')), {
      recursive: true,
      dereference: true,
    });
    const manifest = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'));
    for (const field of ['dependencies', 'optionalDependencies']) {
      for (const dependency of Object.keys(manifest[field] ?? {})) queue.push([dependency, source]);
    }
  }
}

/** The platform's program and what it reads beside itself: the JS host,
 *  esbuild, the program that starts a container, the Python every command
 *  finds, on Windows the shell every command runs through and the helper the
 *  installer takes the old sandbox off with, the kit every view loads, and the
 *  MCP SDK. */
function stagePlatform(into) {
  const release = releaseOf('platform');
  rmSync(into, { recursive: true, force: true });
  mkdirSync(into, { recursive: true });
  const programs = ['hearthp', 'hearthscale-jshost', 'esbuild'];
  if (process.platform !== 'darwin') {
    programs.push('hearthscale-fence');
    cpSync(join(release, 'python'), join(into, 'python'), {
      recursive: true,
      verbatimSymlinks: true,
    });
  }
  if (process.platform === 'win32') {
    programs.push('srt-win');
    cpSync(join(release, 'shell'), join(into, 'shell'), { recursive: true });
  }
  for (const program of programs) {
    copyFileSync(join(release, `${program}${EXE}`), join(into, `${program}${EXE}`));
  }
  cpSync(join(release, 'ui'), join(into, 'ui'), { recursive: true });
  stageSdk(into);
}

stagePlatform(join(resources, 'hearthp'));
const helper = join(resources, 'helper');
mkdirSync(helper, { recursive: true });
copyFileSync(
  join(releaseOf('helper'), `hearthscale-helper${EXE}`),
  join(helper, `hearthscale-helper${EXE}`),
);
const inference = join(resources, 'inference');
mkdirSync(inference, { recursive: true });
copyFileSync(join(releaseOf('inference'), `hearthd${EXE}`), join(inference, `hearthd${EXE}`));
stageServer(releaseOf('inference'), inference);
console.log(`resources: ${resources}`);
