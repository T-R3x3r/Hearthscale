// The shell the fence runs every command through on Windows, placed in
// `apps/platform/target/release/shell`: Git for Windows' portable build with
// the MSYS runtime and gawk that `shell/build-runtime.sh` builds from source.
// A container relocates a program that has not opted into address space
// randomization, which breaks the runtime's fork, so every program below the
// shell gets the flag, and one that cannot take it, with no relocations of its
// own, is rebuilt or left out.
//
//   bash tools/release/shell/build-runtime.sh <out>    in MSYS2, once
//   node tools/release/shell.mjs <out>
import { execFileSync } from 'node:child_process';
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
const SHA256 = 'b1f3e52216e2ed6882d1bebfd4d3fdf319bec40d2edbbf9fd26ec4fd3fce7ed1';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const runtime = resolve(process.argv[2] ?? join(repo, 'build-output', 'shell-runtime'));
const release = join(
  process.env.CARGO_TARGET_DIR ?? join(repo, 'apps', 'platform', 'target'),
  'release',
);
const work = join(release, 'shell-work');
const archive = join(release, `PortableGit-${VERSION}.7z.exe`);
const shell = join(release, 'shell');

/** What a command has no use for: the launchers, the documentation, what only
 *  a person at a terminal reads, and the first-start step, which would copy
 *  this computer's `hosts` file; the fence makes the links a shell needs. */
const UNUSED = [
  'git-bash.exe',
  'git-cmd.exe',
  'README.portable',
  'post-install.bat',
  'etc/post-install',
  'ucrt64/share/doc',
  'usr/share/doc',
  'usr/share/man',
  'usr/share/info',
];

/** Programs with no relocations that no command needs. */
const LEFT_OUT = new Set(['pdftotext.exe', 'grcat.exe', 'pwcat.exe']);

/** The names gawk goes by, each a copy. */
const GAWK = /^(awk|gawk|gawk-[\d.]+)\.exe$/;

async function fetchArchive() {
  if (existsSync(archive)) return;
  mkdirSync(release, { recursive: true });
  const url = `https://github.com/git-for-windows/git/releases/download/${TAG}/PortableGit-${VERSION}-64-bit.7z.exe`;
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} answered ${answer.status}`);
  writeFileSync(archive, Buffer.from(await answer.arrayBuffer()));
}

function checkArchive() {
  const digest = createHash('sha256').update(readFileSync(archive)).digest('hex');
  if (digest !== SHA256) {
    rmSync(archive);
    throw new Error(`the portable build's digest is ${digest}, not the one pinned`);
  }
}

const DYNAMIC_BASE = 0x0040;

/** Sets the flag on one program: an answer of `relocations` is a program
 *  that cannot take it. */
function flag(file) {
  const data = readFileSync(file);
  if (data.length < 0x40 || data.toString('latin1', 0, 2) !== 'MZ') return 'other';
  const pe = data.readUInt32LE(0x3c);
  if (pe + 0x100 > data.length || data.toString('latin1', pe, pe + 4) !== 'PE\0\0') return 'other';
  const optional = pe + 24;
  if (data.readUInt16LE(optional) !== 0x20b) return 'other';
  const at = optional + 70;
  const flags = data.readUInt16LE(at);
  if (flags & DYNAMIC_BASE) return 'set';
  const stripped = data.readUInt16LE(pe + 22) & 1;
  const size = data.readUInt32LE(optional + 0x70 + 5 * 8 + 4);
  if (stripped || size === 0) return 'relocations';
  data.writeUInt16LE(flags | DYNAMIC_BASE, at);
  writeFileSync(file, data);
  return 'set';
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
execFileSync(archive, ['-y', `-o${work}`], { stdio: 'ignore' });
for (const path of UNUSED) rmSync(join(work, path), { recursive: true, force: true });
copyFileSync(join(runtime, 'msys-2.0.dll'), join(work, 'usr', 'bin', 'msys-2.0.dll'));
for (const [path, name] of programs(work)) {
  if (GAWK.test(name)) copyFileSync(join(runtime, 'gawk.exe'), path);
  if (LEFT_OUT.has(name)) {
    rmSync(path);
    continue;
  }
  if (flag(path) === 'relocations') throw new Error(`${path} has no relocations`);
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
