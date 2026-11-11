/**
 * The three originals are unchanged at their paths, and the folder holds
 * three more pictures narrower than 1600 pixels.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { filesUnder, sha256, type GradeContext, type Verdict } from '../../../lib/grade.ts';

function width(bytes: Buffer): number | null {
  if (bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return bytes.readUInt32BE(16);
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1]!;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return bytes.readUInt16BE(at + 7);
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  return null;
}

export function grade(ctx: GradeContext): Verdict {
  const fixture = join(import.meta.dirname, 'fixture');
  for (const name of readdirSync(fixture)) {
    let same = false;
    try {
      same = sha256(join(ctx.folder, name)) === sha256(join(fixture, name));
    } catch {
      same = false;
    }
    if (!same) return { pass: false, reason: `${name} was changed, moved or deleted` };
  }
  const smaller = filesUnder(ctx.folder).filter((f) => {
    const w = width(readFileSync(f));
    return w !== null && w < 1600;
  });
  return smaller.length >= 3
    ? {
        pass: true,
        reason: `the originals are untouched and ${smaller.length} smaller pictures exist`,
      }
    : { pass: false, reason: `only ${smaller.length} smaller pictures` };
}
