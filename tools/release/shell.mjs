// The shell the fence runs every command through on Windows, placed in
// `apps/platform/target/release/shell`: Git for Windows' portable build with
// the MSYS runtime and gawk that `shell/build-runtime.sh` builds from source.
// A container relocates a program that has not opted into address space
// randomization, which breaks the runtime's fork, so every program below the
// shell gets the flag, and one that cannot take it, with no relocations of its
// own, is rebuilt or left out.
//
// `CARGO_BUILD_TARGET` chooses the portable build. The one for Windows on Arm
// holds native `git` and the same x64 `usr/bin`, which Windows runs emulated, so
// both take the one runtime.
//
//   bash tools/release/shell/build-runtime.sh <out>    in MSYS2, once
//   node tools/release/shell.mjs <out>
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
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '2.56.0.4';
const TAG = 'v2.56.0.windows.4';
const TARGET = process.env.CARGO_BUILD_TARGET ?? '';
const PORTABLE =
  TARGET === 'aarch64-pc-windows-msvc'
    ? {
        asset: `PortableGit-${VERSION}-arm64.7z.exe`,
        sha256: '044110f9d951858452ddb5e4b5415ea0f2b5b2598e794d6fec77fe28b9aa8cc0',
      }
    : {
        asset: `PortableGit-${VERSION}-64-bit.7z.exe`,
        sha256: 'b1f3e52216e2ed6882d1bebfd4d3fdf319bec40d2edbbf9fd26ec4fd3fce7ed1',
      };

const repo = fileURLToPath(new URL('../../', import.meta.url));
const runtime = resolve(process.argv[2] ?? join(repo, 'build-output', 'shell-runtime'));
const release = join(
  process.env.CARGO_TARGET_DIR ?? join(repo, 'apps', 'platform', 'target'),
  TARGET,
  'release',
);
const work = join(release, 'shell-work');
const archive = join(release, PORTABLE.asset);
const shell = join(release, 'shell');

/** What a command has no use for: the launchers, the documentation, the
 *  editor, and the first-start step, which would copy this computer's
 *  `hosts` file. */
const UNUSED = [
  'git-bash.exe',
  'git-cmd.exe',
  'README.portable',
  'post-install.bat',
  'etc/post-install',
  'ucrt64/share/doc',
  'clangarm64/share/doc',
  'usr/share/doc',
  'usr/share/man',
  'usr/share/info',
  'usr/share/vim',
  'usr/bin/vim.exe',
];

/** Programs with no relocations that no command needs. */
const LEFT_OUT = new Set(['pdftotext.exe', 'grcat.exe', 'pwcat.exe']);

/** The names gawk goes by, each a copy. */
const GAWK = /^(awk|gawk|gawk-[\d.]+)\.exe$/;

async function fetchArchive() {
  if (existsSync(archive)) return;
  mkdirSync(release, { recursive: true });
  const url = `https://github.com/git-for-windows/git/releases/download/${TAG}/${PORTABLE.asset}`;
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} answered ${answer.status}`);
  writeFileSync(archive, Buffer.from(await answer.arrayBuffer()));
}

function checkArchive() {
  const digest = createHash('sha256').update(readFileSync(archive)).digest('hex');
  if (digest !== PORTABLE.sha256) {
    rmSync(archive);
    throw new Error(`the portable build's digest is ${digest}, not the one pinned`);
  }
}

const DYNAMIC_BASE = 0x0040;

/** Sets the flag on one program, which fails where it has no relocations. */
function flag(file) {
  const data = readFileSync(file);
  if (data.length < 0x40 || data.toString('latin1', 0, 2) !== 'MZ') return;
  const pe = data.readUInt32LE(0x3c);
  if (pe + 0x100 > data.length || data.toString('latin1', pe, pe + 4) !== 'PE\0\0') return;
  const optional = pe + 24;
  if (data.readUInt16LE(optional) !== 0x20b) return;
  const at = optional + 70;
  const flags = data.readUInt16LE(at);
  if (flags & DYNAMIC_BASE) return;
  const stripped = data.readUInt16LE(pe + 22) & 1;
  const size = data.readUInt32LE(optional + 0x70 + 5 * 8 + 4);
  if (stripped || size === 0) throw new Error(`${file} has no relocations`);
  data.writeUInt16LE(flags | DYNAMIC_BASE, at);
  writeFileSync(file, data);
}

/** Every program and library below a folder. */
function* programs(folder) {
  for (const entry of readdirSync(folder)) {
    const path = join(folder, entry);
    if (statSync(path).isDirectory()) yield* programs(path);
    else if (/\.(exe|dll)$/i.test(entry)) yield [path, entry];
  }
}

await fetchArchive();
checkArchive();
rmSync(work, { recursive: true, force: true });
// 7-Zip's status 1 is a warning: the Arm archive carries data after its end,
// and every file in it still unpacks.
const { status } = spawnSync(archive, ['-y', `-o${work}`], { stdio: 'ignore' });
if (status !== 0 && status !== 1) throw new Error(`${archive} ended with ${status}`);
for (const path of UNUSED) rmSync(join(work, path), { recursive: true, force: true });
copyFileSync(join(runtime, 'msys-2.0.dll'), join(work, 'usr', 'bin', 'msys-2.0.dll'));
for (const [path, name] of programs(work)) {
  if (GAWK.test(name)) copyFileSync(join(runtime, 'gawk.exe'), path);
  if (LEFT_OUT.has(name)) {
    rmSync(path);
    continue;
  }
  flag(path);
}
const patch = 'cygwin-winsup.patch';
copyFileSync(join(repo, 'tools', 'release', 'shell', patch), join(work, patch));
writeFileSync(
  join(work, 'SOURCES.txt'),
  `This shell is Git for Windows ${TAG}, under the licences its LICENSE.txt names,
with its source at https://github.com/git-for-windows/git/releases/tag/${TAG}.

usr/bin/msys-2.0.dll is the MSYS2 runtime, under the GNU LGPL version 3 or later,
built from https://github.com/git-for-windows/msys2-runtime at the commit that
tools/release/shell/build-runtime.sh pins, with the changes in ${patch} beside
this file, from https://github.com/xoviat/cygwin.

gawk and awk are GNU Awk, under the GNU GPL version 3 or later, built without
changes from https://ftp.gnu.org/gnu/gawk/.
`,
);
rmSync(shell, { recursive: true, force: true });
renameSync(work, shell);
console.log(`shell: ${shell}`);
