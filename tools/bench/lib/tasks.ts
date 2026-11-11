/**
 * The tasks under `tasks/<category>/<id>/`: `task.json`, an optional
 * `fixture/` folder copied fresh for every trial, an optional `home/`
 * folder laid over the scratch home, and an optional `grade.ts` for a
 * check JSON cannot state.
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
  /** Every conversation of the trial is filed in one project of the app. */
  project?: true;
  graders: Grader[];
  /** The task's own folder. */
  dir: string;
}

const REQUIRED = ['id', 'category', 'language', 'prompt', 'timeoutS', 'sets', 'graders'] as const;

function load(dir: string): Task {
  const raw = JSON.parse(readFileSync(join(dir, 'task.json'), 'utf8')) as Record<string, unknown>;
  for (const key of REQUIRED) {
    if (raw[key] === undefined) throw new Error(`${dir}/task.json lacks "${key}"`);
  }
  const hasFixture = existsSync(join(dir, 'fixture'));
  if (hasFixture !== (typeof raw.folder === 'string')) {
    throw new Error(`${dir}: a task names "folder" exactly when it has a fixture/ folder`);
  }
  const graders = raw.graders as Grader[];
  if (graders.some((g) => g.kind === 'custom') !== existsSync(join(dir, 'grade.ts'))) {
    throw new Error(`${dir}: a task has a custom grader exactly when it has grade.ts`);
  }
  const task = raw as Partial<Task>;
  return {
    ...(raw as Omit<Task, 'dir'>),
    variants: task.variants ?? [],
    turns: task.turns ?? [],
    asks: task.asks ?? [],
    level: task.level ?? 'skip',
    needs: task.needs ?? [],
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
        `^${glob
          .replace(/[.+^${}()|[\]\\]/g, '\\$&')
          .replace(/\*/g, '.*')
          .replace(/\?/g, '.')}$`,
      )
    : null;
  const chosen = allTasks().filter(
    (t) => (set === 'full' || t.sets.includes(set)) && (!pattern || pattern.test(t.id)),
  );
  if (chosen.length === 0)
    throw new Error(`no task in the set "${set}" matches ${glob ?? 'any id'}`);
  return chosen;
}
