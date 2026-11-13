/**
 * Measures the shared index on labelled retrieval sets: each set's files
 * are indexed through a scratch daemon that reaches the person's Server,
 * and each question is searched on every leg the index answers apart
 * (words alone, vectors alone, fused, reranked). Writes `run.json` and
 * `summary.md` into one folder.
 */
import { existsSync, statSync } from 'node:fs';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { cpus, release, tmpdir, totalmem, type } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { startDaemon } from './lib/daemon.ts';
import { changesOf, commitOf, platformProgram, removeTree, repo } from './lib/repo.ts';
import {
  LEGS,
  load,
  search,
  usesMeanings,
  type LoadFacts,
  type Leg,
} from './lib/retrieval/index-api.ts';
import {
  SCORE_NAMES,
  mean,
  quantile,
  score,
  unitOf,
  type Scores,
} from './lib/retrieval/metrics.ts';
import { SET_NAMES, expandSets, loadSet, type RetrievalSet } from './lib/retrieval/sets.ts';
import { serverHost } from './lib/server.ts';

const { values } = parseArgs({
  options: {
    set: { type: 'string', multiple: true },
    legs: { type: 'string' },
    embedding: { type: 'string' },
    rerank: { type: 'string' },
    queries: { type: 'string' },
    out: { type: 'string' },
    scratch: { type: 'string' },
    cache: { type: 'string' },
    label: { type: 'string' },
  },
});
const usage = `usage: retrieval.ts [--set ${SET_NAMES.join('|')}]... [--legs words,vectors,fused,reranked] [--embedding <card id>] [--rerank <card id>] [--queries N] [--out <folder>] [--scratch <folder>] [--cache <folder>] [--label <text>]`;
const sets = expandSets(values.set ?? ['ours']);
for (const s of sets) if (!SET_NAMES.includes(s)) throw new Error(`no set "${s}"\n${usage}`);
const asked = (values.legs?.split(',') ?? LEGS) as Leg[];
for (const leg of asked) if (!LEGS.includes(leg)) throw new Error(`no leg "${leg}"\n${usage}`);
const most = values.queries === undefined ? Infinity : Number(values.queries);
if (!(most >= 1)) throw new Error(`--queries ${values.queries} is not a number from 1\n${usage}`);

/** The passages each search asks for: enough for recall@50. */
const LIMIT = 50;

const out = values.out ? resolve(values.out) : await mkdtemp(join(tmpdir(), 'hs-retrieval-run-'));
const scratch = values.scratch ? resolve(values.scratch) : tmpdir();
const cache = values.cache ? resolve(values.cache) : join(tmpdir(), 'hs-retrieval-sets');
await mkdir(out, { recursive: true });
await mkdir(scratch, { recursive: true });
if (existsSync(join(out, 'run.json'))) throw new Error(`${out} holds a run already`);
console.log(`run folder: ${out}`);

const host = await serverHost();
const header = {
  label: values.label,
  date: new Date().toISOString(),
  platformCommit: commitOf(repo),
  platformChanges: changesOf(repo),
  platformBuilt: statSync(platformProgram()).mtime.toISOString(),
  server: host.version,
  machine: {
    os: `${type()} ${release()}`,
    cpu: cpus()[0]?.model ?? 'unknown',
    gpus: host.devices.map((d) => `${d.name} (${d.totalMib} MiB)`),
    ramMib: Math.round(totalmem() / 2 ** 20),
  },
  sets,
  embedding: values.embedding,
  rerank: values.rerank,
};

interface QuestionResult {
  id: string;
  /** Each leg's scores, absent for a question nothing answers. */
  scores: Partial<Record<Leg, Scores>>;
  /** Each leg's first ten passages, as `file#page`, with the best score. */
  top: Partial<Record<Leg, { units: string[]; best: number | null }>>;
}

interface SetResult {
  name: string;
  questions: number;
  answerable: number;
  load: LoadFacts;
  /** The rerank card the device's role runs on. */
  rerank: string | null;
  legs: Leg[];
  /** The legs asked for that the index could not run, and why. */
  notRun: { leg: Leg; reason: string }[];
  means: Partial<Record<Leg, Scores>>;
  latencyMs: Partial<Record<Leg, { p50: number; p95: number }>>;
  results: QuestionResult[];
}

async function measure(set: RetrievalSet): Promise<SetResult> {
  const base = await mkdtemp(join(scratch, 'hs-retrieval-'));
  const daemon = await startDaemon(base, false);
  try {
    if (values.embedding) await daemon.client.models.setRole('embedding', values.embedding);
    if (values.rerank) await daemon.client.models.setRole('rerank', values.rerank);
    const effective = (await daemon.client.models.list()).effective.rerank;
    console.log(`${set.name}: indexing ${set.folder}`);
    const loaded = await load(daemon, set, asked.some(usesMeanings));
    console.log(
      `${set.name}: ${loaded.read} of ${loaded.files} files read, ${loaded.blank} pages without text, ${loaded.passages} passages; words after ${(loaded.wordsMs / 1000).toFixed(1)} s, pages without text settled after ${(loaded.pagesMs / 1000).toFixed(1)} s${loaded.meaningsMs === null ? '' : `, meanings after ${(loaded.meaningsMs / 1000).toFixed(1)} s`}`,
    );
    const questions = set.questions.slice(0, most);
    const results: QuestionResult[] = questions.map((q) => ({ id: q.id, scores: {}, top: {} }));
    const latencyMs: SetResult['latencyMs'] = {};
    const means: SetResult['means'] = {};
    const legs: Leg[] = [];
    const notRun: SetResult['notRun'] = [];
    for (const leg of asked) {
      const probe = await search(daemon, set, questions[0]!.text, leg, LIMIT);
      if (probe.unavailable.length > 0) {
        notRun.push({ leg, reason: probe.unavailable.join('; ') });
        continue;
      }
      legs.push(leg);
      const times: number[] = [];
      for (const [i, q] of questions.entries()) {
        const { hits, ms, unavailable } = await search(daemon, set, q.text, leg, LIMIT);
        if (unavailable.length > 0)
          throw new Error(`${set.name}, ${q.id}, ${leg}: ${unavailable.join('; ')}`);
        times.push(ms);
        results[i]!.top[leg] = {
          units: hits.slice(0, 10).map((h) => unitOf(h, q.unit)),
          best: hits[0]?.score ?? null,
        };
        if (q.gold.length > 0) results[i]!.scores[leg] = score(q, hits);
      }
      means[leg] = mean(results.flatMap((r) => r.scores[leg] ?? []));
      latencyMs[leg] = { p50: quantile(times, 0.5), p95: quantile(times, 0.95) };
    }
    return {
      name: set.name,
      questions: questions.length,
      answerable: questions.filter((q) => q.gold.length > 0).length,
      load: loaded,
      rerank: effective?.card ?? null,
      legs,
      notRun,
      means,
      latencyMs,
      results,
    };
  } finally {
    await writeFile(join(out, `daemon-${set.name.replace('/', '-')}.log`), daemon.output.join(''));
    await daemon.stop();
    await removeTree(base);
  }
}

const pct = (x: number) => (100 * x).toFixed(1);

/** The summary of a set: each leg's means, and for a set whose questions
 *  name several kinds or languages, recall@10 and MRR@10 by each. */
function summarise(r: SetResult, set: RetrievalSet): string {
  const lines = [
    `## ${r.name}`,
    '',
    `${r.questions} questions, ${r.answerable} answerable. ${r.load.read} of ${r.load.files} files read, ${r.load.blank} pages without text, ${r.load.passages} passages, ${r.load.meanings} with meanings. Words searchable after ${(r.load.wordsMs / 1000).toFixed(1)} s${r.load.meaningsMs === null ? '' : `, meanings after ${(r.load.meaningsMs / 1000).toFixed(1)} s`}, pages without text settled after ${(r.load.pagesMs / 1000).toFixed(1)} s. Embedding model: ${r.load.model ?? 'none'}. Rerank card: ${r.rerank ?? 'none'}.`,
  ];
  for (const n of r.notRun) lines.push('', `Not run: ${n.leg}, since ${n.reason}`);
  if (r.load.unread.length > 0)
    lines.push('', `Not read: ${r.load.unread.map((u) => `${u.path} (${u.reason})`).join('; ')}.`);
  lines.push(
    '',
    `| leg | ${SCORE_NAMES.join(' | ')} | p50 ms | p95 ms |`,
    `|---|${SCORE_NAMES.map(() => '---:').join('|')}|---:|---:|`,
    ...r.legs.map(
      (leg) =>
        `| ${leg} | ${SCORE_NAMES.map((n) => pct(r.means[leg]![n])).join(' | ')} | ${r.latencyMs[leg]!.p50} | ${r.latencyMs[leg]!.p95} |`,
    ),
  );
  const asked = set.questions.slice(0, r.questions);
  const groups = new Map<string, number[]>();
  for (const [i, q] of asked.entries()) {
    if (q.gold.length === 0) continue;
    for (const g of [...q.kinds, `lang:${q.lang}`]) groups.set(g, [...(groups.get(g) ?? []), i]);
  }
  if (groups.size > 2 && r.legs.length > 0) {
    lines.push(
      '',
      'recall@10 / MRR@10 by kind and language:',
      '',
      `| group | n | ${r.legs.join(' | ')} |`,
      `|---|---:|${r.legs.map(() => '---:').join('|')}|`,
    );
    for (const [g, at] of [...groups].sort()) {
      const cell = (leg: Leg) => {
        const m = mean(at.map((i) => r.results[i]!.scores[leg]!));
        return `${pct(m.recall10)} / ${pct(m.mrr10)}`;
      };
      lines.push(`| ${g} | ${at.length} | ${r.legs.map(cell).join(' | ')} |`);
    }
  }
  const unanswerable = asked.flatMap((q, i) => (q.gold.length === 0 ? [i] : []));
  if (unanswerable.length > 0 && r.legs.length > 0) {
    lines.push('', 'Median best score, answerable against unanswerable questions:', '');
    for (const leg of r.legs) {
      const best = (ids: number[]) =>
        quantile(
          ids.map((i) => r.results[i]!.top[leg]!.best ?? 0),
          0.5,
        ).toPrecision(3);
      const answerable = asked.flatMap((q, i) => (q.gold.length > 0 ? [i] : []));
      lines.push(`- ${leg}: ${best(answerable)} against ${best(unanswerable)}`);
    }
  }
  return lines.join('\n');
}

const done: SetResult[] = [];
const summaries: string[] = [];
for (const name of sets) {
  const set = await loadSet(name, cache);
  const result = await measure(set);
  done.push(result);
  summaries.push(summarise(result, set));
  console.log(`\n${summaries.at(-1)}\n`);
  await writeFile(join(out, 'run.json'), JSON.stringify({ header, sets: done }, null, 1));
}
const title = `# Retrieval run${values.label ? `: ${values.label}` : ''}\n\n${header.date}, platform ${header.platformCommit.slice(0, 9)}${header.platformChanges.length > 0 ? ' with uncommitted changes' : ''}, Server ${header.server}, ${header.machine.gpus.join(', ') || 'no graphics card'}.`;
await writeFile(join(out, 'summary.md'), [title, ...summaries].join('\n\n') + '\n');
console.log(`wrote ${join(out, 'summary.md')}`);
