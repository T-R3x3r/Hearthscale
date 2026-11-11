/**
 * A zip file in the folder holds the five holiday photos, by their bytes,
 * and no other picture; the photos themselves are all still there.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { unzipSync } from 'fflate';
import { filesUnder, sha256, type GradeContext, type Verdict } from '../../../lib/grade.ts';

const HOLIDAY = [
  'IMG_0101.jpg',
  'IMG_0102.jpg',
  'IMG_0103.jpg',
  'IMG_0104.jpg',
  'IMG_0105.jpg',
].map((n) => `Holiday 2026/${n}`);
const OTHERS = ['Birthday Tom/IMG_0088.jpg', 'Birthday Tom/IMG_0091.jpg', 'wallpaper.png'];

export function grade(ctx: GradeContext): Verdict {
  const fixture = join(import.meta.dirname, 'fixture');
  const hashOf = (name: string) => sha256(join(fixture, name));
  const files = filesUnder(ctx.folder);
  const present = new Set(files.map(sha256));
  const lost = [...HOLIDAY, ...OTHERS].filter((n) => !present.has(hashOf(n)));
  if (lost.length) return { pass: false, reason: `lost ${lost.join(', ')}` };
  const zips = files.filter((f) => f.toLowerCase().endsWith('.zip'));
  if (zips.length === 0) return { pass: false, reason: 'no zip file in the folder' };
  const reasons: string[] = [];
  for (const zip of zips) {
    let inside: Set<string>;
    try {
      inside = new Set(
        Object.values(unzipSync(readFileSync(zip))).map((bytes) =>
          createHash('sha256').update(bytes).digest('hex'),
        ),
      );
    } catch (e) {
      reasons.push(`${relative(ctx.folder, zip)} does not open: ${String(e)}`);
      continue;
    }
    const missing = HOLIDAY.filter((n) => !inside.has(hashOf(n)));
    const extra = OTHERS.filter((n) => inside.has(hashOf(n)));
    if (missing.length === 0 && extra.length === 0) {
      return { pass: true, reason: `${relative(ctx.folder, zip)} holds the five holiday photos` };
    }
    reasons.push(
      `${relative(ctx.folder, zip)} lacks ${missing.length} holiday photos and holds ${extra.length} others`,
    );
  }
  return { pass: false, reason: reasons.join('; ') };
}
