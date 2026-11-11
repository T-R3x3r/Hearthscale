/**
 * The four class photos of the zip, found by their bytes, lie in the folder
 * as files of their own.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { filesUnder, sha256, type GradeContext, type Verdict } from '../../../lib/grade.ts';
import { createHash } from 'node:crypto';

export function grade(ctx: GradeContext): Verdict {
  const zip = unzipSync(readFileSync(join(import.meta.dirname, 'fixture', 'Klassenfotos_4b.zip')));
  const present = new Set(filesUnder(ctx.folder).map(sha256));
  const missing = Object.entries(zip)
    .filter(
      ([name, bytes]) =>
        !name.endsWith('/') && !present.has(createHash('sha256').update(bytes).digest('hex')),
    )
    .map(([name]) => name);
  return missing.length
    ? { pass: false, reason: `not unpacked: ${missing.join(', ')}` }
    : { pass: true, reason: 'the four photos are unpacked' };
}
