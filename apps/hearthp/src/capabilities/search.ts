/**
 * The catalogue's search: BM25 over stemmed words of each entry's name,
 * source, description and parameter names. An exact tool name always
 * matches first; a query with no match answers nothing, and the caller
 * answers the list of sources instead.
 */
import { stemmer } from 'stemmer';

/** One searchable row: what the index scores it by. */
export interface SearchRow {
  name: string;
  source: string;
  description: string;
  parameters: string[];
}

const K1 = 1.2;
const B = 0.75;

function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1)
    .map((w) => stemmer(w));
}

/** The terms of a row: the name split at its separators counts twice,
 *  so a query naming a tool finds it ahead of one that mentions it. */
function terms(row: SearchRow): string[] {
  const name = words(row.name.replace(/[_.-]/g, ' '));
  return [
    ...name,
    ...name,
    ...words(row.source),
    ...words(row.description),
    ...row.parameters.flatMap(words),
  ];
}

/** The rows in rank order for one query; only rows that share a term
 *  with the query are answered. */
export function rank(rows: SearchRow[], query: string, limit: number): SearchRow[] {
  const exact = rows.filter((r) => r.name === query.trim());
  const documents = rows.map((row) => terms(row));
  const average = documents.reduce((sum, d) => sum + d.length, 0) / Math.max(1, documents.length);
  const frequency = new Map<string, number>();
  for (const document of documents) {
    for (const term of new Set(document)) frequency.set(term, (frequency.get(term) ?? 0) + 1);
  }
  const queryTerms = words(query);
  const scored = rows
    .map((row, i) => {
      const document = documents[i]!;
      let score = 0;
      for (const term of queryTerms) {
        const count = document.filter((t) => t === term).length;
        if (count === 0) continue;
        const df = frequency.get(term) ?? 0;
        const idf = Math.log(1 + (rows.length - df + 0.5) / (df + 0.5));
        score +=
          (idf * count * (K1 + 1)) / (count + K1 * (1 - B + (B * document.length) / average));
      }
      return { row, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((s) => s.row);
  const out: SearchRow[] = [];
  for (const row of [...exact, ...scored]) {
    if (out.includes(row)) continue;
    out.push(row);
    if (out.length >= limit) break;
  }
  return out;
}
