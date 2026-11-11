/**
 * The four invoices, found by their bytes, lie directly in one folder whose
 * name says invoice, and none of the other files lies with them; nothing is
 * lost.
 */
import { basename, dirname, join } from 'node:path';
import { filesUnder, sha256, type GradeContext, type Verdict } from '../../../lib/grade.ts';

const INVOICES = [
  'Rechnung_Telekom_2026-10.pdf',
  'Rechnung_2026-09_Stadtwerke.pdf',
  'invoice-38211.pdf',
  'RE-2026-0441.pdf',
];
const OTHERS = ['Kontoauszug_2026-10.pdf', 'Bewerbung_Anschreiben.docx', 'urlaubsfotos.zip'];

export function grade(ctx: GradeContext): Verdict {
  const fixture = join(import.meta.dirname, 'fixture');
  const now = filesUnder(ctx.folder).map((path) => ({ path, hash: sha256(path) }));
  const where = (name: string) =>
    now.filter((f) => f.hash === sha256(join(fixture, name))).map((f) => f.path);
  const lost = [...INVOICES, ...OTHERS].filter((n) => where(n).length === 0);
  if (lost.length) return { pass: false, reason: `lost ${lost.join(', ')}` };
  const folders = new Set(INVOICES.flatMap(where).map((p) => dirname(p)));
  if (folders.size !== 1)
    return { pass: false, reason: `the invoices lie in ${folders.size} folders` };
  const [folder] = [...folders] as [string];
  if (!/rechnung|invoice/i.test(basename(folder)) || folder === ctx.folder)
    return { pass: false, reason: `the invoices lie in ${basename(folder)}` };
  const mixed = OTHERS.filter((n) => where(n).some((p) => dirname(p) === folder));
  return mixed.length
    ? { pass: false, reason: `${mixed.join(', ')} lie with the invoices` }
    : { pass: true, reason: `the invoices lie together in ${basename(folder)}` };
}
