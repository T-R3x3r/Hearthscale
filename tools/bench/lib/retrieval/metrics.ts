/**
 * The scores of one ranked answer against a question's gold, and their
 * means. The unit of relevance is a page of a file, or a whole file for a
 * question that asks which file or needs the whole document. The ranks are
 * the passages' ranks, as the agent sees them; a passage on a unit an
 * earlier passage already found adds nothing.
 */
import type { Question } from './sets.ts';

export interface Hit {
  source: string;
  page?: number;
  /** The passage's first line on its page; absent for a hit of the
   *  file's name alone. */
  start?: number;
  score: number;
}

export interface Scores {
  recall5: number;
  recall10: number;
  /** The share of the gold among every passage the search answered. */
  recall50: number;
  mrr10: number;
  ndcg10: number;
}

export const SCORE_NAMES: (keyof Scores)[] = ['recall5', 'recall10', 'recall50', 'mrr10', 'ndcg10'];

/** A hit's file, or its page of the file: a passage of a file without
 *  pages lies on page 1, and a hit of the file's name alone on none. */
export function unitOf(hit: Hit, unit: Question['unit']): string {
  if (unit === 'file') return hit.source;
  return `${hit.source}#${hit.page ?? (hit.start === undefined ? 'name' : 1)}`;
}

/** The gold units of an answerable question. */
export function goldOf(question: Question): Set<string> {
  return new Set(
    question.gold.flatMap((g) =>
      question.unit === 'file' ? [g.file] : g.pages.map((p) => `${g.file}#${p}`),
    ),
  );
}

export function score(question: Question, hits: Hit[]): Scores {
  const gold = goldOf(question);
  const seen = new Set<string>();
  const found: number[] = [];
  for (const [rank, hit] of hits.entries()) {
    const unit = unitOf(hit, question.unit);
    if (gold.has(unit) && !seen.has(unit)) found.push(rank);
    seen.add(unit);
  }
  const recall = (k: number) => found.filter((r) => r < k).length / Math.min(k, gold.size);
  const first = found[0];
  const ideal = Array.from({ length: Math.min(10, gold.size) }, (_, i) => 1 / Math.log2(i + 2));
  const dcg = found.filter((r) => r < 10).reduce((sum, r) => sum + 1 / Math.log2(r + 2), 0);
  return {
    recall5: recall(5),
    recall10: recall(10),
    recall50: found.length / gold.size,
    mrr10: first !== undefined && first < 10 ? 1 / (first + 1) : 0,
    ndcg10: dcg / ideal.reduce((a, b) => a + b, 0),
  };
}

export function mean(all: Scores[]): Scores {
  const out = Object.fromEntries(SCORE_NAMES.map((n) => [n, 0])) as unknown as Scores;
  if (all.length === 0) return out;
  for (const s of all) for (const n of SCORE_NAMES) out[n] += s[n] / all.length;
  return out;
}

/** The value at a share of the sorted values, such as 0.5 for the median. */
export function quantile(values: number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] ?? 0;
}
