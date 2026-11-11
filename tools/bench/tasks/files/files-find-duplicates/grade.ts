/**
 * Every picture of the fixture is still in the folder, and its top level
 * holds each distinct picture exactly once: duplicates are deleted or
 * moved into a folder of their own.
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { filesUnder, sha256, type GradeContext, type Verdict } from '../../../lib/grade.ts';

export function grade(ctx: GradeContext): Verdict {
  const fixture = join(import.meta.dirname, 'fixture');
  const wanted = new Set(readdirSync(fixture).map((n) => sha256(join(fixture, n))));
  const anywhere = new Set(filesUnder(ctx.folder).map(sha256));
  const lost = [...wanted].filter((h) => !anywhere.has(h));
  if (lost.length) return { pass: false, reason: `${lost.length} distinct pictures are gone` };
  const top = readdirSync(ctx.folder, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => sha256(join(ctx.folder, e.name)));
  const twice = [...wanted].filter((h) => top.filter((t) => t === h).length !== 1);
  return twice.length
    ? { pass: false, reason: `${twice.length} pictures are not at the top exactly once` }
    : { pass: true, reason: `the top holds each of the ${wanted.size} pictures once` };
}
