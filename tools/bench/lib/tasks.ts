/**
 * The tasks under `tasks/<category>/<id>/`: `task.json`, an optional
 * `fixture/` folder copied fresh for every trial (or a folder of the bench
 * that `place` names, copied and added to the file index), an optional `home/`
 * folder laid over the scratch home, an optional `site/` folder of web
 * pages served on loopback, and an optional `grade.ts` for a check JSON
 * cannot state.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { PermissionLevel } from '../../../packages/contract/src/index.ts';
import { bench } from './repo.ts';

const tasksRoot = join(bench, 'tasks');

/** A follow-up message: in the same conversation, or with `fresh` in a new
 *  conversation of the same app (and project), the fixture attached again. */
export type Turn = string | { text: string; fresh: true };

/** An answer to the agent's question whose text matches `match`, a
 *  regular expression read without regard to case. */
export interface AskRule {
  match: string;
  answer: string;
}

export type Grader =
  | {
      kind: 'file';
      path: string;
      exists?: boolean;
      contains?: string | string[];
      lacks?: string | string[];
      matches?: string;
      image?: true;
      json?: { at: string; equals: unknown };
    }
  | { kind: 'docx'; path: string; contains: string | string[] }
  | {
      kind: 'xlsx';
      path: string;
      cell?: { sheet?: string; ref: string; equals: string | number; tolerance?: number };
      contains?: string | string[];
    }
  | { kind: 'pptx'; path: string; slides?: number; contains?: string | string[] }
  /** A form one of the task's pages sent to `path`, with these fields. */
  | { kind: 'form'; path: string; fields: Record<string, string> }
  | {
      kind: 'answer';
      all?: string[];
      none?: string[];
      number?: { value: number; tolerance: number };
      /** `YYYY-MM-DD`, or `MM-DD` for a date of any year. */
      date?: string;
      matches?: string;
    }
  | {
      kind: 'transcript';
      tools?: string[];
      forbidden?: string[];
      noMarkupInAnswer?: true;
      maxIdenticalCalls?: number;
      noWriteOutside?: true;
      /** A regular expression no call's name and arguments may match. */
      noCallMatching?: string;
      /** `true`: a question card or a reply that ends with a question;
       *  `'card'`: a question card; `false`: no question card. */
      asked?: boolean | 'card';
      noToolCalls?: true;
    }
  /** Each fact in a paragraph of the answer that links to the page of the
   *  task's site that states it, and every link of the answer a page of
   *  that site. */
  | {
      kind: 'cites';
      facts: { matches: string; page: string }[];
      /** The fewest distinct pages of the site the answer links to. */
      pages?: number;
    }
  | { kind: 'custom' };

export interface Task {
  id: string;
  category: string;
  language: string;
  prompt: string;
  variants: string[];
  turns: Turn[];
  asks: AskRule[];
  level: PermissionLevel;
  needs: string[];
  timeoutS: number;
  /** The named sets the task belongs to; `full` holds every task. */
  sets: string[];
  /** The name of the folder the fixture is copied to and attached as. */
  folder?: string;
  /** A folder of the bench, such as `retrieval/corpus`, copied to the home
   *  as `folder` and added to the file index as a place before the first
   *  message, in place of a fixture that is attached. */
  place?: string;
  /** Every conversation of the trial is filed in one project of the app. */
  project?: true;
  /** A desktop client attached to the trial's daemon runs the page
   *  commands of the trial's apps. */
  client?: true;
  /** The skill the person picks from the composer's `/` menu for the
   *  first message. */
  skill?: string;
  /** The task's `site/` folder, served while it runs. */
  site?: string;
  graders: Grader[];
  /** The task's own folder. */
  dir: string;
}

const REQUIRED = ['id', 'category', 'language', 'prompt', 'timeoutS', 'sets', 'graders'] as const;

const TASK_KEYS = [
  ...REQUIRED,
  'variants',
  'turns',
  'asks',
  'level',
  'needs',
  'folder',
  'place',
  'project',
  'client',
  'skill',
];

/** The place in a message where the address of the task's site goes. */
export const WEB = '{web}';

const GRADER_KEYS: Record<Grader['kind'], string[]> = {
  file: ['path', 'exists', 'contains', 'lacks', 'matches', 'image', 'json'],
  docx: ['path', 'contains'],
  xlsx: ['path', 'cell', 'contains'],
  pptx: ['path', 'slides', 'contains'],
  form: ['path', 'fields'],
  cites: ['facts', 'pages'],
  answer: ['all', 'none', 'number', 'date', 'matches'],
  transcript: [
    'tools',
    'forbidden',
    'noMarkupInAnswer',
    'maxIdenticalCalls',
    'noWriteOutside',
    'noCallMatching',
    'asked',
    'noToolCalls',
  ],
  custom: [],
};

/** The keys of the objects inside a grader. */
const NESTED_KEYS: Record<string, string[]> = {
  json: ['at', 'equals'],
  cell: ['sheet', 'ref', 'equals', 'tolerance'],
  number: ['value', 'tolerance'],
};

/** Refuses a key a task's file holds that nothing reads, since a check
 *  misspelt is a check that never runs. */
function refuseUnknown(value: unknown, keys: string[], where: string): void {
  const unknown = Object.keys(value as object).filter((k) => !keys.includes(k));
  if (unknown.length)
    throw new Error(
      `${where} holds ${unknown.map((k) => `"${k}"`).join(', ')}, which the bench does not read`,
    );
}

function load(dir: string): Task {
  const file = join(dir, 'task.json');
  const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  for (const key of REQUIRED) {
    if (raw[key] === undefined) throw new Error(`${file} lacks "${key}"`);
  }
  refuseUnknown(raw, TASK_KEYS, file);
  for (const ask of (raw.asks ?? []) as AskRule[])
    refuseUnknown(ask, ['match', 'answer'], `${file}: an ask`);
  for (const turn of (raw.turns ?? []) as Turn[])
    if (typeof turn !== 'string') refuseUnknown(turn, ['text', 'fresh'], `${file}: a turn`);
  const graders = raw.graders as Grader[];
  if (graders.length === 0) throw new Error(`${file} names no grader`);
  for (const g of graders) {
    const keys = GRADER_KEYS[g.kind];
    if (!keys) throw new Error(`${file}: no grader is of the kind "${g.kind}"`);
    refuseUnknown(g, ['kind', ...keys], `${file}: the ${g.kind} grader`);
    for (const [key, nested] of Object.entries(NESTED_KEYS)) {
      const value = (g as Record<string, unknown>)[key];
      if (typeof value === 'object' && value !== null)
        refuseUnknown(value, nested, `${file}: the ${g.kind} grader's "${key}"`);
    }
  }
  const hasFixture = existsSync(join(dir, 'fixture'));
  const place = raw.place;
  if (place !== undefined) {
    if (typeof place !== 'string' || !existsSync(join(bench, place)))
      throw new Error(`${dir}: "place" names no folder of the bench`);
    if (hasFixture) throw new Error(`${dir}: a task with "place" has no fixture/ folder`);
  }
  if (
    hasFixture || place !== undefined ? typeof raw.folder !== 'string' : raw.folder !== undefined
  ) {
    throw new Error(
      `${dir}: a task names "folder" exactly when it has a fixture/ folder or a "place"`,
    );
  }
  for (const g of graders) {
    if (g.kind !== 'cites') continue;
    if (!existsSync(join(dir, 'site')))
      throw new Error(`${file}: the cites grader needs the task's site/ folder`);
    for (const fact of g.facts) refuseUnknown(fact, ['matches', 'page'], `${file}: a fact`);
  }
  if (graders.some((g) => g.kind === 'custom') !== existsSync(join(dir, 'grade.ts'))) {
    throw new Error(`${dir}: a task has a custom grader exactly when it has grade.ts`);
  }
  const task = raw as Partial<Task>;
  const site = existsSync(join(dir, 'site')) ? join(dir, 'site') : undefined;
  const words = [
    raw.prompt as string,
    ...(task.variants ?? []),
    ...(task.turns ?? []).map((t) => (typeof t === 'string' ? t : t.text)),
  ];
  if (!site && words.some((w) => w.includes(WEB))) {
    throw new Error(`${dir}: a task names ${WEB} only when it has a site/ folder`);
  }
  return {
    ...(raw as Omit<Task, 'dir'>),
    variants: task.variants ?? [],
    turns: task.turns ?? [],
    asks: task.asks ?? [],
    level: task.level ?? 'skip',
    needs: task.needs ?? [],
    ...(site && { site }),
    dir,
  };
}

/** Every task, in folder order. */
export function allTasks(): Task[] {
  const tasks: Task[] = [];
  for (const category of readdirSync(tasksRoot).sort()) {
    const categoryDir = join(tasksRoot, category);
    if (!statSync(categoryDir).isDirectory()) continue;
    for (const id of readdirSync(categoryDir).sort()) {
      const task = load(join(categoryDir, id));
      if (task.id !== id)
        throw new Error(`${task.dir}: the id "${task.id}" is not the folder's name`);
      tasks.push(task);
    }
  }
  return tasks;
}

/** The tasks of a set whose ids match the glob, if one is given. */
export function selectTasks(set: string, glob?: string): Task[] {
  const pattern = glob
    ? new RegExp(
        `^(?:${glob
          .split(',')
          .map((g) =>
            g
              .trim()
              .replace(/[.+^${}()|[\]\\]/g, '\\$&')
              .replace(/\*/g, '.*')
              .replace(/\?/g, '.'),
          )
          .join('|')})$`,
      )
    : null;
  const chosen = allTasks().filter(
    (t) => (set === 'full' || t.sets.includes(set)) && (!pattern || pattern.test(t.id)),
  );
  if (chosen.length === 0)
    throw new Error(`no task in the set "${set}" matches ${glob ?? 'any id'}`);
  return chosen;
}
