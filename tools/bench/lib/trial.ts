/**
 * One trial: a fresh data root and a scratch home folder with a fresh copy
 * of the task's fixture in it, attached to each conversation, or of the
 * task's place, added to the file index and read before the first message;
 * a scratch daemon on the person's Server,
 * the app linked at the task's level on the model under test, the task's
 * web pages served with their host granted to the trial's apps, and for a
 * task that asks for one, a desktop client attached to run the apps' page
 * commands; then the conversations driven to their end with the task's
 * scripted answers, and the logs saved and graded.
 */
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Ask, Reasoning } from '../../../packages/contract/src/index.ts';
import { startDaemon, type Daemon } from './daemon.ts';
import { launchDesktop, type Desktop } from './desktop.ts';
import { gradeTrial, homeFiles, normalise, type GraderResult } from './grade.ts';
import { asksInText, finalAnswer, messages, ofType, turnReplies, type SessionLog } from './log.ts';
import { measure, type Metrics } from './metrics.ts';
import { bench, removeTree } from './repo.ts';
import { load } from './retrieval/index-api.ts';
import { serverChatCards, serverHost } from './server.ts';
import type { Site } from './site.ts';
import { WEB, type AskRule, type Task, type Turn } from './tasks.ts';
import { renderTranscript } from './transcript.ts';

export interface TrialPlan {
  task: Task;
  /** The variant's number, from 1; none for the task's own prompt. */
  variant: number | null;
  trial: number;
  attempt: number;
  /** The app under test, then the apps `--with` names. */
  apps: string[];
  model: string;
  /** The thinking level each conversation is set to; none leaves the
   *  model's own. */
  reasoning: Reasoning | undefined;
  out: string;
  /** The folder each trial's data root and home are made in. */
  scratch: string;
  /** The run's served pages, for a task with a `site/` folder. */
  site: Site | undefined;
  /** The run's client home, for a task that asks for a client. */
  clientHome: string | undefined;
}

export interface AskRecord {
  /** The card's kind, or `reply` for a reply that ended with a question. */
  kind: string;
  question: string;
  answer: string;
}

export interface TrialRecord extends Partial<Metrics> {
  kind: 'trial';
  task: string;
  category: string;
  language: string;
  variant: number | null;
  trial: number;
  attempt: number;
  prompt: string;
  pass: boolean;
  infra: boolean;
  notRun?: string;
  timedOut?: boolean;
  error?: string;
  graders: GraderResult[];
  wallMs?: number;
  setupMs?: number;
  asks?: AskRecord[];
  modelsUsed?: string[];
  log?: string;
  transcript?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The most replies in a row that end with a question and get an answer. */
const REPLY_ANSWERS = 2;

/** The id an app folder's manifest names. */
export async function appIdOf(folder: string): Promise<string> {
  return (JSON.parse(await readFile(join(folder, 'app.json'), 'utf8')) as { id: string }).id;
}

/** Links a folder as an app and answers the link card as the person. */
async function link(daemon: Daemon, folder: string): Promise<void> {
  const linking = daemon.client.apps.dev(folder);
  const end = Date.now() + 30_000;
  for (;;) {
    const card = (await daemon.client.asks.list()).find((a) => a.kind === 'app.dev');
    if (card) {
      await daemon.client.asks.answer(card.id, { allow: true, option: 'yes' });
      break;
    }
    if (Date.now() > end) throw new Error(`no link card opened for ${folder}`);
    await sleep(100);
  }
  await linking;
}

/** The task's answer to a question: the first rule whose `match` its text
 *  matches, else "I don't know". */
function scriptedAnswer(rules: AskRule[], question: string): string {
  return rules.find((r) => new RegExp(r.match, 'i').test(question))?.answer ?? "I don't know";
}

/** Answers a card: the agent's question with the task's answer; any other
 *  card with no. */
async function answer(daemon: Daemon, ask: Ask, rules: AskRule[]): Promise<AskRecord> {
  if (ask.kind !== 'question') {
    await daemon.client.asks.answer(ask.id, { allow: false });
    return {
      kind: ask.kind,
      question: ask.facts.title ?? ask.facts.path ?? ask.facts.command ?? '',
      answer: 'no',
    };
  }
  const question = ask.facts.question ?? '';
  const text = scriptedAnswer(rules, question);
  const option = ask.options.find((o) => normalise(o.label) === normalise(text));
  await daemon.client.asks.answer(
    ask.id,
    option ? { allow: true, option: option.id } : { allow: true, text },
  );
  return { kind: ask.kind, question, answer: text };
}

/** Waits until the session holds `count` finished turns, answering the
 *  cards that open meanwhile; at the deadline the turn is stopped. Sets
 *  `progress.started` once the session holds a started turn. Answers
 *  whether the deadline stopped it. */
async function waitTurns(
  daemon: Daemon,
  session: string,
  count: number,
  deadline: number,
  task: Task,
  asks: AskRecord[],
  progress: { started: boolean },
): Promise<boolean> {
  const answered = new Set<string>();
  const finished = async () => {
    const entries = await daemon.client.sessions.entries(session);
    progress.started ||= entries.some((e) => e.type === 'turn.started');
    return ofType(entries, 'turn.finished').length >= count;
  };
  for (;;) {
    if (await finished()) return false;
    if (Date.now() > deadline) {
      await daemon.client.sessions.post(session, { type: 'user.interrupt' });
      const end = Date.now() + 60_000;
      while (!(await finished()) && Date.now() < end) await sleep(500);
      return true;
    }
    for (const ask of await daemon.client.asks.list()) {
      if (answered.has(ask.id)) continue;
      answered.add(ask.id);
      asks.push(await answer(daemon, ask, task.asks));
    }
    await sleep(500);
  }
}

export async function runTrial(plan: TrialPlan): Promise<TrialRecord> {
  const { task, site } = plan;
  const web = (text: string) => (site ? text.replaceAll(WEB, site.origin) : text);
  const prompt = web(plan.variant === null ? task.prompt : task.variants[plan.variant - 1]!);
  const name = `${task.id}.${plan.trial}${plan.variant === null ? '' : `.v${plan.variant}`}${plan.attempt > 1 ? `.a${plan.attempt}` : ''}`;
  const record: TrialRecord = {
    kind: 'trial',
    task: task.id,
    category: task.category,
    language: task.language,
    variant: plan.variant,
    trial: plan.trial,
    attempt: plan.attempt,
    prompt,
    pass: false,
    infra: false,
    graders: [],
  };
  const base = await mkdtemp(join(plan.scratch, 'hs-bench-'));
  const home = join(base, 'home');
  const folder = task.folder ? join(home, task.folder) : home;
  let daemon: Daemon | undefined;
  let desktop: Desktop | undefined;
  // A failure before the first turn starts is the infrastructure's: the
  // daemon, the link or the Server. From then on, it is the trial's.
  const progress = { started: false };
  try {
    await cp(join(bench, 'home'), home, { recursive: true });
    if (existsSync(join(task.dir, 'home')))
      await cp(join(task.dir, 'home'), home, { recursive: true });
    if (task.folder) {
      await rm(folder, { recursive: true, force: true });
      await cp(task.place ? join(bench, task.place) : join(task.dir, 'fixture'), folder, {
        recursive: true,
      });
    }
    const homeBefore = homeFiles(home, folder);
    const setupStart = Date.now();
    let app: string;
    let project: string | undefined;
    try {
      await serverHost();
      daemon = await startDaemon(base, !task.client);
      for (const appFolder of plan.apps) await link(daemon, appFolder);
      app = await appIdOf(plan.apps[0]!);
      if (task.site) {
        site!.serve(task.site);
        // A loopback host is reached only when it is named, as a host the
        // person granted.
        for (const appFolder of plan.apps) {
          await daemon.client.grants.add({
            principal: { kind: 'app', id: await appIdOf(appFolder) },
            right: 'net.host',
            subject: site!.host,
          });
        }
      }
      if (task.client) desktop = await launchDesktop(plan.clientHome!, daemon.dataRoot);
      await daemon.client.levels.set(app, task.level);
      if (!(await serverChatCards(daemon)).some((c) => c.id === plan.model)) {
        throw new Error(`the daemon lists no card ${plan.model}`);
      }
      await daemon.client.models.setAppCard(app, 'chat', plan.model);
      project = task.project ? (await daemon.client.projects.create(app, 'Bench')).id : undefined;
      if (task.place) await load(daemon, { name: task.id, folder }, 'made');
    } catch (e) {
      return { ...record, infra: true, error: e instanceof Error ? e.message : String(e) };
    }
    record.setupMs = Date.now() - setupStart;

    const d = daemon;
    const asks: AskRecord[] = [];
    const deadline = Date.now() + task.timeoutS * 1000;
    let session = '';
    let done = 0;
    let timedOut = false;
    const say = async (text: string, fresh: boolean, first = false) => {
      if (fresh) {
        session = (await d.client.sessions.create({ app, ...(project && { project }) })).id;
        if (plan.reasoning) await d.client.sessions.patch(session, { reasoning: plan.reasoning });
        if (task.folder && !task.place)
          await d.client.sessions.attachRoot(session, folder, 'read-write');
        done = 0;
      }
      await d.client.sessions.post(session, {
        type: 'user.message',
        parts: [
          ...(first && task.skill ? [{ kind: 'skill' as const, name: task.skill }] : []),
          { kind: 'text', text },
        ],
      });
      if (fresh) await desktop?.open(session, text);
      done++;
      timedOut = await waitTurns(d, session, done, deadline, task, asks, progress);
    };
    const steps: Turn[] = [
      { text: prompt, fresh: true },
      ...task.turns.map((t) => (typeof t === 'string' ? web(t) : { ...t, text: web(t.text) })),
    ];
    const started = Date.now();
    for (const [i, step] of steps.entries()) {
      if (timedOut) break;
      await say(typeof step === 'string' ? step : step.text, typeof step !== 'string', i === 0);
      // A scripted message that follows in the same conversation is the
      // person's reply to any question the agent ended with.
      if (typeof steps[i + 1] === 'string') continue;
      for (let n = 0; n < REPLY_ANSWERS && !timedOut; n++) {
        const reply = turnReplies(await d.client.sessions.entries(session)).at(-1) ?? '';
        if (!asksInText(reply)) break;
        const question = reply
          .trim()
          .split(/\n\s*\n/)
          .at(-1)!;
        const text = scriptedAnswer(task.asks, question);
        asks.push({ kind: 'reply', question, answer: text });
        await say(text, false);
      }
    }
    record.wallMs = Date.now() - started;

    const logs: SessionLog[] = await d.logs();
    // A client whose daemon stopped would start one of its own.
    await desktop?.close();
    desktop = undefined;
    await d.stop();
    daemon = undefined;
    await mkdir(join(plan.out, 'logs'), { recursive: true });
    await mkdir(join(plan.out, 'transcripts'), { recursive: true });
    record.log = `logs/${name}.json`;
    record.transcript = `transcripts/${name}.md`;
    await writeFile(join(plan.out, record.log), JSON.stringify(logs, null, 1));
    await writeFile(
      join(plan.out, record.transcript),
      renderTranscript(
        `${task.id}, trial ${plan.trial}${plan.variant === null ? '' : `, variant ${plan.variant}`}`,
        logs,
      ),
    );

    const metrics = measure(logs);
    const errors = messages(logs).flatMap((m) => (m.error ? [m.error] : []));
    Object.assign(record, metrics, {
      timedOut,
      asks,
      modelsUsed: [
        ...new Set(logs.flatMap((l) => ofType(l.entries, 'turn.started').map((t) => t.model))),
      ],
      ...(errors.length && { error: errors.at(-1) }),
    });
    if (!progress.started && timedOut) {
      record.infra = true;
      record.error ??= 'the time limit passed before a turn started';
      return record;
    }
    record.graders = await gradeTrial(task, {
      folder,
      home,
      homeBefore,
      dataRoot: join(base, 'platform'),
      answer: finalAnswer(
        logs,
        steps.map((t) => (typeof t === 'string' ? t : t.text)),
      ),
      logs,
      received: task.site ? site!.received() : [],
    });
    record.pass = record.graders.every((g) => g.pass);
    return record;
  } catch (e) {
    return {
      ...record,
      infra: !progress.started,
      error: e instanceof Error ? (e.stack ?? e.message) : String(e),
    };
  } finally {
    await desktop?.close();
    await daemon?.stop();
    await removeTree(base);
  }
}
