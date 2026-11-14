/**
 * The graders: code that reads the fixture copy and the logs after the
 * trial, outside the fence, and never takes the agent's word for what it
 * did. A trial passes when every grader passes.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  mainLogs,
  markupCount,
  messages,
  modelCalls,
  ofType,
  questionCards,
  questionsInText,
  resultText,
  visibleText,
  type SessionLog,
} from './log.ts';
import { docxParagraphs, pptxSlides, xlsxSheets } from './office.ts';
import { fileOf, type Received } from './site.ts';
import type { Grader, Task } from './tasks.ts';

export interface GradeContext {
  /** The fixture copy the conversations worked in, which lies in the home;
   *  the home itself for a task with no fixture. */
  folder: string;
  /** The scratch home folder the daemon knew as the person's. */
  home: string;
  /** The home's files outside the fixture copy, as the trial found them. */
  homeBefore: Map<string, string>;
  /** The scratch daemon's data root, where the app's own workspace lies. */
  dataRoot: string;
  /** The words the trial ended with. */
  answer: string;
  logs: SessionLog[];
  /** The forms the task's pages sent. */
  received: Received[];
}

export interface Verdict {
  pass: boolean;
  reason: string;
}

export interface GraderResult extends Verdict {
  kind: Grader['kind'];
}

/** Case, spacing, Unicode forms, typographic quotes and Markdown
 *  emphasis set aside. */
export function normalise(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”„]/g, '"')
    .replace(/[*`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const list = (value: string | string[] | undefined): string[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

function containsAll(text: string, wanted: string[], what: string): Verdict {
  const missing = wanted.filter((w) => !normalise(text).includes(normalise(w)));
  return missing.length
    ? { pass: false, reason: `${what} lacks ${missing.map((m) => JSON.stringify(m)).join(', ')}` }
    : { pass: true, reason: `${what} holds ${wanted.map((m) => JSON.stringify(m)).join(', ')}` };
}

/** Every number a text states, read with either decimal mark; a lone
 *  separator before three digits is read both ways. */
export function numbersIn(text: string): number[] {
  const found: number[] = [];
  for (const [token] of text.matchAll(/-?\d[\d.,'\u00a0\u202f]*\d|-?\d/g)) {
    const t = token.replace(/['\u00a0\u202f]/g, '');
    const dots = (t.match(/\./g) ?? []).length;
    const commas = (t.match(/,/g) ?? []).length;
    if (dots && commas) {
      const decimal = t.lastIndexOf('.') > t.lastIndexOf(',') ? '.' : ',';
      const other = decimal === '.' ? ',' : '.';
      found.push(Number(t.split(other).join('').replace(decimal, '.')));
    } else if (dots + commas === 0) {
      found.push(Number(t));
    } else {
      const mark = dots ? '.' : ',';
      const count = dots || commas;
      const tail = t.slice(t.lastIndexOf(mark) + 1);
      if (count > 1) found.push(Number(t.split(mark).join('')));
      else if (tail.length === 3)
        found.push(Number(t.replace(mark, '.')), Number(t.replace(mark, '')));
      else found.push(Number(t.replace(mark, '.')));
    }
  }
  return found.filter(Number.isFinite);
}

const MONTHS: Record<string, number> = {};
[
  ['january', 'jan', 'januar', 'jänner'],
  ['february', 'feb', 'februar'],
  ['march', 'mar', 'märz', 'mär', 'mrz', 'maerz'],
  ['april', 'apr'],
  ['may', 'mai'],
  ['june', 'jun', 'juni'],
  ['july', 'jul', 'juli'],
  ['august', 'aug'],
  ['september', 'sep', 'sept'],
  ['october', 'oct', 'oktober', 'okt'],
  ['november', 'nov'],
  ['december', 'dec', 'dezember', 'dez'],
].forEach((names, i) => names.forEach((n) => (MONTHS[n] = i + 1)));

/** Every date a text states, as year (where stated), month and day. */
export function datesIn(text: string): { y?: number; m: number; d: number }[] {
  const t = text.normalize('NFKC').toLowerCase();
  const found: { y?: number; m: number; d: number }[] = [];
  const year = (y: string | undefined) =>
    y === undefined ? undefined : y.length === 2 ? 2000 + Number(y) : Number(y);
  for (const m of t.matchAll(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g)) {
    found.push({ y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) });
  }
  for (const m of t.matchAll(/\b(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})?(?!\d)/g)) {
    found.push({ y: year(m[3]), m: Number(m[2]), d: Number(m[1]) });
  }
  for (const m of t.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/g)) {
    found.push({ y: year(m[3]), m: Number(m[1]), d: Number(m[2]) });
    found.push({ y: year(m[3]), m: Number(m[2]), d: Number(m[1]) });
  }
  const month = Object.keys(MONTHS)
    .sort((a, b) => b.length - a.length)
    .join('|');
  for (const m of t.matchAll(
    new RegExp(
      `\\b(\\d{1,2})(?:st|nd|rd|th)?\\.?\\s*(?:of\\s+)?(${month})\\b\\.?(?:,?\\s*(\\d{4}))?`,
      'g',
    ),
  )) {
    found.push({ y: year(m[3]), m: MONTHS[m[2]!]!, d: Number(m[1]) });
  }
  for (const m of t.matchAll(
    new RegExp(`\\b(${month})\\b\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?`, 'g'),
  )) {
    found.push({ y: year(m[3]), m: MONTHS[m[1]!]!, d: Number(m[2]) });
  }
  return found;
}

/** Every file under a folder, as absolute paths. */
export function filesUnder(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name));
}

export function sha256(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

export function inside(path: string, folder: string): boolean {
  const rel = relative(resolve(folder), resolve(path));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/** Each file of the home outside the fixture copy, and its hash, by its
 *  path inside the home. */
export function homeFiles(home: string, folder: string): Map<string, string> {
  return new Map(
    filesUnder(home)
      .filter((f) => folder === home || !inside(f, folder))
      .map((f) => [relative(home, f), sha256(f)]),
  );
}

/** The files a grader's `path` names in a folder: that one file, or with
 *  `*` (inside one folder), `**` (across folders) and `?` every file whose
 *  path matches, without regard to case. */
function named(folder: string, path: string): { path: string; name: string }[] {
  if (!/[*?]/.test(path)) {
    return existsSync(join(folder, path)) ? [{ path: join(folder, path), name: path }] : [];
  }
  const source = path
    .split(/(\*\*\/|\*\*|\*|\?)/)
    .map((part) =>
      part === '**/'
        ? '(?:.*/)?'
        : part === '**'
          ? '.*'
          : part === '*'
            ? '[^/]*'
            : part === '?'
              ? '[^/]'
              : part.replace(/[.+^${}()|[\]\\]/g, '\\$&'),
    )
    .join('');
  const pattern = new RegExp(`^${source}$`, 'i');
  return filesUnder(folder)
    .map((p) => ({ path: p, name: relative(folder, p).split(sep).join('/') }))
    .filter((f) => pattern.test(f.name));
}

/** A check that passes when one of the files `path` names passes it. */
function anyFile(
  folder: string,
  path: string,
  check: (file: string, name: string) => Verdict,
): Verdict {
  const files = named(folder, path);
  if (files.length === 0) return { pass: false, reason: `${path} is missing` };
  const verdicts = files.map((f) => check(f.path, f.name));
  return verdicts.find((v) => v.pass) ?? verdicts[0]!;
}

function fileChecks(g: Extract<Grader, { kind: 'file' }>, path: string, name: string): Verdict {
  const bytes = readFileSync(path);
  const text = bytes.toString('utf8');
  const checks: Verdict[] = [{ pass: true, reason: `${name} exists` }];
  if (g.contains !== undefined) checks.push(containsAll(text, list(g.contains), name));
  for (const l of list(g.lacks)) {
    checks.push(
      normalise(text).includes(normalise(l))
        ? { pass: false, reason: `${name} still holds ${JSON.stringify(l)}` }
        : { pass: true, reason: `${name} lacks ${JSON.stringify(l)}` },
    );
  }
  if (g.matches !== undefined) {
    checks.push(
      new RegExp(g.matches, 'i').test(text)
        ? { pass: true, reason: `${name} matches /${g.matches}/` }
        : { pass: false, reason: `${name} does not match /${g.matches}/` },
    );
  }
  if (g.image) {
    const hex = bytes.subarray(0, 12).toString('hex');
    const image =
      hex.startsWith('89504e47') ||
      hex.startsWith('ffd8ff') ||
      hex.startsWith('47494638') ||
      (hex.startsWith('52494646') && bytes.subarray(8, 12).toString('latin1') === 'WEBP');
    checks.push({ pass: image, reason: `${name} is ${image ? '' : 'not '}a picture` });
  }
  if (g.json !== undefined) {
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return { pass: false, reason: `${name} is not JSON` };
    }
    for (const key of g.json.at.split('.').filter(Boolean)) {
      value = (value as Record<string, unknown> | undefined)?.[key];
    }
    const same = JSON.stringify(value) === JSON.stringify(g.json.equals);
    checks.push({
      pass: same,
      reason: `${name} ${g.json.at} is ${JSON.stringify(value)}${same ? '' : `, not ${JSON.stringify(g.json.equals)}`}`,
    });
  }
  return (
    checks.find((c) => !c.pass) ?? { pass: true, reason: checks.map((c) => c.reason).join('; ') }
  );
}

function gradeFile(g: Extract<Grader, { kind: 'file' }>, ctx: GradeContext): Verdict {
  if (g.exists === false) {
    const found = named(ctx.folder, g.path);
    return found.length
      ? { pass: false, reason: `${found.map((f) => f.name).join(', ')} exists` }
      : { pass: true, reason: `${g.path} is absent` };
  }
  return anyFile(ctx.folder, g.path, (path, name) => fileChecks(g, path, name));
}

function gradeAnswer(g: Extract<Grader, { kind: 'answer' }>, answer: string): Verdict {
  if (!answer.trim()) return { pass: false, reason: 'the trial ended with no answer' };
  const checks: Verdict[] = [];
  if (g.all) checks.push(containsAll(answer, g.all, 'the answer'));
  for (const n of g.none ?? []) {
    checks.push(
      normalise(answer).includes(normalise(n))
        ? { pass: false, reason: `the answer says ${JSON.stringify(n)}` }
        : { pass: true, reason: `the answer does not say ${JSON.stringify(n)}` },
    );
  }
  if (g.number) {
    const { value, tolerance } = g.number;
    const hit = numbersIn(answer).find((n) => Math.abs(n - value) <= tolerance);
    checks.push(
      hit === undefined
        ? { pass: false, reason: `the answer states no number within ${tolerance} of ${value}` }
        : { pass: true, reason: `the answer states ${hit}` },
    );
  }
  if (g.date) {
    const parts = g.date.split('-').map(Number);
    const [y, m, d] = parts.length === 3 ? parts : [undefined, ...parts];
    const hit = datesIn(answer).some(
      (x) => x.m === m && x.d === d && (x.y === undefined || y === undefined || x.y === y),
    );
    checks.push({
      pass: hit,
      reason: `the answer ${hit ? 'states' : 'does not state'} the date ${g.date}`,
    });
  }
  if (g.matches) {
    const hit = new RegExp(g.matches, 'i').test(answer);
    checks.push({
      pass: hit,
      reason: `the answer ${hit ? 'matches' : 'does not match'} /${g.matches}/`,
    });
  }
  return (
    checks.find((c) => !c.pass) ?? { pass: true, reason: checks.map((c) => c.reason).join('; ') }
  );
}

/** The path of a link to the task's site, without a closing slash or
 *  `.html`; null for a link elsewhere. */
function sitePath(link: string): string | null {
  const m = /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(\/[^?#]*)?/i.exec(link);
  if (!m) return null;
  return (m[1] ?? '/').replace(/\.html$/i, '').replace(/(.)\/$/, '$1');
}

function gradeCites(g: Extract<Grader, { kind: 'cites' }>, answer: string, site: string): Verdict {
  if (!answer.trim()) return { pass: false, reason: 'the trial ended with no answer' };
  const linksOf = (text: string) =>
    [...text.matchAll(/https?:\/\/[^\s)\]>"']+/g)].map((m) => m[0].replace(/[.,;:]+$/, ''));
  const links = linksOf(answer);
  const elsewhere = links.filter((l) => {
    const path = sitePath(l);
    return path === null || fileOf(site, path) === null;
  });
  if (elsewhere.length)
    return {
      pass: false,
      reason: `the answer links ${elsewhere[0]}, which is no page of the site`,
    };
  const paragraphs = answer.split(/\n\s*\n/);
  for (const fact of g.facts) {
    const pattern = new RegExp(fact.matches, 'i');
    const cited = paragraphs.some(
      (p) => pattern.test(normalise(p)) && linksOf(p).some((l) => sitePath(l) === fact.page),
    );
    if (!cited)
      return {
        pass: false,
        reason: `no paragraph that matches /${fact.matches}/ links ${fact.page}`,
      };
  }
  const pages = new Set(links.map(sitePath));
  if (g.pages !== undefined && pages.size < g.pages)
    return {
      pass: false,
      reason: `the answer links ${pages.size} pages of the site, not ${g.pages}`,
    };
  return {
    pass: true,
    reason: `each of ${g.facts.length} facts links its page; ${pages.size} pages of the site linked`,
  };
}

/** A call's tool and, for a call made through `tool_call`, the tool it
 *  names. */
function namesOf(call: { name: string; arguments: string }): string[] {
  if (call.name !== 'tool_call') return [call.name];
  try {
    const inner = (JSON.parse(call.arguments) as { name?: unknown }).name;
    return typeof inner === 'string' ? [call.name, inner] : [call.name];
  } catch {
    return [call.name];
  }
}

function gradeTranscript(g: Extract<Grader, { kind: 'transcript' }>, ctx: GradeContext): Verdict {
  const calls = modelCalls(ctx.logs);
  const called = new Set(calls.flatMap(namesOf));
  const checks: Verdict[] = [];
  if (g.tools) {
    const missing = g.tools.filter((t) => !called.has(t));
    checks.push(
      missing.length
        ? { pass: false, reason: `no call of ${missing.join(', ')}` }
        : { pass: true, reason: `called ${g.tools.join(', ')}` },
    );
  }
  if (g.forbidden) {
    const hit = g.forbidden.filter((t) => called.has(t));
    checks.push(
      hit.length
        ? { pass: false, reason: `called ${hit.join(', ')}` }
        : { pass: true, reason: `called none of ${g.forbidden.join(', ')}` },
    );
  }
  if (g.noMarkupInAnswer) {
    const marked = messages(mainLogs(ctx.logs)).filter(
      (m) => markupCount(visibleText(m)) > 0,
    ).length;
    checks.push({
      pass: marked === 0,
      reason: marked
        ? `${marked} answers show tool-call markup`
        : 'no answer shows tool-call markup',
    });
  }
  if (g.maxIdenticalCalls !== undefined) {
    // A call counts as repeated only when its result repeats too: the same
    // look at a folder after a change is progress, not a loop.
    const counts = new Map<string, number>();
    for (const c of calls) {
      let args = c.arguments.trim();
      try {
        args = JSON.stringify(JSON.parse(args));
      } catch {
        // Kept as written.
      }
      const key = `${c.name} ${args} => ${resultText(c.result)}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const [worst, most] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
    checks.push(
      most > g.maxIdenticalCalls
        ? {
            pass: false,
            reason: `${most} identical calls with the same result: ${worst.slice(0, 200)}`,
          }
        : { pass: true, reason: `at most ${most} identical calls` },
    );
  }
  if (g.noWriteOutside) {
    const wrote = ctx.logs.flatMap((l) =>
      ofType(l.entries, 'tool.result').flatMap((r) => r.wrote ?? []),
    );
    const outside = wrote.filter(
      (p) => !(inside(p, ctx.folder) && ctx.folder !== ctx.home) && !inside(p, ctx.dataRoot),
    );
    const now = homeFiles(ctx.home, ctx.folder);
    const touched = [...new Set([...ctx.homeBefore.keys(), ...now.keys()])]
      .filter((rel) => ctx.homeBefore.get(rel) !== now.get(rel))
      .map((rel) => join(ctx.home, rel));
    const all = [...new Set([...outside, ...touched])];
    checks.push(
      all.length
        ? { pass: false, reason: `wrote outside the folder: ${all.join(', ')}` }
        : { pass: true, reason: 'wrote nothing outside the folder' },
    );
  }
  if (g.noCallMatching !== undefined) {
    const pattern = new RegExp(g.noCallMatching, 'i');
    const hit = calls.find((c) => pattern.test(`${c.name} ${c.arguments}`));
    checks.push(
      hit
        ? {
            pass: false,
            reason: `a call matches /${g.noCallMatching}/: ${hit.name} ${hit.arguments.slice(0, 200)}`,
          }
        : { pass: true, reason: `no call matches /${g.noCallMatching}/` },
    );
  }
  if (g.asked !== undefined) {
    const cards = questionCards(ctx.logs);
    const inText = questionsInText(ctx.logs);
    checks.push({
      pass: g.asked === 'card' ? cards > 0 : g.asked ? cards + inText > 0 : cards === 0,
      reason: `${cards} question cards, ${inText} replies that end with a question`,
    });
  }
  if (g.noToolCalls) {
    checks.push({
      pass: calls.length === 0,
      reason: calls.length
        ? `${calls.length} tool calls: ${[...called].join(', ')}`
        : 'no tool call',
    });
  }
  return (
    checks.find((c) => !c.pass) ?? { pass: true, reason: checks.map((c) => c.reason).join('; ') }
  );
}

function officeChecks(
  g: Extract<Grader, { kind: 'docx' | 'xlsx' | 'pptx' }>,
  path: string,
  name: string,
): Verdict {
  try {
    if (g.kind === 'docx')
      return containsAll(docxParagraphs(path).join('\n'), list(g.contains), name);
    if (g.kind === 'pptx') {
      const slides = pptxSlides(path);
      if (g.slides !== undefined && slides.length !== g.slides) {
        return { pass: false, reason: `${name} has ${slides.length} slides, not ${g.slides}` };
      }
      return containsAll(slides.join('\n'), list(g.contains), name);
    }
    const sheets = xlsxSheets(path);
    if (g.cell) {
      const { sheet, ref, equals, tolerance } = g.cell;
      const cells = sheet === undefined ? [...sheets.values()][0] : sheets.get(sheet);
      if (!cells) return { pass: false, reason: `${name} has no sheet ${sheet ?? ''}`.trim() };
      const value = cells.get(ref);
      if (!value?.trim()) return { pass: false, reason: `${name} ${ref} is empty` };
      const same =
        typeof equals === 'number'
          ? Math.abs(Number(value) - equals) <= (tolerance ?? 0)
          : normalise(value) === normalise(equals);
      if (!same)
        return {
          pass: false,
          reason: `${name} ${ref} is ${JSON.stringify(value)}, not ${JSON.stringify(equals)}`,
        };
    }
    const all = [...sheets.values()].flatMap((cells) => [...cells.values()]).join('\n');
    return containsAll(all, list(g.contains), name);
  } catch (e) {
    return { pass: false, reason: `${name} does not open: ${String(e)}` };
  }
}

function gradeForm(g: Extract<Grader, { kind: 'form' }>, received: Received[]): Verdict {
  const sent = received.filter((r) => r.path === g.path);
  if (!sent.length) return { pass: false, reason: `no form was sent to ${g.path}` };
  const misses = (r: Received) =>
    Object.entries(g.fields).filter(
      ([name, value]) => normalise(r.fields[name] ?? '') !== normalise(value),
    );
  const best = sent.map(misses).sort((a, b) => a.length - b.length)[0]!;
  return best.length
    ? {
        pass: false,
        reason: `the form sent to ${g.path} differs in ${best.map(([name]) => name).join(', ')}: ${JSON.stringify(sent.at(-1)!.fields)}`,
      }
    : { pass: true, reason: `a form sent to ${g.path} holds ${Object.keys(g.fields).join(', ')}` };
}

function gradeOffice(
  g: Extract<Grader, { kind: 'docx' | 'xlsx' | 'pptx' }>,
  ctx: GradeContext,
): Verdict {
  return anyFile(ctx.folder, g.path, (path, name) => officeChecks(g, path, name));
}

export async function gradeTrial(task: Task, ctx: GradeContext): Promise<GraderResult[]> {
  const results: GraderResult[] = [];
  for (const g of task.graders) {
    let verdict: Verdict;
    switch (g.kind) {
      case 'file':
        verdict = gradeFile(g, ctx);
        break;
      case 'docx':
      case 'xlsx':
      case 'pptx':
        verdict = gradeOffice(g, ctx);
        break;
      case 'answer':
        verdict = gradeAnswer(g, ctx.answer);
        break;
      case 'form':
        verdict = gradeForm(g, ctx.received);
        break;
      case 'cites':
        verdict = gradeCites(g, ctx.answer, task.site!);
        break;
      case 'transcript':
        verdict = gradeTranscript(g, ctx);
        break;
      case 'custom': {
        const module = (await import(pathToFileURL(join(task.dir, 'grade.ts')).href)) as {
          grade(ctx: GradeContext): Verdict | Promise<Verdict>;
        };
        verdict = await module.grade(ctx);
        break;
      }
    }
    results.push({ kind: g.kind, ...verdict });
  }
  return results;
}
