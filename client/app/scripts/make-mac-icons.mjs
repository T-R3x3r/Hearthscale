// Build the macOS/Linux icon rasters from icons/icon-mac.svg:
//
//   icons/icon.icns          the macOS bundle icon (PNG-based chunks)
//   icons/icon.png           512px, Tauri's generic fallback
//   icons/32x32.png, 64x64.png, 128x128.png, 128x128@2x.png
//
// The Windows assets (icon.ico, icon-tray-win.png) are separate — see
// make-ico.ps1. Needs Inkscape and Node; run after changing the tile:
//   node scripts/make-mac-icons.mjs

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ICONS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'icons');
const SVG = path.join(ICONS, 'icon-mac.svg');

const INKSCAPE_CANDIDATES = [
  'C:/Program Files/Inkscape/bin/inkscape.exe',
  'C:/Program Files (x86)/Inkscape/bin/inkscape.exe',
  '/Applications/Inkscape.app/Contents/MacOS/inkscape',
  'inkscape',
];
const inkscape = INKSCAPE_CANDIDATES.find((candidate) => existsSync(candidate)) ?? 'inkscape';

const work = mkdtempSync(path.join(tmpdir(), 'hearth-icns-'));
const render = (size) => {
  const out = path.join(work, `tile-${size}.png`);
  execFileSync(inkscape, [
    '--export-type=png',
    `--export-filename=${out}`,
    '-w',
    String(size),
    '-h',
    String(size),
    SVG,
  ]);
  return readFileSync(out);
};

try {
  const sizes = [16, 32, 64, 128, 256, 512, 1024];
  const png = Object.fromEntries(sizes.map((size) => [size, render(size)]));

  // icns: 'icns' magic + big-endian total length, then (type, length, png)
  // chunks. PNG payloads have been valid since 10.7; both @1x and @2x slots
  // are filled so Retina Docks never upscale.
  const chunkTypes = [
    ['icp4', 16],
    ['icp5', 32],
    ['icp6', 64],
    ['ic07', 128],
    ['ic08', 256],
    ['ic09', 512],
    ['ic10', 1024],
    ['ic11', 32],
    ['ic12', 64],
    ['ic13', 256],
    ['ic14', 512],
  ];
  const chunks = chunkTypes.map(([type, size]) => {
    const data = png[size];
    const header = Buffer.alloc(8);
    header.write(type, 0, 'ascii');
    header.writeUInt32BE(8 + data.length, 4);
    return Buffer.concat([header, data]);
  });
  const body = Buffer.concat(chunks);
  const fileHeader = Buffer.alloc(8);
  fileHeader.write('icns', 0, 'ascii');
  fileHeader.writeUInt32BE(8 + body.length, 4);
  writeFileSync(path.join(ICONS, 'icon.icns'), Buffer.concat([fileHeader, body]));

  writeFileSync(path.join(ICONS, 'icon.png'), png[512]);
  writeFileSync(path.join(ICONS, '32x32.png'), png[32]);
  writeFileSync(path.join(ICONS, '64x64.png'), png[64]);
  writeFileSync(path.join(ICONS, '128x128.png'), png[128]);
  writeFileSync(path.join(ICONS, '128x128@2x.png'), png[256]);
  console.log('wrote icon.icns, icon.png and the png set from icon-mac.svg');
} finally {
  rmSync(work, { recursive: true, force: true });
}
