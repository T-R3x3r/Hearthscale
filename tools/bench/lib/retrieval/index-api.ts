/**
 * The index under test, reached through the routes the desktop client
 * uses: a set's folder is added as a place, the run waits until the index
 * has read its words and the pages queue has settled, and the meanings
 * where a leg needs them, and each search names the legs it runs. A leg the index cannot run comes back
 * with its reason.
 */
import { relative, sep } from 'node:path';
import type {
  IndexLegs,
  IndexPlaceStatus,
  IndexUnread,
} from '../../../../packages/contract/src/index.ts';
import type { Daemon } from '../daemon.ts';
import type { Hit } from './metrics.ts';
import type { RetrievalSet } from './sets.ts';

export type Leg = 'words' | 'vectors' | 'fused' | 'reranked';
export const LEGS: Leg[] = ['words', 'vectors', 'fused', 'reranked'];

const PARTS: Record<Leg, IndexLegs> = {
  words: { words: true, vectors: false, rerank: false },
  vectors: { words: false, vectors: true, rerank: false },
  fused: { words: true, vectors: true, rerank: false },
  reranked: { words: true, vectors: true, rerank: true },
};

/** Whether a leg searches by meanings. */
export const usesMeanings = (leg: Leg) => PARTS[leg].vectors;

export interface LoadFacts {
  files: number;
  /** The files whose words are searchable. */
  read: number;
  /** The files the index could not read, or read in part, and why. */
  unread: IndexUnread[];
  /** Pages that hold no text once the pages queue settled, such as a
   *  scan's where no vision model reads it. */
  blank: number;
  passages: number;
  /** The passages whose meaning is searchable. */
  meanings: number;
  /** From the place's adding until its words were searchable. */
  wordsMs: number;
  /** Until the pages queue had read every page without text it could;
   *  their passages' meanings follow before the search starts. */
  pagesMs: number;
  /** Until every passage of the words had its meaning; null where no
   *  leg needed them. */
  meaningsMs: number | null;
  /** The embedding model the meanings come from. */
  model: string | null;
}

/** How long the meanings may stand still before the run gives up. */
const STALLED_MS = 15 * 60_000;
/** How long the pages without text must stay as they are, with no file
 *  being read, before the pages queue counts as settled. */
const SETTLED_MS = 60_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Adds a folder as a place and waits until its words are searchable
 *  and its pages without text are read where they can be; then with
 *  `meanings` true until every passage's meaning is, and with `'made'`
 *  the same while the index has an embedding model, which the status
 *  names once the index tried one. */
export async function load(
  daemon: Daemon,
  set: Pick<RetrievalSet, 'name' | 'folder'>,
  meanings: boolean | 'made',
): Promise<LoadFacts> {
  const start = Date.now();
  const place = await daemon.client.index.add({ kind: 'folder', path: set.folder });
  let wordsMs: number | null = null;
  let meaningsMs: number | null = null;
  let said = '';
  let moved = { meanings: -1, at: Date.now() };
  let pages = { blank: -1, at: Date.now() };
  for (;;) {
    const status = await daemon.client.index.status();
    const now: IndexPlaceStatus | undefined = status.places.find((p) => p.place.id === place.id);
    if (!now) throw new Error(`the index lists no place ${place.id} for ${set.folder}`);
    const wordsDone = !now.scanning && now.waiting === 0 && now.read + now.unread === now.files;
    if (wordsDone && wordsMs === null) wordsMs = Date.now() - start;
    if (now.blank !== pages.blank || status.reading) pages = { blank: now.blank, at: Date.now() };
    const pagesDone = wordsMs !== null && (now.blank === 0 || Date.now() - pages.at > SETTLED_MS);
    const meaningsDone = now.passages > 0 && now.meanings >= now.passages;
    const tried = Boolean(status.meanings.model ?? status.meanings.unavailable);
    const wanted = meanings === true || (meanings === 'made' && Boolean(status.meanings.model));
    if (wanted && wordsMs !== null && meaningsDone && meaningsMs === null)
      meaningsMs = Date.now() - start;
    const line = `${now.read}/${now.files} files read, ${now.blank} pages without text, ${now.meanings}/${now.passages} meanings${status.meanings.unavailable ? ` (${status.meanings.unavailable})` : ''}`;
    if (line !== said) console.log(`  ${set.name}: ${line}`);
    said = line;
    if (now.meanings !== moved.meanings) moved = { meanings: now.meanings, at: Date.now() };
    if (
      wordsMs !== null &&
      pagesDone &&
      (meanings !== 'made' || tried) &&
      (!wanted || meaningsDone)
    ) {
      return {
        files: now.files,
        read: now.read,
        unread: now.unread > 0 || now.blank > 0 ? await daemon.client.index.unread(place.id) : [],
        blank: now.blank,
        passages: now.passages,
        meanings: now.meanings,
        wordsMs,
        pagesMs: Math.max(wordsMs, pages.at - start),
        meaningsMs,
        model: status.meanings.model ?? null,
      };
    }
    if (meanings && !meaningsDone && wordsMs !== null && Date.now() - moved.at > STALLED_MS) {
      throw new Error(
        `the meanings of ${set.name} stood still for ${STALLED_MS / 60_000} minutes: ${line}`,
      );
    }
    await sleep(1000);
  }
}

/** A search on one leg, with each hit's source as its path in the set's
 *  folder, and the reasons of the legs the index could not run. */
export async function search(
  daemon: Daemon,
  set: RetrievalSet,
  query: string,
  leg: Leg,
  limit: number,
): Promise<{ hits: Hit[]; ms: number; unavailable: string[] }> {
  const start = Date.now();
  const answer = await daemon.client.index.search({ query, limit, legs: PARTS[leg] });
  const ms = Date.now() - start;
  return {
    ms,
    unavailable: answer.unavailable.map((u) => `${u.leg}: ${u.reason}`),
    hits: answer.hits.map((h) => ({
      source: relative(set.folder, h.source).split(sep).join('/'),
      page: h.page,
      start: h.start,
      score: h.score,
    })),
  };
}
