/**
 * A PowerPoint file in the folder has at least three slides and carries
 * the notes' ticket count, the CSAT score and the Android crash.
 */
import { relative } from 'node:path';
import { filesUnder, type GradeContext, type Verdict } from '../../../lib/grade.ts';
import { pptxSlides } from '../../../lib/office.ts';

export function grade(ctx: GradeContext): Verdict {
  const reasons: string[] = [];
  for (const file of filesUnder(ctx.folder).filter((f) => /\.pptx$/i.test(f))) {
    let slides: string[];
    try {
      slides = pptxSlides(file);
    } catch (e) {
      reasons.push(`${relative(ctx.folder, file)} does not open: ${String(e)}`);
      continue;
    }
    const all = slides.join('\n');
    const lacks = [/4[.,\s]?812/, /csat/i, /android/i].filter((p) => !p.test(all));
    if (slides.length >= 3 && lacks.length === 0)
      return { pass: true, reason: `${relative(ctx.folder, file)} has ${slides.length} slides` };
    reasons.push(
      `${relative(ctx.folder, file)}: ${slides.length} slides, ${lacks.length} facts missing`,
    );
  }
  return { pass: false, reason: reasons.join('; ') || 'no PowerPoint file' };
}
