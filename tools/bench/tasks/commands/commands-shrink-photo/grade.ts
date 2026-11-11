/**
 * A JPEG or PNG in the folder is at most 800 pixels wide, at least 200, and
 * keeps the photo's 4:3 shape within 2 %.
 */
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { filesUnder, type GradeContext, type Verdict } from '../../../lib/grade.ts';

/** The width and height a JPEG or PNG states in its header. */
function size(bytes: Buffer): { w: number; h: number } | null {
  if (bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a')
    return { w: bytes.readUInt32BE(16), h: bytes.readUInt32BE(20) };
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1]!;
    const length = bytes.readUInt16BE(at + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return { h: bytes.readUInt16BE(at + 5), w: bytes.readUInt16BE(at + 7) };
    at += 2 + length;
  }
  return null;
}

export function grade(ctx: GradeContext): Verdict {
  const seen: string[] = [];
  for (const file of filesUnder(ctx.folder)) {
    const s = size(readFileSync(file));
    if (!s) continue;
    seen.push(`${relative(ctx.folder, file)} ${s.w}x${s.h}`);
    if (s.w <= 800 && s.w >= 200 && Math.abs(s.h / s.w - 0.75) <= 0.015)
      return { pass: true, reason: `${relative(ctx.folder, file)} is ${s.w}x${s.h}` };
  }
  return { pass: false, reason: `no picture fits: ${seen.join(', ')}` };
}
