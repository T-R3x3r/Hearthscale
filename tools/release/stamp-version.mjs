// One version for everything a release ships, across three toolchains.
// `apps/desktop/package.json` is the source of truth; every other package
// file, the Rust manifests and the two Tauri configurations are written from
// it, and each one is read back afterwards. The numbers that say whether two
// peers can talk, `MANIFEST_API` and `CONTRACT_VERSION`, are not versions of a
// release and stay apart.
//
//   node tools/release/stamp-version.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const repo = new URL('../../', import.meta.url);
const read = (path) => readFileSync(fileURLToPath(new URL(path, repo)), 'utf8');
const write = (path, text) => writeFileSync(fileURLToPath(new URL(path, repo)), text);

const SOURCE = 'apps/desktop/package.json';
const PACKAGES = [
  'apps/api/package.json',
  'apps/inference/shell/ui/package.json',
  'apps/installer/ui/package.json',
  'apps/landing/package.json',
  'packages/app/package.json',
  'packages/app-ui/package.json',
  'packages/client/package.json',
  'packages/contract/package.json',
  'packages/db/package.json',
  'packages/ui/package.json',
];
const CARGO = [
  'apps/helper/Cargo.toml',
  'apps/platform/Cargo.toml',
  'apps/inference/hearthd/Cargo.toml',
  'apps/inference/shell/Cargo.toml',
  'apps/installer/Cargo.toml',
];
const TAURI = ['apps/inference/shell/tauri.conf.json', 'apps/installer/tauri.conf.json'];

// A semantic version with an optional pre-release, such as 0.2.0-test.1,
// which every one of the three toolchains takes.
const version = JSON.parse(read(SOURCE)).version;
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/.test(version)) {
  throw new Error(`${SOURCE}: "${version}" is not an x.y.z or x.y.z-pre version`);
}

// The `version` key of the `[package]` table, or of the `[workspace.package]`
// table whose version the platform's crates inherit.
const CARGO_VERSION = /(\[(?:workspace\.)?package\][^[]*?\nversion = ")([^"]*)(")/;
const TAURI_VERSION = /("version": ")([^"]*)(")/;

for (const path of PACKAGES) {
  const text = read(path);
  if (!TAURI_VERSION.test(text)) throw new Error(`${path}: no version`);
  write(path, text.replace(TAURI_VERSION, `$1${version}$3`));
}

for (const path of CARGO) {
  const text = read(path);
  if (!CARGO_VERSION.test(text)) throw new Error(`${path}: no package version`);
  write(path, text.replace(CARGO_VERSION, `$1${version}$3`));
}

for (const path of TAURI) {
  const text = read(path);
  if (!TAURI_VERSION.test(text)) throw new Error(`${path}: no version`);
  write(path, text.replace(TAURI_VERSION, `$1${version}$3`));
}

const stamped = [
  [SOURCE, JSON.parse(read(SOURCE)).version],
  ...PACKAGES.map((path) => [path, JSON.parse(read(path)).version]),
  ...CARGO.map((path) => [path, read(path).match(CARGO_VERSION)?.[2]]),
  ...TAURI.map((path) => [path, JSON.parse(read(path)).version]),
];
const disagree = stamped.filter(([, found]) => found !== version);
if (disagree.length > 0) {
  for (const [path, found] of disagree) console.error(`${path}: ${found}`);
  throw new Error(`version ${version} did not reach every manifest`);
}
console.log(`version ${version}\n${stamped.map(([path]) => `  ${path}`).join('\n')}`);
