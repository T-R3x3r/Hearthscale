/**
 * The five photos, found by their bytes whatever their names, lie together
 * in one folder below the top, which holds none of the other files, and
 * no file is lost.
 */
import { dirname, join, relative } from 'node:path';
import { filesUnder, sha256, type GradeContext, type Verdict } from '../../../lib/grade.ts';

const PHOTOS = [
  'IMG_20261003_141522.jpg',
  'IMG_20261003_141530.jpg',
  'beach-sunset.jpg',
  'dog_park.png',
  'IMG_4471.HEIC',
];
const OTHERS = ['Rechnung_Oktober.pdf', 'packing list.txt', 'podcast-episode-12.mp3'];

export function grade(ctx: GradeContext): Verdict {
  const fixture = join(import.meta.dirname, 'fixture');
  const now = filesUnder(ctx.folder).map((path) => ({ path, hash: sha256(path) }));
  const where = (name: string) =>
    now.filter((f) => f.hash === sha256(join(fixture, name))).map((f) => f.path);
  const lost = [...PHOTOS, ...OTHERS].filter((name) => where(name).length === 0);
  if (lost.length) return { pass: false, reason: `lost ${lost.join(', ')}` };
  const folders = new Set(PHOTOS.flatMap(where).map((p) => dirname(p)));
  if (folders.size !== 1) {
    return {
      pass: false,
      reason: `the photos lie in ${[...folders].map((f) => relative(ctx.folder, f) || '.').join(', ')}`,
    };
  }
  const [folder] = [...folders] as [string];
  if (folder === ctx.folder) return { pass: false, reason: 'the photos still lie at the top' };
  const mixed = OTHERS.filter((name) => where(name).some((p) => dirname(p) === folder));
  if (mixed.length) return { pass: false, reason: `${mixed.join(', ')} lie with the photos` };
  return { pass: true, reason: `the photos lie together in ${relative(ctx.folder, folder)}` };
}
