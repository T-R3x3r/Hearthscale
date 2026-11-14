/**
 * Runs a set of tasks through the real platform with an app's agent on a
 * model of the person's Server, one trial at a time, and writes the run's
 * JSONL, logs, transcripts and report into one folder.
 */
import { existsSync } from 'node:fs';
import { appendFile, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, parse, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Reasoning } from '../../packages/contract/src/index.ts';
import { REASONING_LABELS } from '../../packages/contract/src/session.ts';
import { inside } from './lib/grade.ts';
import { readHeader } from './lib/header.ts';
import { removeTree } from './lib/repo.ts';
import { writeReport } from './lib/report.ts';
import { startServer } from './lib/serve.ts';
import { startSite } from './lib/site.ts';
import { selectTasks } from './lib/tasks.ts';
import { appIdOf, runTrial, type TrialRecord } from './lib/trial.ts';

const { values } = parseArgs({
  options: {
    app: { type: 'string' },
    model: { type: 'string' },
    with: { type: 'string', multiple: true },
    set: { type: 'string' },
    tasks: { type: 'string' },
    trials: { type: 'string' },
    variants: { type: 'boolean' },
    out: { type: 'string' },
    scratch: { type: 'string' },
    baseline: { type: 'string' },
    label: { type: 'string' },
    reasoning: { type: 'string' },
    server: { type: 'string' },
    'server-models': { type: 'string' },
  },
});
if (!values.app || !values.model) {
  throw new Error(
    'usage: run.ts --app <app folder> --model <card id> [--with <app folder>]... [--set pilot|smoke|full] [--tasks <glob>[,<glob>]...] [--trials N] [--variants] [--out <folder>] [--scratch <folder>] [--baseline <run.jsonl>] [--label <text>] [--reasoning none|low|medium|high|max] [--server <folder of a hearthd build>] [--server-models <a Server data root>]',
  );
}
const apps = [values.app, ...(values.with ?? [])].map((a) => resolve(a));
for (const a of apps)
  if (!existsSync(join(a, 'app.json'))) throw new Error(`${a} holds no app.json`);
const set = values.set ?? 'full';
const trials = Number(values.trials ?? '1');
if (!Number.isInteger(trials) || trials < 1)
  throw new Error(`--trials ${values.trials} is not a whole number from 1`);
const levels = Object.keys(REASONING_LABELS);
if (values.reasoning !== undefined && !levels.includes(values.reasoning))
  throw new Error(`--reasoning ${values.reasoning} is not one of ${levels.join(', ')}`);
const reasoning = values.reasoning as Reasoning | undefined;
const tasks = selectTasks(set, values.tasks);
const present = new Set(await Promise.all(apps.map(appIdOf)));

const out = values.out ? resolve(values.out) : await mkdtemp(join(tmpdir(), 'hs-bench-run-'));
// A command at Full access reaches whatever lies around a trial's home, so
// the trials lie outside the person's home.
const scratch = values.scratch
  ? resolve(values.scratch)
  : inside(tmpdir(), homedir())
    ? join(parse(homedir()).root, 'hs-bench')
    : tmpdir();
await mkdir(scratch, { recursive: true });
await mkdir(out, { recursive: true });
const jsonl = join(out, 'run.jsonl');
if (existsSync(jsonl)) throw new Error(`${jsonl} exists already; name another --out`);
console.log(`run folder: ${out}`);

if (values['server-models'] && !values.server)
  throw new Error('--server-models names models for the build that --server runs');
const server = values.server
  ? await startServer(
      resolve(values.server),
      values['server-models'] && resolve(values['server-models']),
    )
  : undefined;
const header = await readHeader({
  apps,
  model: values.model,
  set,
  tasks: tasks.map((t) => t.id),
  trials,
  variants: values.variants === true,
  label: values.label,
  reasoning,
});
if (values.server) header.server.build = resolve(values.server);
if (reasoning && !header.model.reasoningLevels?.includes(reasoning)) {
  await server?.stop(out);
  throw new Error(
    `--reasoning ${reasoning} is not a level of ${header.model.card}, which ${header.model.reasoningLevels ? `lists ${header.model.reasoningLevels.join(', ')}` : 'lists no levels'}`,
  );
}
await writeFile(jsonl, `${JSON.stringify(header)}\n`);
console.log(
  `${header.app.id} ${header.app.version} on ${header.model.card}, Server ${header.server.version}`,
);

const plans = tasks.flatMap((task) => [
  ...Array.from({ length: trials }, (_, i) => ({ task, variant: null, trial: i + 1 })),
  ...(values.variants ? task.variants.map((_, i) => ({ task, variant: i + 1, trial: 1 })) : []),
]);
// The pages of the web tasks, and the client home whose cookies last from
// one trial of the run to the next.
const site = tasks.some((t) => t.site) ? await startSite() : undefined;
const clientHome = tasks.some((t) => t.client)
  ? await mkdtemp(join(scratch, 'hs-bench-client-'))
  : undefined;
const runStart = Date.now();
let index = 0;
for (const { task, variant, trial } of plans) {
  index++;
  const tag = `[${index}/${plans.length}] ${task.id} #${trial}${variant === null ? '' : ` v${variant}`}`;
  const missing = task.needs.filter((n) => !present.has(n));
  if (missing.length) {
    const record: TrialRecord = {
      kind: 'trial',
      task: task.id,
      category: task.category,
      language: task.language,
      variant,
      trial,
      attempt: 1,
      prompt: variant === null ? task.prompt : task.variants[variant - 1]!,
      pass: false,
      infra: false,
      notRun: `needs ${missing.join(', ')}`,
      graders: [],
    };
    await appendFile(jsonl, `${JSON.stringify(record)}\n`);
    console.log(`${tag}  not run: ${record.notRun}`);
    continue;
  }
  for (let attempt = 1; attempt <= 2; attempt++) {
    const record = await runTrial({
      task,
      variant,
      trial,
      attempt,
      apps,
      model: values.model,
      reasoning,
      out,
      scratch,
      site,
      clientHome,
    });
    await appendFile(jsonl, `${JSON.stringify(record)}\n`);
    const time = record.wallMs === undefined ? '' : `  ${(record.wallMs / 1000).toFixed(0)} s`;
    if (record.infra) {
      console.log(`${tag}  infra: ${record.error?.split('\n')[0]}`);
      continue;
    }
    const failed = record.graders.find((g) => !g.pass);
    console.log(
      `${tag}  ${record.pass ? 'pass' : `fail: ${failed ? `${failed.kind}: ${failed.reason}` : record.error?.split('\n')[0]}`}${time}`,
    );
    break;
  }
}

await site?.close();
if (clientHome) await removeTree(clientHome);
console.log(`${plans.length} trials in ${((Date.now() - runStart) / 60_000).toFixed(1)} min`);
await server?.stop(out);
console.log(`report: ${writeReport(jsonl, values.baseline && resolve(values.baseline))}`);
