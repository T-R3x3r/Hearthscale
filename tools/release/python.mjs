// The Python every command finds, placed in `apps/platform/target/release/python`:
// CPython from python-build-standalone with uv beside it and the packages of
// `python/requirements.txt` in its own site-packages. Each download is pinned
// by its digest, and every package by the hashes of the lock.
//
// `CARGO_BUILD_TARGET` chooses the target, this computer's when it is unset. A
// target of another architecture is filled by this computer's own Python and
// uv, which fetch the target's wheels and compile them to bytecode.
//
//   node tools/release/python.mjs
//
// The lock is written again from `python/requirements.in` with:
//
//   uv pip compile requirements.in --universal --generate-hashes --python-version 3.14 --only-binary :all: --no-config -o requirements.txt
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RELEASE = '20261110';
const VERSION = '3.14.10';
const MINOR = '3.14';
const UV = '0.13.7';

/** Each target: the wheels it takes, and the digests of its Python and its uv. */
const TARGETS = {
  'x86_64-pc-windows-msvc': {
    wheels: 'x86_64-pc-windows-msvc',
    python: '32b6cf90a03e2bc15fda8d2ab7ff78c4870f138887d612932650ce764efaab8f',
    uv: '0cdc5b38fe5a8168ed6a25814f5ba43c21d313dd3187314fccb37b7cec46e021',
  },
  'aarch64-pc-windows-msvc': {
    wheels: 'aarch64-pc-windows-msvc',
    python: '0fc229d477a86e9797d4732b03a5bbc02c503cb81515c986b723038a12c520df',
    uv: '505d9e65e7692bac3ddf98c66754aa26c5050c409c184af30a881a0a72cc85e3',
  },
  // The glibc of Ubuntu 22.04, the oldest system the Linux build runs on.
  'x86_64-unknown-linux-gnu': {
    wheels: 'x86_64-manylinux_2_35',
    python: 'c2ff2e97422f5d3896a16e0317fd212ba977bbf2688d93a6f7a03d817506bd30',
    uv: 'c5221ff41b7892bfc223543883600125f6a47fe845093e0f5bdff4f359196d83',
  },
  'aarch64-unknown-linux-gnu': {
    wheels: 'aarch64-manylinux_2_35',
    python: '38fd50f07170adc29d481913d1c30b17ecb538fbe290315fe1f83d84fdd5b694',
    uv: '71279f8d3c67241e807b9d8db872d1bf541579fb9f08b7d1eb1682196d1e57dc',
  },
};

const HOST = `${{ x64: 'x86_64', arm64: 'aarch64' }[process.arch]}-${
  { win32: 'pc-windows-msvc', linux: 'unknown-linux-gnu' }[process.platform]
}`;
const TARGET = process.env.CARGO_BUILD_TARGET || HOST;
if (!TARGETS[TARGET] || !TARGETS[HOST]) {
  throw new Error(`no Python is pinned for ${TARGETS[TARGET] ? HOST : TARGET}`);
}
if (TARGET.includes('windows') !== HOST.includes('windows')) {
  throw new Error(`the Python for ${TARGET} is staged on its own system`);
}

const repo = fileURLToPath(new URL('../../', import.meta.url));
const targetDir = resolve(process.env.CARGO_TARGET_DIR ?? join(repo, 'apps', 'platform', 'target'));
const release = join(targetDir, process.env.CARGO_BUILD_TARGET ?? '', 'release');
const downloads = join(targetDir, 'python-downloads');
const work = join(release, 'python-work');
const python = join(release, 'python');

/** The pieces of a tree that a target's layout puts in different places. */
function layout(triple) {
  return triple.includes('windows')
    ? {
        windows: true,
        interpreter: 'python.exe',
        bin: '',
        stdlib: 'Lib',
        extensions: 'DLLs',
      }
    : {
        windows: false,
        interpreter: join('bin', 'python3'),
        bin: 'bin',
        stdlib: join('lib', `python${MINOR}`),
        extensions: join('lib', `python${MINOR}`, 'lib-dynload'),
      };
}

/** A system tar that unpacks both kinds of archive and takes a drive letter. */
const TAR =
  process.platform === 'win32' ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';

/** One pinned archive, fetched once into the downloads and checked each time. */
async function pinned(name, url, sha256) {
  const file = join(downloads, name);
  if (!existsSync(file)) {
    mkdirSync(downloads, { recursive: true });
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`${url} answered ${answer.status}`);
    writeFileSync(file, Buffer.from(await answer.arrayBuffer()));
  }
  const digest = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (digest !== sha256) {
    rmSync(file);
    throw new Error(`${name} has the digest ${digest}, not the one pinned`);
  }
  return file;
}

function run(program, args, env = {}) {
  const { status, error } = spawnSync(program, args, {
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });
  if (error) throw error;
  if (status !== 0) throw new Error(`${program} ${args.join(' ')} ended with ${status}`);
}

function unpack(archive, into) {
  mkdirSync(into, { recursive: true });
  run(TAR, ['-xf', archive, '-C', into]);
}

/** A target's Python and uv, unpacked into `into` as one tree: uv beside the
 *  interpreter. */
async function tree(triple, into) {
  const pins = TARGETS[triple];
  const { windows, bin } = layout(triple);
  const pythonArchive = `cpython-${VERSION}+${RELEASE}-${triple}-install_only_stripped.tar.gz`;
  const uvArchive = `uv-${triple}.${windows ? 'zip' : 'tar.gz'}`;
  const pythonFile = await pinned(
    pythonArchive,
    `https://github.com/astral-sh/python-build-standalone/releases/download/${RELEASE}/${encodeURIComponent(pythonArchive)}`,
    pins.python,
  );
  const uvFile = await pinned(
    `uv-${UV}-${triple}.${windows ? 'zip' : 'tar.gz'}`,
    `https://github.com/astral-sh/uv/releases/download/${UV}/${uvArchive}`,
    pins.uv,
  );
  rmSync(into, { recursive: true, force: true });
  unpack(pythonFile, into);
  const unpacked = join(into, 'uv-unpacked');
  unpack(uvFile, unpacked);
  const exe = windows ? 'uv.exe' : 'uv';
  const found = [unpacked, join(unpacked, `uv-${triple}`)].find((dir) =>
    existsSync(join(dir, exe)),
  );
  if (!found) throw new Error(`${uvFile} holds no ${exe}`);
  copyFileSync(join(found, exe), join(into, 'python', bin, exe));
  rmSync(unpacked, { recursive: true, force: true });
  return join(into, 'python');
}

/** What no command has a use for: Tcl/Tk and what draws with it, the
 *  extension modules of CPython's own tests, and on Linux the library a
 *  program embeds Python through, beside an interpreter that links none, and
 *  `_dbm`, which links Berkeley DB under the Sleepycat licence. */
function leaveOut(root, triple) {
  const { windows, stdlib, extensions } = layout(triple);
  const rules = [
    [stdlib, /^(tkinter|idlelib|turtledemo|turtle\.py)$/],
    [extensions, /^(_tkinter|_test\w*|_ctypes_test|_dbm)[.]/],
    ...(windows
      ? [
          ['', /^tcl$/],
          [extensions, /^tcl\w*\.dll$/],
        ]
      : [
          ['bin', /^idle3/],
          ['lib', /^((itcl|tcl|tk|thread)[\d.]+|libtcl.*\.so|libpython.*\.so.*)$/],
        ]),
  ];
  for (const [folder, rule] of rules) {
    for (const entry of readdirSync(join(root, folder))) {
      if (rule.test(entry)) rmSync(join(root, folder, entry), { recursive: true, force: true });
    }
  }
}

const own = layout(TARGET);
const root = await tree(TARGET, work);
const host = TARGET === HOST ? root : await tree(HOST, join(targetDir, 'python-host'));
const hostPython = join(host, layout(HOST).interpreter);
const hostUv = join(host, layout(HOST).bin, layout(HOST).windows ? 'uv.exe' : 'uv');
leaveOut(root, TARGET);

const sitePackages = join(root, own.stdlib, 'site-packages');
run(
  hostUv,
  [
    'pip',
    'install',
    '--no-config',
    '--python',
    hostPython,
    '--target',
    sitePackages,
    '--python-platform',
    TARGETS[TARGET].wheels,
    '--python-version',
    MINOR,
    '--only-binary',
    ':all:',
    '--require-hashes',
    '--link-mode',
    'copy',
    '-r',
    join(repo, 'tools', 'release', 'python', 'requirements.txt'),
  ],
  { UV_CACHE_DIR: join(downloads, 'uv-cache'), UV_PYTHON_DOWNLOADS: 'never' },
);
// The packages' commands name the interpreter by the path it has here, and
// their test suites serve no command.
for (const folder of ['bin', 'share'])
  rmSync(join(sitePackages, folder), { recursive: true, force: true });
for (const entry of readdirSync(sitePackages, { recursive: true, withFileTypes: true })) {
  if (entry.isDirectory() && entry.name === 'tests') {
    rmSync(join(entry.parentPath, entry.name), { recursive: true, force: true });
  }
}

// The installed tree is read-only and does not keep the files' times, so the
// bytecode checks no source.
run(hostPython, [
  '-I',
  '-m',
  'compileall',
  '-q',
  '-f',
  '--invalidation-mode',
  'unchecked-hash',
  join(root, own.stdlib),
]);

if (own.windows) copyFileSync(join(root, 'python.exe'), join(root, 'python3.exe'));
writeFileSync(
  join(root, 'SOURCES.txt'),
  `This is CPython ${VERSION} as python-build-standalone ${RELEASE} builds it, under the
licences its LICENSE.txt names, from
https://github.com/astral-sh/python-build-standalone/releases/tag/${RELEASE}.

uv is uv ${UV}, under the MIT or the Apache-2.0 licence, from
https://github.com/astral-sh/uv/releases/tag/${UV}.

The packages in ${own.stdlib.replaceAll('\\', '/')}/site-packages come from PyPI, each under the
licence its .dist-info folder holds.
`,
);
rmSync(python, { recursive: true, force: true });
renameSync(root, python);
rmSync(work, { recursive: true, force: true });
console.log(`python: ${python}`);
