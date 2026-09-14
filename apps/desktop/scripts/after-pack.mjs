// The macOS signing pass over what electron-builder's own list does not
// reach: `hearthd`, the Server bundle, every engine binary and dylib,
// node-pty's `spawn-helper` and every `.node` arrive through
// `extraResources` and `asarUnpack`, outside the executable the packager
// signs.
//
// It runs on `afterPack` rather than `afterSign` because electron-builder
// notarises inside its signing step: a binary signed after that would
// invalidate both the notarisation ticket and the app bundle's own seal.
// Here every binary is signed first, and the packager's signature then
// seals a tree that is already complete.
import { execFileSync } from 'node:child_process';
import { closeSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';

/** Mach-O and its fat wrapper, in both byte orders. */
const MACH_O = new Set([0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xcafebabe, 0xbebafeca]);

function isMachO(path) {
  const fd = openSync(path, 'r');
  try {
    const head = Buffer.alloc(4);
    return readSync(fd, head, 0, 4, 0) === 4 && MACH_O.has(head.readUInt32BE(0));
  } finally {
    closeSync(fd);
  }
}

/** Everything under `dir` that carries a signature of its own. A nested
 *  bundle counts as one item: signing a file inside it would break the
 *  bundle's seal, so the bundle is signed whole. */
function signable(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (entry.name.endsWith('.app') || entry.name.endsWith('.framework')) found.push(path);
      else found.push(...signable(path));
    } else if (isMachO(path)) {
      found.push(path);
    }
  }
  return found;
}

export default async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;
  const identity = process.env.APPLE_SIGNING_IDENTITY;
  if (!identity) throw new Error('APPLE_SIGNING_IDENTITY is empty, so nothing can be signed');

  const { packager } = context;
  // The certificate lives in the keychain electron-builder imported it
  // into, which is not in the search list, so every call names that
  // keychain. A machine whose login keychain holds the identity has none.
  const { keychainFile } = await packager.codeSigningInfo.value;
  const entitlements = join(packager.buildResourcesDir, 'entitlements.mac.plist');
  for (const path of signable(packager.getResourcesDir(context.appOutDir))) {
    console.log(`  • signing ${path}`);
    execFileSync(
      'codesign',
      [
        '--force',
        '--options',
        'runtime',
        '--timestamp',
        '--sign',
        identity,
        '--entitlements',
        entitlements,
        ...(keychainFile ? ['--keychain', keychainFile] : []),
        path,
      ],
      { stdio: 'inherit' },
    );
  }
}
