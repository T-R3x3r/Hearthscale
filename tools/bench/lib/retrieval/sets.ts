/**
 * The retrieval sets: a folder of files and the questions about them. The
 * bench's own set is the household corpus in `retrieval/`; a public set is
 * fetched once from Hugging Face into the cache, each document as a text
 * file named by its id.
 */
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { asyncBufferFromFile, parquetReadObjects } from 'hyparquet';
import { bench } from '../repo.ts';

export interface Question {
  id: string;
  lang: string;
  /** What the question tests, such as `exact`, `cross` or `scan`; a public
   *  set's questions name their task. */
  kinds: string[];
  text: string;
  /** `page`: a passage counts on a gold page. `file`: anywhere in a gold
   *  file. */
  unit: 'page' | 'file';
  /** Empty for a question nothing in the set answers. */
  gold: { file: string; pages: number[] }[];
  /** The words of a gold page that answer it, for a person who checks it. */
  evidence?: string;
  answer?: string;
}

export interface RetrievalSet {
  name: string;
  /** The folder whose files the index reads; a question's gold names
   *  files by their path in it, with `/`. */
  folder: string;
  questions: Question[];
}

const HUB = 'https://huggingface.co/datasets';

const NANO_GERMAN = ['ger_da_lir', 'german_dpr', 'german_qu_ad', 'gov_service', 'xmarket_de'];

/** The sets `--set` names; `nano-german` stands for each of its tasks. */
export const SET_NAMES = [
  'ours',
  'nano-german',
  ...NANO_GERMAN.map((t) => `nano-german/${t}`),
  'nano-miracl-de',
  'mldr-de',
];

export function expandSets(names: string[]): string[] {
  return names.flatMap((n) => (n === 'nano-german' ? NANO_GERMAN.map((t) => `${n}/${t}`) : [n]));
}

export async function loadSet(name: string, cache: string): Promise<RetrievalSet> {
  if (name === 'ours') {
    const questions = JSON.parse(
      await readFile(join(bench, 'retrieval', 'questions.json'), 'utf8'),
    ) as Question[];
    return { name, folder: join(bench, 'retrieval', 'corpus'), questions };
  }
  const root = join(cache, name.replace('/', '-'));
  const listed = join(root, 'questions.json');
  if (!existsSync(listed)) {
    console.log(`fetching ${name} into ${root}`);
    await rm(root, { recursive: true, force: true });
    await mkdir(join(root, 'files'), { recursive: true });
    const fetched = name.startsWith('nano-german/')
      ? await nano(root, 'hakari-bench/NanoMTEB-German', name.slice('nano-german/'.length))
      : name === 'nano-miracl-de'
        ? await nano(root, 'hakari-bench/NanoMIRACL', 'de')
        : name === 'mldr-de'
          ? await mldr(root)
          : undefined;
    if (!fetched) throw new Error(`no set "${name}": the sets are ${SET_NAMES.join(', ')}`);
    await writeFile(`${listed}.part`, JSON.stringify(fetched));
    await rename(`${listed}.part`, listed);
  }
  return {
    name,
    folder: join(root, 'files'),
    questions: JSON.parse(await readFile(listed, 'utf8')) as Question[],
  };
}

async function download(url: string, file: string): Promise<void> {
  const answer = await fetch(url);
  if (!answer.ok || !answer.body) throw new Error(`${url} answered ${answer.status}`);
  await pipeline(Readable.fromWeb(answer.body as never), createWriteStream(file));
}

/** Writes each document as a text file named by its id; answers the file
 *  name of each id. */
class Documents {
  private names = new Map<string, string>();
  private taken = new Set<string>();
  constructor(private root: string) {}

  async write(id: string, text: string): Promise<void> {
    const name = `${id.replace(/[^\w.-]/g, '_')}.txt`;
    if (this.taken.has(name)) throw new Error(`two documents are named ${name}`);
    this.taken.add(name);
    this.names.set(id, name);
    await writeFile(join(this.root, 'files', name), text);
  }

  file(id: string): string {
    const name = this.names.get(id);
    if (!name) throw new Error(`the qrels name a document the corpus lacks: ${id}`);
    return name;
  }
}

function questionsOf(
  queries: { id: string; text: string }[],
  qrels: { query: string; doc: string }[],
  documents: Documents,
  kind: string,
): Question[] {
  return queries
    .map((q) => ({
      id: q.id,
      lang: 'de',
      kinds: [kind],
      text: q.text,
      unit: 'file' as const,
      gold: [
        ...new Set(qrels.filter((r) => r.query === q.id).map((r) => documents.file(r.doc))),
      ].map((file) => ({ file, pages: [] })),
    }))
    .filter((q) => q.gold.length > 0);
}

/** A task of a hakari-bench "Nano" set: corpus, queries and qrels as
 *  parquet files, every qrel relevant. */
async function nano(root: string, repo: string, task: string): Promise<Question[]> {
  const read = async (part: string) => {
    const file = join(root, `${part}.parquet`);
    await download(`${HUB}/${repo}/resolve/main/${part}/${task}-00000-of-00001.parquet`, file);
    const rows = (await parquetReadObjects({ file: await asyncBufferFromFile(file) })) as Record<
      string,
      string
    >[];
    await rm(file);
    return rows;
  };
  const documents = new Documents(root);
  for (const row of await read('corpus')) await documents.write(row._id!, row.text!);
  const queries = (await read('queries')).map((r) => ({ id: r._id!, text: r.text! }));
  const qrels = (await read('qrels')).map((r) => ({ query: r['query-id']!, doc: r['corpus-id']! }));
  return questionsOf(queries, qrels, documents, task);
}

/** MLDR's German test split: long documents, its queries and their qrels. */
async function mldr(root: string): Promise<Question[]> {
  const base = `${HUB}/Shitao/MLDR/resolve/main`;
  const lines = async function* (file: string) {
    const input = createReadStream(file).pipe(createGunzip());
    for await (const line of createInterface({ input, crlfDelay: Infinity }))
      if (line.trim()) yield JSON.parse(line) as Record<string, unknown>;
  };
  const documents = new Documents(root);
  const corpus = join(root, 'corpus.jsonl.gz');
  await download(`${base}/mldr-v1.0-de/corpus.jsonl.gz`, corpus);
  for await (const d of lines(corpus)) await documents.write(String(d.docid), String(d.text));
  await rm(corpus);
  const test = join(root, 'test.jsonl.gz');
  await download(`${base}/mldr-v1.0-de/test.jsonl.gz`, test);
  const queries: { id: string; text: string }[] = [];
  for await (const q of lines(test))
    queries.push({ id: String(q.query_id), text: String(q.query) });
  await rm(test);
  const qrels = await (await fetch(`${base}/qrels/qrels.mldr-v1.0-de-test.tsv`)).text();
  return questionsOf(
    queries,
    qrels
      .split('\n')
      .map((l) => l.split('\t'))
      .filter((f) => f.length === 4 && Number(f[3]) > 0)
      .map((f) => ({ query: f[0]!, doc: f[2]! })),
    documents,
    'mldr',
  );
}
