/**
 * The index under test, reached as an app reaches it: the bench's scratch
 * app (`retrieval/app`) runs `ctx.index` in its backend, and the bench
 * calls the app's tools. `puts` is the index whose app reads each file
 * and puts its pages; its search runs one pipeline, so it answers one leg:
 * words alone while no embedding card serves the app, else fused, else
 * reranked where a rerank card serves it too.
 */
import { spawn } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';
import type { Daemon } from '../daemon.ts';
import { platformProgram } from '../repo.ts';
import type { Hit } from './metrics.ts';
import type { RetrievalSet } from './sets.ts';

export type Leg = 'words' | 'vectors' | 'fused' | 'reranked';
export const LEGS: Leg[] = ['words', 'vectors', 'fused', 'reranked'];

export const APP = 'retrieval';

export interface LoadFacts {
  files: number;
  pages: number;
  /** Pages that hold no text, such as a scan's. */
  emptyPages: number;
  passages: number;
  notRead: { file: string; why: string }[];
  ms: number;
}

export interface IndexApi {
  /** Makes the set's files searchable. */
  load(daemon: Daemon, set: RetrievalSet): Promise<LoadFacts>;
  /** The legs the index answers apart on the daemon's cards now. */
  legs(daemon: Daemon): Promise<Leg[]>;
  search(
    daemon: Daemon,
    query: string,
    leg: Leg,
    limit: number,
  ): Promise<{ hits: Hit[]; ms: number }>;
}

async function call<T>(daemon: Daemon, tool: string, input: Record<string, unknown>): Promise<T> {
  const answer = await daemon.client.capabilities.call(APP, `${APP}_${tool}`, input);
  return answer.structured as T;
}

/** Every file under a folder, as paths relative to it with `/`. */
async function filesUnder(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  return entries
    .filter((e) => e.isFile())
    .map((e) => relative(folder, join(e.parentPath, e.name)).split(sep).join('/'))
    .sort();
}

const OFFICE: Record<string, string> = {
  '.pdf': 'pdf',
  '.docx': 'docx',
  '.pptx': 'pptx',
  '.xlsx': 'xlsx',
  '.ods': 'ods',
};
const TEXT = new Set(['.txt', '.md', '.csv']);

/** A file's pages through the platform's reader, `hearthp extract-pages`. */
function extract(format: string, bytes: Buffer): Promise<{ number: number; text: string }[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(platformProgram(), ['extract-pages', format], { windowsHide: true });
    const out: Buffer[] = [];
    child.stdout.on('data', (b: Buffer) => out.push(b));
    child.on('error', reject);
    child.on('close', () => {
      const answer = JSON.parse(Buffer.concat(out).toString('utf8')) as
        { Ok: { number: number; text: string }[] } | { Err: unknown };
      if ('Ok' in answer) resolve(answer.Ok);
      else reject(new Error(JSON.stringify(answer.Err)));
    });
    child.stdin.end(bytes);
  });
}

interface Document {
  source: string;
  title: string;
  pages: { text: string; page?: number }[];
}

/** The most text one call of the app's `put` carries. */
const BATCH_CHARS = 1 << 20;

export const puts: IndexApi = {
  async load(daemon, set) {
    const start = Date.now();
    const facts: LoadFacts = { files: 0, pages: 0, emptyPages: 0, passages: 0, notRead: [], ms: 0 };
    let batch: Document[] = [];
    let size = 0;
    const flush = async () => {
      if (batch.length === 0) return;
      facts.passages += (
        await call<{ passages: number }>(daemon, 'put', { documents: batch })
      ).passages;
      batch = [];
      size = 0;
    };
    for (const file of await filesUnder(set.folder)) {
      const extension = extname(file).toLowerCase();
      const bytes = await readFile(join(set.folder, file));
      let pages: { text: string; page?: number }[];
      if (TEXT.has(extension)) {
        pages = [{ text: bytes.toString('utf8') }];
      } else if (OFFICE[extension]) {
        try {
          pages = (await extract(OFFICE[extension], bytes)).map((p) => ({
            text: p.text,
            page: p.number,
          }));
        } catch (e) {
          facts.notRead.push({ file, why: e instanceof Error ? e.message : String(e) });
          continue;
        }
      } else {
        facts.notRead.push({ file, why: `the bench reads no ${extension} file` });
        continue;
      }
      facts.files++;
      facts.pages += pages.length;
      facts.emptyPages += pages.filter((p) => !p.text.trim()).length;
      batch.push({ source: file, title: file.split('/').pop()!, pages });
      size += pages.reduce((n, p) => n + p.text.length, 0);
      if (size >= BATCH_CHARS) await flush();
    }
    await flush();
    facts.ms = Date.now() - start;
    return facts;
  },

  async legs(daemon) {
    const card = async (kind: string) =>
      (await daemon.client.models.cards({ app: APP, kind })).chosen[kind]?.card;
    if (!(await card('embedding'))) return ['words'];
    return [(await card('rerank')) ? 'reranked' : 'fused'];
  },

  async search(daemon, query, _leg, limit) {
    return call<{ hits: Hit[]; ms: number }>(daemon, 'search', { query, limit });
  },
};
