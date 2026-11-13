/**
 * One self-contained HTML page beside a run's JSONL: the header facts,
 * pass@1 with a bootstrap interval over tasks, pass^k, the format errors,
 * the questions asked with a card and in a reply, the cost, a task × trial
 * grid, the worst tasks with their transcripts, and the paired differences
 * against a baseline run.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Header } from './header.ts';
import { FORMAT_KINDS, median } from './metrics.ts';
import type { TrialRecord } from './trial.ts';

interface Run {
  header: Header;
  /** Each trial's last attempt. */
  trials: TrialRecord[];
  /** Every attempt that failed for the infrastructure, run again or not. */
  infra: number;
}

export function readRun(path: string): Run {
  const lines = readFileSync(path, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as Header | TrialRecord);
  const header = lines.find((l): l is Header => l.kind === 'header');
  if (!header) throw new Error(`${path} holds no header line`);
  const attempts = lines.filter((l): l is TrialRecord => l.kind === 'trial');
  const last = new Map<string, TrialRecord>();
  for (const t of attempts) last.set(`${t.task} ${t.variant} ${t.trial}`, t);
  return { header, trials: [...last.values()], infra: attempts.filter((t) => t.infra).length };
}

const graded = (t: TrialRecord) => !t.notRun && !t.infra;

/** Each task's share of passing trials of its own prompt. */
function taskRates(
  trials: TrialRecord[],
): Map<string, { rate: number; n: number; c: number; category: string }> {
  const rates = new Map<string, { rate: number; n: number; c: number; category: string }>();
  for (const t of trials.filter((t) => t.variant === null && graded(t))) {
    const r = rates.get(t.task) ?? { rate: 0, n: 0, c: 0, category: t.category };
    r.n++;
    if (t.pass) r.c++;
    r.rate = r.c / r.n;
    rates.set(t.task, r);
  }
  return rates;
}

function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** The mean and its 95 % bootstrap interval, resampling the values. */
function bootstrap(values: number[]): { mean: number; low: number; high: number } | null {
  if (values.length === 0) return null;
  const random = seeded(1);
  const means: number[] = [];
  for (let i = 0; i < 2000; i++) {
    means.push(mean(values.map(() => values[Math.floor(random() * values.length)]!)));
  }
  means.sort((a, b) => a - b);
  return { mean: mean(values), low: means[49]!, high: means[1949]! };
}

function choose(n: number, k: number): number {
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}

/** pass^k as tau-bench estimates it: the chance that k trials drawn from
 *  a task's n all pass, averaged over tasks. */
function passHat(rates: { n: number; c: number }[], k: number): number | null {
  const usable = rates.filter((r) => r.n >= k);
  return usable.length ? mean(usable.map((r) => choose(r.c, k) / choose(r.n, k))) : null;
}

const escape = (s: unknown) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!,
  );
const pct = (x: number | null | undefined) =>
  x === null || x === undefined ? '—' : `${(x * 100).toFixed(1)} %`;
const secs = (ms: number | null | undefined) =>
  ms === null || ms === undefined ? '—' : `${(ms / 1000).toFixed(1)} s`;
const num = (x: number | null | undefined, digits = 0) =>
  x === null || x === undefined || Number.isNaN(x) ? '—' : x.toFixed(digits);
const interval = (b: { mean: number; low: number; high: number } | null) =>
  b ? `${pct(b.mean)} <span class="dim">(${pct(b.low)} to ${pct(b.high)})</span>` : '—';

function table(head: string[], rows: string[][], cls = ''): string {
  return `<div class="scroll"><table class="${cls}">${head.length ? `<thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>` : ''}<tbody>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
    .join('')}</tbody></table></div>`;
}

function cell(t: TrialRecord | undefined): string {
  if (!t) return '';
  const link = (text: string) =>
    t.transcript ? `<a href="${escape(t.transcript)}">${text}</a>` : text;
  if (t.notRun) return `<span class="cell none" title="${escape(t.notRun)}">not run</span>`;
  if (t.infra)
    return `<span class="cell infra" title="${escape(t.error ?? '')}">${link('infra')}</span>`;
  const why =
    t.graders
      .filter((g) => !g.pass)
      .map((g) => `${g.kind}: ${g.reason}`)
      .join('\n') ||
    t.error ||
    '';
  return `<span class="cell ${t.pass ? 'pass' : 'fail'}" title="${escape(why)}">${link(t.pass ? 'pass' : 'fail')}</span>`;
}

function categoryRates(
  rates: Map<string, { rate: number; category: string }>,
): Map<string, number[]> {
  const by = new Map<string, number[]>();
  for (const r of rates.values()) by.set(r.category, [...(by.get(r.category) ?? []), r.rate]);
  return by;
}

function baselineSection(run: Run, baseline: Run): string {
  const now = taskRates(run.trials);
  const before = taskRates(baseline.trials);
  const shared = [...now.keys()].filter((k) => before.has(k));
  const groups = new Map<string, string[]>([['All tasks', shared]]);
  for (const id of shared) {
    const c = now.get(id)!.category;
    groups.set(c, [...(groups.get(c) ?? []), id]);
  }
  const rows: string[][] = [];
  const notes: string[] = [];
  for (const [name, ids] of groups) {
    const diffs = ids.map((id) => now.get(id)!.rate - before.get(id)!.rate);
    const b = bootstrap(diffs);
    if (!b) continue;
    rows.push([
      escape(name),
      String(ids.length),
      pct(mean(ids.map((id) => before.get(id)!.rate))),
      pct(mean(ids.map((id) => now.get(id)!.rate))),
      `${b.mean >= 0 ? '+' : ''}${(b.mean * 100).toFixed(1)} points <span class="dim">(${(b.low * 100).toFixed(1)} to ${(b.high * 100).toFixed(1)})</span>`,
    ]);
    if (b.low <= 0 && b.high >= 0) {
      notes.push(
        `The difference in ${escape(name.toLowerCase())} is inside the noise: its 95 % interval includes zero.`,
      );
    }
  }
  return `<h2>Against the baseline</h2>
<p class="dim">Baseline: ${escape(baseline.header.label ?? baseline.header.date)}, ${escape(baseline.header.model.card)}, commit ${escape(baseline.header.platformCommit.slice(0, 10))}. Paired over the ${shared.length} tasks both runs graded.</p>
${table(['Category', 'Tasks', 'Baseline', 'This run', 'Difference (95 %)'], rows)}
${notes.map((n) => `<p>${n}</p>`).join('\n')}`;
}

export function writeReport(jsonl: string, baselinePath?: string): string {
  const run = readRun(jsonl);
  const out = dirname(jsonl);
  const target = join(out, 'report.html');
  const { header, trials } = run;
  const rates = taskRates(trials);
  const headline = bootstrap([...rates.values()].map((r) => r.rate));
  const ran = trials.filter(graded);
  const calls = ran.reduce((n, t) => n + (t.toolCalls ?? 0), 0);
  const errors = Object.fromEntries(
    FORMAT_KINDS.map((k) => [k, ran.reduce((n, t) => n + (t.formatErrors?.[k] ?? 0), 0)]),
  ) as Record<string, number>;
  const allErrors = Object.values(errors).reduce((a, b) => a + b, 0);
  const cards = ran.reduce((n, t) => n + (t.askedWithCard ?? 0), 0);
  const inText = ran.reduce((n, t) => n + (t.askedInText ?? 0), 0);
  const walls = ran.flatMap((t) => (t.wallMs === undefined ? [] : [t.wallMs]));
  const maxTrials = Math.max(0, ...[...rates.values()].map((r) => r.n));

  const facts: [string, string][] = [
    ['Label', header.label ?? '—'],
    ['Date', header.date],
    ['Platform commit', header.platformCommit],
    [
      'Uncommitted changes',
      header.platformChanges === undefined ? '—' : header.platformChanges.join(', ') || 'none',
    ],
    ['Platform build', header.platformBuilt ?? '—'],
    ['App', `${header.app.id} ${header.app.version}`],
    ...(header.with.length
      ? [['With', header.with.map((a) => `${a.id} ${a.version}`).join(', ')] as [string, string]]
      : []),
    ['Model card', header.model.card],
    ['Model', header.model.label],
    ['Quantisation', header.model.quantisation ?? '—'],
    [
      'Context',
      header.model.contextTokens === undefined ? '—' : `${header.model.contextTokens} tokens`,
    ],
    [
      'Card facts',
      [
        header.model.tools ? 'tools' : '',
        header.model.vision ? 'vision' : '',
        header.model.reasoning ? 'reasoning' : '',
        header.model.params ? `${(header.model.params / 1e9).toFixed(1)} B parameters` : '',
      ]
        .filter(Boolean)
        .join(', ') || '—',
    ],
    [
      'Thinking',
      `${header.reasoning ?? "the platform's default"}, of ${header.model.reasoningLevels?.join(', ') ?? 'levels the Server does not state'}`,
    ],
    [
      'Server settings',
      header.model.settings ? `<code>${escape(JSON.stringify(header.model.settings))}</code>` : '—',
    ],
    [
      'Server',
      header.server.build
        ? `${header.server.version}, the build in ${escape(header.server.build)}`
        : header.server.version,
    ],
    [
      'Machine',
      `${header.machine.os}; ${header.machine.cpu}; ${header.machine.gpus.join(', ') || 'no graphics card'}; ${Math.round(header.machine.ramMib / 1024)} GB RAM`,
    ],
    [
      'Set',
      `${header.set}: ${header.tasks.length} tasks, ${header.trials} trials each${header.variants ? ', variants once each' : ''}`,
    ],
  ];

  const hats: [string, string][] = [];
  for (let k = 2; k <= maxTrials; k++)
    hats.push([`pass^${k}`, pct(passHat([...rates.values()], k))]);

  const categoryRows = [...categoryRates(rates)].map(([c, rs]) => {
    const inCategory = ran.filter((t) => t.category === c);
    return [
      escape(c),
      String(rs.length),
      interval(bootstrap(rs)),
      num(mean(inCategory.map((t) => t.rounds ?? 0)), 1),
      num(mean(inCategory.map((t) => (t.tokens?.prompt ?? 0) + (t.tokens?.completion ?? 0)))),
      secs(median(inCategory.flatMap((t) => (t.wallMs === undefined ? [] : [t.wallMs])))),
    ];
  });

  const errorRows = FORMAT_KINDS.map((k) => [
    k,
    String(errors[k]),
    calls ? num((errors[k]! / calls) * 100, 1) : '—',
  ]);

  const ids = header.tasks;
  const columns: { variant: number | null; trial: number }[] = [];
  for (let i = 1; i <= header.trials; i++) columns.push({ variant: null, trial: i });
  const variantCount = Math.max(0, ...trials.map((t) => t.variant ?? 0));
  for (let v = 1; v <= variantCount; v++) columns.push({ variant: v, trial: 1 });
  const gridRows = ids.map((id) => {
    const of = trials.filter((t) => t.task === id);
    const first = of[0];
    const done = of.filter(graded);
    return [
      escape(id),
      escape(first?.category ?? ''),
      escape(first?.language ?? ''),
      ...columns.map((c) => cell(of.find((t) => t.variant === c.variant && t.trial === c.trial))),
      num(mean(done.map((t) => t.rounds ?? 0)), 1),
      num(mean(done.map((t) => t.toolCalls ?? 0)), 1),
      `${done.reduce((n, t) => n + (t.askedWithCard ?? 0), 0)} / ${done.reduce((n, t) => n + (t.askedInText ?? 0), 0)}`,
      num(mean(done.map((t) => t.tokens?.prompt ?? 0))),
      num(mean(done.map((t) => t.tokens?.completion ?? 0))),
      num(mean(done.map((t) => t.tokens?.reasoning ?? 0))),
      secs(median(done.flatMap((t) => (t.wallMs === undefined ? [] : [t.wallMs])))),
      secs(
        median(
          done.flatMap((t) => (t.roundMs === null || t.roundMs === undefined ? [] : [t.roundMs])),
        ),
      ),
    ];
  });

  const worst = [...rates]
    .filter(([, r]) => r.rate < 1)
    .sort((a, b) => a[1].rate - b[1].rate || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([id, r]) => {
      const of = trials.filter((t) => t.task === id && graded(t));
      const reasons = [
        ...new Set(
          of.flatMap((t) => t.graders.filter((g) => !g.pass).map((g) => `${g.kind}: ${g.reason}`)),
        ),
      ];
      const links = of
        .filter((t) => t.transcript)
        .map(
          (t) =>
            `<a href="${escape(t.transcript!)}">trial ${t.trial}${t.variant === null ? '' : ` v${t.variant}`}</a>`,
        );
      return `<li><strong>${escape(id)}</strong> (${pct(r.rate)}): ${links.join(', ')}<ul>${reasons
        .map((x) => `<li>${escape(x)}</li>`)
        .join('')}</ul></li>`;
    });

  const baseline = baselinePath ? baselineSection(run, readRun(baselinePath)) : '';

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Bench: ${escape(header.label ?? header.model.card)}</title>
<style>
:root { --bg: #ffffff; --fg: #1d1d1f; --dim: #6e6e73; --line: #d2d2d7; --pass: #1a7f37; --fail: #c62828; --infra: #9a6700; --none: #8e8e93; --head: #f5f5f7; }
@media (prefers-color-scheme: dark) {
  :root { --bg: #161618; --fg: #f5f5f7; --dim: #a1a1a6; --line: #3a3a3c; --pass: #3fb950; --fail: #f85149; --infra: #d29922; --none: #8e8e93; --head: #1f1f22; }
}
body { background: var(--bg); color: var(--fg); font: 14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; margin: 0 auto; max-width: 1200px; padding: 24px 16px; }
h1 { font-size: 22px; margin: 0 0 16px; }
h2 { font-size: 17px; margin: 32px 0 8px; }
a { color: inherit; }
.dim { color: var(--dim); }
.scroll { overflow-x: auto; }
table { border-collapse: collapse; margin: 8px 0; }
th, td { border-bottom: 1px solid var(--line); padding: 4px 10px; text-align: left; vertical-align: top; white-space: nowrap; }
th { background: var(--head); font-weight: 600; }
table.facts td:first-child { color: var(--dim); }
table.facts td { white-space: normal; }
code { font-size: 12px; word-break: break-all; }
.headline { display: flex; flex-wrap: wrap; gap: 24px; margin: 8px 0 16px; }
.headline div { border: 1px solid var(--line); border-radius: 8px; padding: 10px 14px; }
.headline strong { display: block; font-size: 20px; }
.cell.pass { color: var(--pass); } .cell.fail { color: var(--fail); font-weight: 600; } .cell.infra { color: var(--infra); } .cell.none { color: var(--none); }
</style>
</head>
<body>
<h1>Agent benchmark: ${escape(header.app.id)} on ${escape(header.model.label)}</h1>
${table(
  [],
  facts.map(([k, v]) => [escape(k), k === 'Server settings' ? v : escape(v)]),
  'facts',
)}
<h2>Headline</h2>
<div class="headline">
<div>pass@1 (95 %)<strong>${interval(headline)}</strong></div>
${hats.map(([k, v]) => `<div>${k}<strong>${v}</strong></div>`).join('\n')}
<div>Format errors per 100 calls<strong>${calls ? num((allErrors / calls) * 100, 1) : '—'}</strong></div>
<div>Questions with a card<strong>${cards}</strong></div>
<div>Questions in a reply<strong>${inText}</strong></div>
<div>Median time per trial<strong>${secs(median(walls))}</strong></div>
<div>Total trial time<strong>${secs(walls.reduce((a, b) => a + b, 0))}</strong></div>
<div>Infrastructure failures<strong>${run.infra}</strong></div>
</div>
<h2>By category</h2>
${table(['Category', 'Tasks', 'pass@1 (95 %)', 'Rounds per trial', 'Tokens per trial', 'Median time'], categoryRows)}
<h2>Format errors, before any repair</h2>
${table(['Kind', 'Count', 'Per 100 calls'], errorRows)}
<p class="dim">${calls} tool calls in ${ran.length} graded trials.</p>
<h2>Tasks</h2>
${table(
  [
    'Task',
    'Category',
    'Language',
    ...columns.map((c) => (c.variant === null ? `Trial ${c.trial}` : `Variant ${c.variant}`)),
    'Rounds',
    'Calls',
    'Questions (card / reply)',
    'Prompt tokens',
    'Completion tokens',
    'Reasoning tokens',
    'Median time',
    'Median round',
  ],
  gridRows,
)}
<h2>Worst tasks</h2>
${worst.length ? `<ol>${worst.join('\n')}</ol>` : '<p>Every graded task passed every trial.</p>'}
${baseline}
</body>
</html>
`;
  writeFileSync(target, html);
  return target;
}
