/**
 * The turn runtime: one session's turn from the message that starts it to
 * `turn.finished`. The card, the prompt and the tool set are resolved at
 * the turn boundary and never mid-stream; `turn.started` is durable before
 * the first token; streamed text is snapshotted as `agent.part` so a crash
 * keeps it; steers queued while the turn runs are drained before each
 * model call and late ones become follow-up rounds; an interrupt keeps the
 * streamed text; transient failures before any token and empty replies are
 * retried with backoff and then end the turn visibly.
 *
 * A round that proposes calls persists every `call.prepared` before any
 * runs, climbs the ladder per call, writes `call.dispatched` before a body
 * sees the call and `tool.result` before the client is told. Calls that
 * only read run concurrently with the reads next to them; a call that
 * changes something or reaches out runs on its own in call order, and a
 * batch whose writer touches a path another call touches runs one at a
 * time. Three calls in a row with one name and one set of arguments are
 * refused. A turn the log holds open after a restart resumes at its batch
 * when every dispatched call has a result.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type {
  AgentDefinition,
  AgentPart,
  Ask,
  ChatMessage,
  CompactResult,
  Entry,
  HarnessView,
  Origin,
  PrincipalRef,
  SessionRoot,
  ProjectRecord,
  SkillRow,
  StopReason,
  Structured,
  ToolCall,
  UserPart,
  Usage,
} from '@hearthscale/contract';
import { manifestKind } from '@hearthscale/contract';
import type { LocalLog } from '../boot/log.ts';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { HostSupervisor } from '../apps/hosts.ts';
import { appTools } from '../apps/tools.ts';
import { reviewAction } from '../consent/reviewer.ts';
import type { Fence } from '../env/fence.ts';
import {
  contextOf,
  failed,
  skipped,
  type Dispatcher,
  type Invocation,
  type TurnScope,
} from '../harness/dispatch.ts';
import type { Jobs } from '../models/jobs.ts';
import type { Budgets } from './budget.ts';
import type { ModelRegistry, ResolvedCard } from '../models/registry.ts';
import { ModelError, type PromptProgress } from '../models/openai.ts';
import {
  DESCRIPTION_MIN_TOKENS,
  DESCRIPTION_SHARE,
  describeImage,
  isImage,
} from '../models/vision.ts';
import { coreTools } from '../tools/index.ts';
import { memoryTool } from '../tools/memory.ts';
import { programTools } from '../tools/program.ts';
import { finishTool } from './helpers.ts';
import type { Processes } from '../harness/processes.ts';
import type { Programs } from '../harness/programs.ts';
import type { CoreTool } from '../tools/types.ts';
import type { AssetStore } from './assets.ts';
import { EventBus } from './bus.ts';
import { Compaction, thresholdsOf, type Projection, type Thresholds } from './compaction.ts';
import { buildPrefix, dateFact, fenced, turnBlock, type Prefix } from './prompt.ts';
import { projectRoot, rootWords, type Roots } from './roots.ts';
import type { Memory } from './memory.ts';
import { mergeSkills, scanSkills, skillRoots, skillsIndex, type SkillSwitches } from './skills.ts';
import { utilityCard } from './utility.ts';
import type { ProjectStore } from '../projects/projects.ts';
import type { Capabilities } from '../capabilities/index.ts';
import type { Callable } from '../capabilities/index.ts';
import type { Workspaces } from '../surfaces/workspace.ts';
import { shortId } from './store/ids.ts';
import { filedProject, pathKey, type Loaded, type SessionStore } from './store/store.ts';
import { messagesOf, pixelEntries, replyText, type ViewOptions } from './view.ts';
import { commandLabel, commandPolicy } from '../tools/bash.ts';

/** How often and how much streamed text accrues before a durable
 *  `agent.part` snapshot is written. */
const PART_SNAPSHOT_MS = 2000;
const PART_SNAPSHOT_CHARS = 512;

/** The tokens a prompt must leave the engine to read, past what it found
 *  in its cache, before the person is shown the read: a shorter one ends
 *  before its words could be read. */
const READ_SHOWN_FROM = 2048;

/** The backoff before a retried request, with jitter added. */
const BACKOFF_MS = [1000, 2000, 4000];
const MAX_RETRIES = 3;

/** The same call this many times in a row is refused. */
const LOOP_LIMIT = 3;

/** An agent of an installed app, as the catalogue answers it. */
type AgentOf = Exclude<ReturnType<AppCatalogue['agentOf']>, string>;

/** How a helper's turn ended, in the words its parent reads. */
const HELPER_ENDS: Partial<Record<StopReason, string>> = {
  no_result: 'ended without a result',
  cancelled: 'was stopped',
  error: 'failed',
  budget: 'reached its budget',
};

/** The tools that start and steer helpers, which a helper never gets. */
const HELPER_TOOLS = new Set(['spawn_agent', 'message_agent', 'wait_agents', 'stop_agent']);

/** The result schema a session answers through `finish`: its agent's, when
 *  a helper's parent or an app started it. A person's own conversation
 *  with the agent is asked for none. */
function resultAsked(state: Loaded, agent: AgentDefinition): Record<string, unknown> | undefined {
  const started = state.created.spawnedBy || state.created.startedBy?.kind === 'app';
  return started ? agent.result : undefined;
}

/** The result a turn answered, if any; a later one replaces an earlier. */
function resultOf(entries: Entry[], turn: string): Structured | undefined {
  let result: Structured | undefined;
  for (const e of entries) if (e.type === 'session.result' && e.turn === turn) result = e.result;
  return result;
}

/** The calls that collect a program or a command, whose answer changes
 *  while it runs, so asking again with the same arguments is no loop. */
const COLLECTING = new Set(['exec_wait', 'bash_wait']);

interface ActiveTurn {
  app: string;
  controller: AbortController;
  /** The messages posted while the turn runs, with their origins. */
  queue: StartMessage[];
  done: Promise<void>;
  /** The reason an abort from outside the conversation ends the turn
   *  with: an app update or a disable, instead of a cancel. */
  stopWith: StopReason | null;
  /** The turn the body runs, once it has chosen its id. */
  id: string | null;
}

/** Whoever waits on a session's running turn. */
interface Waiter {
  resolve(end: TurnEnd): void;
  reject(error: Error): void;
}

/** What a turn ended with, for a waiter. */
export interface TurnEnd {
  turn: string;
  stopReason: StopReason;
  /** The last reply's text. */
  text: string;
  /** The result the turn answered through `finish`. */
  result?: Structured;
}

/** A dispatched call whose executor ended without an answer: the turn
 *  stops for explicit follow-up, never a replay. */
class TurnInterrupted extends Error {
  constructor() {
    super('a dispatched call has no answer');
    this.name = 'TurnInterrupted';
  }
}

export interface TurnOptions {
  store: SessionStore;
  models: ModelRegistry;
  jobs: Jobs;
  budgets: Budgets;
  apps: AppCatalogue;
  hosts: HostSupervisor;
  bus: EventBus;
  log: LocalLog;
  roots: Roots;
  assets: AssetStore;
  fence: Fence;
  /** `<data>/prompt`, the person's prompt files. */
  personPromptDir: string;
  /** `<data>/skills`, the person's own skills. */
  personSkillsDir: string;
  skillSwitches: SkillSwitches;
  projects: ProjectStore;
  memory: Memory;
  capabilities: Capabilities;
  dispatcher: Dispatcher;
  programs: Programs;
  processes: Processes;
  workspaces: Workspaces;
}

export interface StartMessage {
  parts: UserPart[];
  by: PrincipalRef;
  origin: Origin;
}

/** One session's prefix, kept while its definition and roots hold. */
interface HeldPrefix {
  revision: string;
  model: string;
  contextTokens: number;
  rootsKey: string;
  /** A hash of the memory index the prefix carries. */
  memoryKey: string;
  /** A hash of the deferred listing the prefix carries. */
  listingKey: string;
  /** The bridge tools the app could call when the prefix was built. */
  bridge: Callable[];
  prefix: Prefix;
  tools: CoreTool[];
  roots: SessionRoot[];
  /** The skills the agent carried when the prefix was built. */
  skills: SkillRow[];
}

/** What changed among the bridge tools since the previous turn, one line
 *  per source: what became callable with its signatures, what changed and
 *  waits for the person to accept it, and what can no longer be called;
 *  one plain line for a change of the listing alone. */
function bridgeChanges(
  before: Callable[],
  now: Callable[],
  waiting: (name: string) => boolean,
): string[] {
  const gained = now.filter((t) => !before.some((b) => b.name === t.name));
  const gone = before.filter((t) => !now.some((n) => n.name === t.name));
  const held = gone.filter((t) => waiting(t.name));
  const lost = gone.filter((t) => !waiting(t.name));
  const lines: string[] = [];
  for (const source of new Set(gained.map((t) => t.source))) {
    const tools = gained.filter((t) => t.source === source);
    lines.push(
      `${tools[0]!.sourceName} is now ${tools[0]!.connector ? 'attached' : 'enabled'}: ${tools.map((t) => t.signature).join(', ')}`,
    );
  }
  for (const source of new Set(held.map((t) => t.source))) {
    const tools = held.filter((t) => t.source === source);
    lines.push(
      `${tools[0]!.sourceName} changed ${tools.map((t) => t.name).join(', ')}, which waits for the person to accept the change`,
    );
  }
  for (const source of new Set(lost.map((t) => t.source))) {
    const tools = lost.filter((t) => t.source === source);
    lines.push(
      `${tools[0]!.sourceName} can no longer be called: ${tools.map((t) => t.name).join(', ')}`,
    );
  }
  return lines.length > 0
    ? lines
    : ['The tools you can find through the bridge changed since your previous turn.'];
}

/** A call of the running batch. */
interface Pending {
  callId: string;
  name: string;
  arguments: string;
  args: Record<string, unknown>;
  tool: CoreTool | null;
  /** Why a call of a resumed turn never runs: the bridge refuses its
   *  name. */
  refusal?: string;
  /** The ask the log holds open for the call, on a resumed turn. */
  ask?: Ask;
  /** A call through the bridge, whose tool is looked up again when it
   *  runs. */
  deferred?: true;
}

type RoundOutcome = {
  text: string;
  reasoning: string;
  toolCalls: ToolCall[];
  usage?: Usage;
  stop: Extract<Entry, { type: 'agent.message' }>['stop'];
  error?: string;
  /** The runtime refused the request as larger than its window. */
  overflow?: true;
};

/** How many overflows one turn recovers from before it ends: a clearing,
 *  then a forced fold, then the retry itself. */
const OVERFLOW_STEPS = 2;
/** The tokens short of the window at which a `length` stop counts as a
 *  full window. */
const FULL_WINDOW_SLACK = 16;

/** What a fold's summary must keep: the agent's own focus, then the one
 *  the person gave for this fold. */
function foldFocus(agent: AgentDefinition, person?: string): { focus?: string } {
  const focus = [agent.compaction?.focus, person].filter(Boolean).join('\n');
  return focus ? { focus } : {};
}

export class TurnRunner {
  private readonly active = new Map<string, ActiveTurn>();
  private readonly prefixes = new Map<string, HeldPrefix>();
  /** One chain of tree appends per session, so concurrent results each
   *  take the leaf the previous one left. */
  private readonly chains = new Map<string, Promise<unknown>>();
  private readonly waiters = new Map<string, Set<Waiter>>();
  /** The newest turn of a session that failed where its loop does not
   *  catch it, until the session's next turn starts: `wait` answers it,
   *  and while the log holds it open, its end is written before the
   *  session's next message. */
  private readonly failures = new Map<string, string>();
  private accepting = true;
  private readonly compaction: Compaction;

  constructor(private readonly options: TurnOptions) {
    this.compaction = new Compaction({
      store: options.store,
      models: options.models,
      log: options.log,
      emitEntry: (entry) => this.emitEntry(entry),
    });
  }

  running(): string[] {
    return [...this.active.keys()];
  }

  isRunning(sessionId: string): boolean {
    return this.active.has(sessionId);
  }

  /** Nothing new starts after this; running turns keep going. */
  stopAccepting(): void {
    this.accepting = false;
  }

  /** Posts a message: a running turn takes it as a steer, an idle session
   *  starts a turn on it. Answers whether it was queued. */
  async post(sessionId: string, message: StartMessage): Promise<'started' | 'queued'> {
    if (!this.accepting) throw new Error('shutting-down');
    const running = this.active.get(sessionId);
    if (running) {
      running.queue.push(message);
      return 'queued';
    }
    const state = await this.options.store.open(sessionId);
    if (!state) throw new Error(`no session ${sessionId}`);
    await this.endFailed(sessionId);
    await this.appendMessage(sessionId, message, message.origin);
    this.start(sessionId, state.created.app, (turn) =>
      this.run(sessionId, turn, message.origin, null),
    );
    return 'started';
  }

  /** Continues a turn the log holds open: its batch runs on from the
   *  calls without a result, with the open cards kept under their ids. */
  resume(sessionId: string, app: string, turnId: string, origin: Origin): void {
    this.start(sessionId, app, (turn) => this.run(sessionId, turn, origin, turnId));
  }

  /** Runs a turn's body. A message the body left queued, because the turn
   *  ended first, starts the next turn as a message to an idle session
   *  does, with the rest queued in that turn. While shutting down, or
   *  after an app's update or disable ended the turn, it is only
   *  appended. A body or an append that fails, such as on a full disk,
   *  is logged and ends the turn as `failed` says; `done` never rejects. */
  private start(sessionId: string, app: string, body: (turn: ActiveTurn) => Promise<void>): void {
    const controller = new AbortController();
    const turn: ActiveTurn = {
      app,
      controller,
      queue: [],
      done: Promise.resolve(),
      stopWith: null,
      id: null,
    };
    this.active.set(sessionId, turn);
    turn.done = (async () => {
      try {
        await body(turn);
      } catch (e) {
        await this.failed(sessionId, turn.id, e);
      }
      const [next, ...rest] = turn.queue.splice(0);
      if (next && this.accepting && turn.stopWith === null) {
        this.start(sessionId, app, async (following) => {
          following.queue.push(...rest);
          await this.endFailed(sessionId);
          await this.appendMessage(sessionId, next, next.origin);
          await this.run(sessionId, following, next.origin, null);
        });
      } else {
        this.active.delete(sessionId);
        try {
          for (const message of next ? [next, ...rest] : []) {
            await this.appendMessage(sessionId, message, message.origin);
          }
        } catch (e) {
          await this.failed(sessionId, null, e);
        }
      }
      this.options.bus.emit({ type: 'session.changed', session: sessionId });
    })();
  }

  /** A turn that failed where its loop does not catch it: the reason goes
   *  to the log, and the turn ends with `error`, in the log where it takes
   *  the end, so the session stops running; whoever waits on the turn
   *  gets that end. A failure before any turn began ends the waits with
   *  the reason. */
  private async failed(sessionId: string, turnId: string | null, e: unknown): Promise<void> {
    const message = e instanceof Error ? e.message : String(e);
    await this.options.log.write('turn', 'error', `${sessionId}: ${message}`);
    if (turnId) {
      this.failures.set(sessionId, turnId);
      await this.endFailed(sessionId).catch(
        (reason: unknown) =>
          void this.options.log.write(
            'turn',
            'error',
            `${sessionId}: the end of turn ${turnId} waits for the log to take it: ${reason instanceof Error ? reason.message : String(reason)}`,
          ),
      );
    }
    const waiters = this.waiters.get(sessionId);
    this.waiters.delete(sessionId);
    if (!waiters) return;
    const state = turnId ? await this.options.store.open(sessionId).catch(() => null) : null;
    for (const waiter of waiters) {
      if (turnId && state) waiter.resolve(endOf(state.entries, turnId, 'error'));
      else waiter.reject(new Error(`the turn failed: ${message}`));
    }
  }

  /** Writes the end of the session's failed turn while its log still
   *  holds that turn open; answers whether it wrote one. */
  async endFailed(sessionId: string): Promise<boolean> {
    const turnId = this.failures.get(sessionId);
    if (!turnId) return false;
    const { store } = this.options;
    if ((await store.open(sessionId))?.openTurn !== turnId) return false;
    this.emitEntry(
      await store.append(
        sessionId,
        { type: 'turn.finished', turn: turnId, stopReason: 'error' },
        { by: { kind: 'core' }, origin: 'user', fsync: true },
      ),
    );
    return true;
  }

  /** Appends a message at the leaf. */
  private async appendMessage(
    sessionId: string,
    message: StartMessage,
    origin: Origin,
  ): Promise<void> {
    const { store } = this.options;
    this.emitEntry(
      await store.append(
        sessionId,
        { type: 'user.message', parent: await store.leaf(sessionId), parts: message.parts },
        { by: message.by, origin, fsync: true },
      ),
    );
  }

  /** Ends every running turn of an app with the reason: an update or a
   *  disable, which is not a cancel by the person. Resolves once those
   *  turns have written their last entry, so the app's host can stop
   *  after the calls it holds have settled. */
  async endFor(app: string, reason: StopReason): Promise<void> {
    const ending: Promise<void>[] = [];
    for (const turn of this.active.values()) {
      if (turn.app !== app) continue;
      turn.stopWith = reason;
      turn.queue.length = 0;
      turn.controller.abort();
      ending.push(turn.done);
    }
    await Promise.all(ending);
  }

  /** Resolves when the session's running turn ends; a session with no
   *  running turn answers its last turn at once. */
  async wait(sessionId: string): Promise<TurnEnd> {
    if (!this.active.has(sessionId)) {
      const state = await this.options.store.open(sessionId);
      const failed = this.failures.get(sessionId);
      if (state && failed) return endOf(state.entries, failed, 'error');
      if (!state?.lastTurn) throw new Error('this session has not run a turn');
      return endOf(state.entries, state.lastTurn.id, state.lastTurn.stopReason);
    }
    return new Promise<TurnEnd>((resolve, reject) => {
      const set = this.waiters.get(sessionId) ?? new Set();
      set.add({ resolve, reject });
      this.waiters.set(sessionId, set);
    });
  }

  /** Ends the running turn; the streamed text is kept. */
  interrupt(sessionId: string): boolean {
    const turn = this.active.get(sessionId);
    if (!turn) return false;
    turn.queue.length = 0;
    turn.controller.abort();
    return true;
  }

  /** Aborts a session's turn, with its queued messages, and waits for the
   *  session to stop writing, so a delete that follows never races an
   *  append into the store. */
  async stop(sessionId: string): Promise<void> {
    for (let turn = this.active.get(sessionId); turn; turn = this.active.get(sessionId)) {
      turn.queue.length = 0;
      turn.controller.abort();
      await turn.done;
    }
  }

  /** Drops what the runner holds for a deleted session: its prefix, its
   *  chain of appends, its measured history and its turn's budget. */
  forget(sessionId: string): void {
    this.failures.delete(sessionId);
    this.prefixes.delete(sessionId);
    this.chains.delete(sessionId);
    this.compaction.forget(sessionId);
    this.options.budgets.forget(sessionId);
  }

  /** A turn waiting on a card is left as it is at shutdown: the log holds
   *  the open card, and the next boot restores it with its id. */
  private parked(sessionId: string): boolean {
    return this.options.store.summary(sessionId)?.status === 'requires_action';
  }

  /** Waits for the running turns, or for the bound, whichever comes
   *  first; answers how many are still running. */
  async drain(ms: number): Promise<number> {
    const running = [...this.active].filter(([id]) => !this.parked(id));
    if (running.length === 0) return 0;
    await Promise.race([
      Promise.all(running.map(([, t]) => t.done)),
      new Promise<void>((resolve) => setTimeout(resolve, ms).unref()),
    ]);
    return [...this.active].filter(([id]) => !this.parked(id)).length;
  }

  /** The one abort on the shutdown path: what the drain's bound left. */
  async closeAll(): Promise<void> {
    await Promise.all(
      [...this.active].map(([id, turn]) => {
        if (this.parked(id)) return Promise.resolve();
        turn.controller.abort();
        return turn.done;
      }),
    );
  }

  /** The agent a session runs and the card its turns run on, or the
   *  reason in words that either is missing. */
  private definitionOf(state: Loaded): { agent: AgentOf; card: ResolvedCard } | string {
    const agent = this.options.apps.agentOf(state.created.app, state.created.agent);
    if (typeof agent === 'string') return agent;
    const card = this.options.models.resolve(state.created.app, agent.agent, state.model);
    if (typeof card === 'string') return card;
    return { agent, card };
  }

  /** The model's view of a session's branch after both tiers, and the
   *  tokens its history takes. */
  private async viewOf(
    sessionId: string,
    state: Loaded,
    card: ResolvedCard,
    held: HeldPrefix,
    t: Thresholds,
    block: string,
  ): Promise<{ path: Entry[]; messages: ChatMessage[]; history: number }> {
    const path = await this.options.store.leafPath(sessionId);
    const projection = this.compaction.project(state, state.fold, path, t.usable);
    const messages = messagesOf(projection.path, block, viewOptions(state, card, projection, held));
    const history = this.compaction.estimate(sessionId, state, projection, messages, t.prompt);
    return { path, messages, history };
  }

  /** The prompt a session sends next, for the harness view. */
  async harness(sessionId: string): Promise<HarnessView | string> {
    const state = await this.options.store.open(sessionId);
    if (!state) return `no session ${sessionId}`;
    const definition = this.definitionOf(state);
    if (typeof definition === 'string') return definition;
    const { agent, card } = definition;
    const held = await this.readable(sessionId, state, agent, card, false);
    if (typeof held === 'string') return held;
    const facts = [
      ...this.turnFacts(state, new Date()),
      ...(await this.helperEnds(sessionId, state)),
      ...this.workspaceFacts(sessionId),
    ];
    const block = turnBlock(facts);
    const t = thresholdsOf(card.contextTokens, prefixTokens(held));
    const { history } = await this.viewOf(sessionId, state, card, held, t, block);
    return {
      model: card.id,
      contextTokens: card.contextTokens,
      layers: held.prefix.layers,
      tools: held.prefix.toolCosts,
      deferred: { found: foundTools(state.entries) },
      turnBlock: block,
      prefixHash: held.prefix.hash,
      estimate: { prompt: t.prompt, history, reserve: t.reserve, fold: t.fold },
      spent: state.spent,
      roots: held.roots,
    };
  }

  private emitEntry(entry: Entry): void {
    this.options.bus.emit({ type: 'entry', entry });
  }

  /**
   * Describes the pictures on the leaf path that have no description
   * yet, the person's and the ones tools answered, or the one picture
   * named again, and records each as an `asset.described` entry. A
   * message's or a result's pictures share a quarter of the
   * usable window; the vision model is this device's own, and its absence
   * is recorded so nothing reaches the model undeclared. Descriptions are
   * made one at a time, because the vision model shares the device with
   * the chat model.
   */
  private async describeImages(
    sessionId: string,
    state: Loaded,
    card: ResolvedCard,
    held: HeldPrefix,
    signal: AbortSignal,
    again: string | null,
  ): Promise<void> {
    const { store, models, assets } = this.options;
    const path = await store.leafPath(sessionId);
    const usable = thresholdsOf(card.contextTokens, prefixTokens(held)).usable;
    const by: PrincipalRef = { kind: 'core' };
    // A card that sees gets these pictures' pixels; each is described once
    // it leaves that window, which is when its words are first read.
    const pixelled = card.vision === true ? pixelEntries(path) : new Set<string>();
    for (const entry of path) {
      if (again === null && pixelled.has(entry.id)) continue;
      const images = picturesOf(entry);
      const wanted = images.filter((p) =>
        again === null ? !state.descriptions.has(p.asset) : p.asset === again,
      );
      if (wanted.length === 0) continue;
      const maxTokens = Math.floor((usable * DESCRIPTION_SHARE) / images.length);
      for (const image of wanted) {
        if (signal.aborted) return;
        const target = models.visionTarget(card);
        let draft: Omit<
          Extract<Entry, { type: 'asset.described' }>,
          'seq' | 'id' | 'at' | 'session' | 'by' | 'origin'
        >;
        if (!target) {
          draft = {
            type: 'asset.described',
            asset: image.asset,
            model: null,
            reason: 'vision_model_absent',
          };
        } else if (maxTokens < DESCRIPTION_MIN_TOKENS) {
          draft = {
            type: 'asset.described',
            asset: image.asset,
            model: target.card,
            reason: 'over_budget',
          };
        } else {
          try {
            const bytes = await readFile(assets.path(image.asset));
            const described = await describeImage(
              target,
              { bytes, mediaType: image.mediaType },
              maxTokens,
              signal,
            );
            draft = {
              type: 'asset.described',
              asset: image.asset,
              model: target.card,
              label: target.label,
              text: described.text,
              ...(described.usage && { usage: described.usage }),
            };
          } catch (e) {
            if (signal.aborted) return;
            await this.options.log.write(
              'vision',
              'warn',
              `${sessionId}: ${image.name}: ${e instanceof Error ? e.message : String(e)}`,
            );
            draft = {
              type: 'asset.described',
              asset: image.asset,
              model: target.card,
              reason: 'engine_failed',
            };
          }
        }
        this.emitEntry(await store.append(sessionId, draft, { by, origin: 'user' }));
      }
    }
  }

  /** Describes one picture again, ignoring what was written before; the
   *  newest description is the one the next turn carries. */
  async redescribe(sessionId: string, asset: string, signal: AbortSignal): Promise<void> {
    const state = await this.options.store.open(sessionId);
    if (!state) throw new Error(`no session ${sessionId}`);
    if (this.active.has(sessionId)) throw new Error('turn-running');
    const definition = this.definitionOf(state);
    if (typeof definition === 'string') throw new Error(definition);
    const { agent, card } = definition;
    const held = await this.hold(sessionId, state, agent, card, false);
    await this.describeImages(sessionId, state, card, held, signal, asset);
  }

  /** Runs one tree append after the session's previous one has settled. */
  private chained<T>(sessionId: string, step: () => Promise<T>): Promise<T> {
    const previous = this.chains.get(sessionId) ?? Promise.resolve();
    const next = previous.then(step, step);
    this.chains.set(
      sessionId,
      next.catch(() => {}),
    );
    return next;
  }

  /** The project a session is filed in, when it still exists. */
  private projectOf(state: Loaded): ProjectRecord | null {
    const id = filedProject(state);
    return id ? this.options.projects.get(id) : null;
  }

  /** The skills an app's agent carries: the app's folders first, then the
   *  person's own, then those other enabled apps offer to it, each where
   *  the name is still free. A headless app offers to the apps it is
   *  attached to. */
  async skillsOf(app: string, agent: AgentDefinition): Promise<SkillRow[]> {
    const { apps } = this.options;
    const dir = apps.dir(app);
    const on = (rows: SkillRow[]) =>
      rows.map((row) => this.options.skillSwitches.mark(row)).filter((row) => row.enabled);
    const lists: SkillRow[][] = [];
    for (const folder of agent.skills ?? []) {
      if (dir) lists.push(on(await scanSkills(join(dir, folder), { source: 'app', app })));
    }
    lists.push(on(await scanSkills(this.options.personSkillsDir, { source: 'user' })));
    for (const record of apps.records()) {
      if (record.id === app || record.state !== 'enabled') continue;
      if (manifestKind(record.manifest) === 'headless' && !apps.attached(record.id, app)) continue;
      const offerer = apps.dir(record.id);
      if (!offerer) continue;
      for (const folder of record.manifest.capabilities?.skills ?? []) {
        lists.push(on(await scanSkills(join(offerer, folder), { source: 'app', app: record.id })));
      }
    }
    return mergeSkills(lists).skills;
  }

  /** The roots a session reaches now: the well-known and granted ones,
   *  the project's folder, the memory store and the skill folders. */
  private async rootsOf(
    state: Loaded,
    agent: AgentDefinition,
    skills: SkillRow[],
  ): Promise<SessionRoot[]> {
    const project = this.projectOf(state);
    const memory = await this.options.memory.rootFor(state.created.app, agent, project?.id ?? null);
    return [
      ...this.options.roots.rootsFor(
        state.created.app,
        agent,
        state.roots,
        state.created.authoritySession,
      ),
      ...(project ? [projectRoot(project.folder)] : []),
      ...(memory ? [memory] : []),
      ...skillRoots(skills),
    ];
  }

  /** The roots and the skills a session reaches now, as its next turn
   *  sees them, or the reason in words its agent cannot run. */
  async reachOf(sessionId: string): Promise<{ roots: SessionRoot[]; skills: SkillRow[] } | string> {
    const state = await this.options.store.open(sessionId);
    if (!state) return `no session ${sessionId}`;
    const agent = this.options.apps.agentOf(state.created.app, state.created.agent);
    if (typeof agent === 'string') return agent;
    const skills = await this.skillsOf(state.created.app, agent.agent);
    return { roots: await this.rootsOf(state, agent.agent, skills), skills };
  }

  /** Gives the fence the folders the session's next command reaches,
   *  ahead of that command and in the background, when its agent runs
   *  commands. */
  readyCommands(sessionId: string): void {
    const fence = this.options.fence;
    if (!fence.enforced()) return;
    void (async () => {
      const state = await this.options.store.open(sessionId);
      if (!state) return;
      const agent = this.options.apps.agentOf(state.created.app, state.created.agent);
      if (typeof agent === 'string' || !agent.agent.tools?.includes('bash')) return;
      const reach = await this.reachOf(sessionId);
      if (typeof reach === 'string') return;
      fence.ready(
        commandLabel(state.created.app),
        commandPolicy(fence, state.created.app, state.created.authoritySession, reach.roots),
      );
    })().catch(
      (e) =>
        void this.options.log.write(
          'fence',
          'warn',
          `the folders of ${sessionId} were not given ahead: ${e instanceof Error ? e.message : String(e)}`,
        ),
    );
  }

  /** The project's instructions and the AGENTS.md at the project folder's
   *  root, or at the workspace root when the session has no project. */
  private async projectText(state: Loaded): Promise<string> {
    const project = this.projectOf(state);
    const folder = project?.folder ?? this.options.roots.workspaceDir(state.created.app);
    const agents = await readFile(join(folder, 'AGENTS.md'), 'utf8').catch(() => '');
    return [project?.instructions.trim() ?? '', agents.trim()].filter(Boolean).join('\n\n');
  }

  /** The prefix, or the words for an app whose files could not be read,
   *  such as a prompt file that is gone. */
  private async readable(
    sessionId: string,
    state: Loaded,
    agent: AgentOf,
    card: ResolvedCard,
    keep: boolean,
  ): Promise<HeldPrefix | string> {
    try {
      return await this.hold(sessionId, state, agent, card, keep);
    } catch (e) {
      return `the app's files could not be read: ${e instanceof Error ? e.message : String(e)}`;
    }
  }

  /** The prefix for a definition, rebuilt when the revision, the card, its
   *  window or the roots differ from the one held. A turn keeps what it
   *  builds, so the next turn compares against what it sent; a look at the
   *  prefix from outside a turn does not. */
  private async hold(
    sessionId: string,
    state: Loaded,
    agent: AgentOf,
    card: ResolvedCard,
    keep = true,
  ): Promise<HeldPrefix> {
    const skills = await this.skillsOf(state.created.app, agent.agent);
    const roots = await this.rootsOf(state, agent.agent, skills);
    const project = await this.projectText(state);
    const memoryRoot = roots.find((r) => r.kind === 'memory');
    const memory = memoryRoot ? ((await this.options.memory.index(memoryRoot.path)) ?? '') : '';
    const memoryKey = createHash('sha256').update(memory).digest('hex');
    // A helper starts no helpers of its own.
    const names = (agent.agent.tools ?? []).filter(
      (name) => !state.created.spawnedBy || !HELPER_TOOLS.has(name),
    );
    // The listing exists only for an agent that names the bridge.
    const bridged = names.includes('tool_search');
    const listing = bridged
      ? this.options.capabilities.listing(state.created.app, card.contextTokens)
      : '';
    const bridge = bridged ? this.options.capabilities.callable(state.created.app) : [];
    const listingKey = createHash('sha256').update(listing).digest('hex');
    const manifest = this.options.apps.manifest(state.created.app);
    const carried = [
      ...(memoryRoot?.mode === 'read-write' ? [memoryTool] : []),
      ...coreTools(names, {
        fence: this.options.fence,
        processes: this.options.processes,
        jobs: this.options.jobs,
        models: this.options.models,
        helpers: {
          store: this.options.store,
          apps: this.options.apps,
          turns: this,
          agents: manifest?.agents ?? {},
          emitEntry: (entry) => this.emitEntry(entry),
        },
        capabilities: this.options.capabilities,
        suggest: (run, source, name) =>
          this.options.bus.emit({
            type: 'suggestion',
            session: run.context.session!,
            turn: run.context.turn!,
            entry: source,
            name,
          }),
        workspaces: this.options.workspaces,
      }),
      ...(manifest
        ? appTools(state.created.app, manifest, this.options.hosts).filter((t) =>
            names.includes(t.definition.name),
          )
        : []),
    ];
    const result = resultAsked(state, agent.agent);
    // A program's tools come last: their description names the others.
    const tools = [
      ...(result ? [finishTool(result, this.options.store, (e) => this.emitEntry(e))] : []),
      ...carried,
      ...programTools(
        {
          programs: this.options.programs,
          found: (app) => this.options.capabilities.callable(app).map((c) => c.name),
        },
        carried,
      ).filter((t) => names.includes(t.definition.name)),
    ];
    const rootsKey = createHash('sha256')
      .update(JSON.stringify(roots))
      .update(tools.map((t) => t.definition.name).join(','))
      .update(project)
      .update(memoryKey)
      .update(listingKey)
      .digest('hex');
    const held = this.prefixes.get(sessionId);
    if (
      held &&
      held.revision === agent.revision &&
      held.model === card.id &&
      held.contextTokens === card.contextTokens &&
      held.rootsKey === rootsKey
    ) {
      return held;
    }
    const prefix = await buildPrefix({
      agent: agent.agent,
      appDir: this.options.apps.dir(state.created.app) ?? '',
      personDir: this.options.personPromptDir,
      contextTokens: card.contextTokens,
      tools: tools.map((t) => t.definition),
      roots: rootWords(roots),
      skills: skillsIndex(skills, Math.floor(card.contextTokens * 0.05)),
      deferred: listing,
      project,
      memory,
    });
    const fresh: HeldPrefix = {
      revision: agent.revision,
      model: card.id,
      contextTokens: card.contextTokens,
      rootsKey,
      memoryKey,
      listingKey,
      bridge,
      prefix,
      tools,
      roots,
      skills,
    };
    if (keep) this.prefixes.set(sessionId, fresh);
    return fresh;
  }

  /** The facts the turn block carries: the date when it changed since the
   *  previous turn; the first turn always carries it. */
  private turnFacts(state: Loaded, now: Date): string[] {
    const previous = [...state.entries].reverse().find((e) => e.type === 'turn.started');
    const facts: string[] = [];
    if (!previous || previous.at.slice(0, 10) !== now.toISOString().slice(0, 10)) {
      facts.push(dateFact(now));
    }
    return facts;
  }

  /** One line per helper that ended while its parent had no turn running,
   *  since the parent's previous turn ended. */
  private async helperEnds(sessionId: string, state: Loaded): Promise<string[]> {
    const previous = [...state.entries].reverse().find((e) => e.type === 'turn.finished');
    if (!previous) return [];
    const { store } = this.options;
    const lines: string[] = [];
    for (const helper of store.helpers(sessionId)) {
      if (this.isRunning(helper.id)) continue;
      const entries = (await store.entries(helper.id)) ?? [];
      const end = [...entries].reverse().find((e) => e.type === 'turn.finished');
      if (end?.type !== 'turn.finished' || end.at <= previous.at) continue;
      const how =
        end.stopReason === 'end_turn'
          ? resultOf(entries, end.turn)
            ? 'finished with a result'
            : 'finished'
          : (HELPER_ENDS[end.stopReason] ?? `ended: ${end.stopReason}`);
      lines.push(
        `Your helper ${helper.id} ("${helper.title}") ${how} since your previous turn; read it with wait_agents.`,
      );
    }
    return lines;
  }

  /** What the window that shows the conversation holds as the turn
   *  starts, fenced, since it names apps by their own titles; none while
   *  no window shows it. */
  private workspaceFacts(sessionId: string): string[] {
    const words = this.options.workspaces.words(sessionId);
    return words === null ? [] : [fenced('workspace', words)];
  }

  private async run(
    sessionId: string,
    turn: ActiveTurn,
    origin: Origin,
    resumeTurn: string | null,
  ): Promise<void> {
    const { store, log } = this.options;
    const by: PrincipalRef = { kind: 'core' };
    const signal = turn.controller.signal;
    const turnId = resumeTurn ?? shortId();
    turn.id = turnId;
    this.failures.delete(sessionId);
    const state = await store.open(sessionId);
    if (!state) return;
    const appId = state.created.app;

    const finish = async (stopReason: StopReason): Promise<void> => {
      this.emitEntry(
        await store.append(
          sessionId,
          { type: 'turn.finished', turn: turnId, stopReason },
          { by, origin, fsync: true },
        ),
      );
      const waiters = this.waiters.get(sessionId);
      if (waiters) {
        this.waiters.delete(sessionId);
        const end = endOf(state.entries, turnId, stopReason);
        for (const waiter of waiters) waiter.resolve(end);
      }
    };
    const refuse = async (error: string): Promise<void> => {
      const leaf = await store.leaf(sessionId);
      this.emitEntry(
        await store.append(
          sessionId,
          {
            type: 'agent.message',
            parent: leaf,
            turn: turnId,
            parts: [],
            stop: 'refused',
            model: '',
            provider: '',
            error,
          },
          { by, origin },
        ),
      );
      await finish('refused');
    };

    const chosen = this.definitionOf(state);
    if (typeof chosen === 'string') return refuse(chosen);
    const { agent, card } = chosen;
    this.options.budgets.begin(sessionId, agent.agent.budget ?? {});

    const heldBefore = this.prefixes.get(sessionId);
    const first = await this.readable(sessionId, state, agent, card, true);
    if (typeof first === 'string') return refuse(first);
    let held = first;
    const memoryChanged = heldBefore !== undefined && heldBefore.memoryKey !== held.memoryKey;
    const listingChanged = heldBefore !== undefined && heldBefore.listingKey !== held.listingKey;

    const facts = [
      ...this.turnFacts(state, new Date()),
      ...(await this.helperEnds(sessionId, state)),
      ...this.workspaceFacts(sessionId),
    ];
    if (memoryChanged) facts.push('Your memory index changed since your previous turn.');
    if (listingChanged) {
      const waiting = (name: string) =>
        this.options.capabilities.resolve(state.created.app, name)?.state === 'pending';
      facts.push(...bridgeChanges(heldBefore.bridge, held.bridge, waiting));
    }
    let batch: Pending[] | null = null;
    if (resumeTurn === null) {
      this.emitEntry(
        await store.append(
          sessionId,
          {
            type: 'turn.started',
            turn: turnId,
            model: card.id,
            provider: card.provider,
            location: card.location,
            revision: held.revision,
          },
          { by, origin, fsync: true },
        ),
      );
      // The session's summary reads as running from this entry on, for the
      // lists that show a session's state without reading its log.
      this.options.bus.emit({ type: 'session.changed', session: sessionId });
    } else {
      batch = this.openBatch(sessionId, state, turnId, held.tools, signal);
    }

    // Paths read by this turn's calls before their results are durable.
    const turnRead = new Set<string>();
    const scope: TurnScope = {
      turn: turnId,
      origin,
      roots: () => held.roots,
      contextTokens: card.contextTokens,
      hasRead: (path) => state.readPaths.has(pathKey(path)) || turnRead.has(pathKey(path)),
      markRead: (path) => turnRead.add(pathKey(path)),
      cancelled: () =>
        turn.stopWith === 'app_update'
          ? 'cancelled: the app was updated'
          : turn.stopWith === 'app_disabled'
            ? 'cancelled: the app was disabled'
            : 'cancelled by the person',
      chained: (step) => this.chained(sessionId, step),
    };
    this.options.dispatcher.enterTurn(sessionId, scope);
    let stopReason: StopReason = 'end_turn';
    const asked = resultAsked(state, agent.agent) !== undefined;
    let reminded = false;
    let recent: string[] = [];
    let overflows = 0;
    // A fold that failed is not tried again in the same turn: tier 1
    // stays in force and the card stays on screen.
    let foldFailed = false;
    try {
      for (;;) {
        if (batch && batch.length > 0) {
          const outcome = await this.runBatch(sessionId, state, turnId, held.roots, batch, signal);
          batch = null;
          if (outcome === 'cancelled') {
            stopReason = turn.stopWith ?? 'cancelled';
            break;
          }
          if (resultOf(state.entries, turnId)) break;
        }
        batch = null;
        // A reply cut at its length limit ends the turn once its calls
        // are answered: a model that ran out of room is often repeating
        // itself, and another round would run to the limit again.
        if (stopReason === 'length') break;
        if (signal.aborted) {
          stopReason = turn.stopWith ?? 'cancelled';
          break;
        }
        await this.drainSteers(sessionId, turn);
        // Roots granted mid-turn change the prefix for the next round.
        held = await this.hold(sessionId, state, agent, card);
        await this.describeImages(sessionId, state, card, held, signal, null);
        // The history is measured before every model call; past the first
        // threshold old output is cleared, past the second the span that
        // leaves the view is folded, and the view is built again.
        const t = thresholdsOf(card.contextTokens, prefixTokens(held));
        const block = turnBlock(facts);
        const view = () => this.viewOf(sessionId, state, card, held, t, block);
        let built = await view();
        if (built.history >= t.fold && !foldFailed) {
          foldFailed = !(
            await this.compaction.fold(sessionId, state, card, t, signal, {
              history: built.history,
              ...foldFocus(agent.agent),
            })
          ).folded;
          built = await view();
        }
        if (await this.compaction.clearIfDue(sessionId, state, built.path, built.history, t)) {
          built = await view();
        }
        if (signal.aborted) {
          stopReason = turn.stopWith ?? 'cancelled';
          break;
        }
        // The longest reply the request reserves below. A runtime on a
        // machine the person runs is also given it as its limit, so a model
        // that repeats itself stops there; a cloud service keeps its own
        // limit, because the services name that field differently.
        const longest = agent.agent.model.sampling?.maxTokens ?? t.reserve;
        const sampling =
          card.location === 'cloud'
            ? agent.agent.model.sampling
            : { ...agent.agent.model.sampling, maxTokens: longest };
        const request = {
          messages: [{ role: 'system' as const, content: held.prefix.system }, ...built.messages],
          ...(held.prefix.tools.length > 0 && { tools: held.prefix.tools }),
          ...(sampling && { sampling }),
          ...(agent.agent.model.reasoning && { reasoning: agent.agent.model.reasoning }),
        };
        const requestLeafSeq = built.path.at(-1)?.seq ?? 0;

        // The request reserves its input and its longest reply on every
        // limit above it, and one round; a tree that cannot hold it ends
        // the turn here, and one whose room is reserved by another request
        // waits its turn.
        const reservation = await this.options.budgets.reserve(
          sessionId,
          built.history + t.prompt + longest,
          1,
          signal,
        );
        if (typeof reservation === 'string') {
          if (signal.aborted) {
            stopReason = turn.stopWith ?? 'cancelled';
            break;
          }
          this.emitEntry(
            await store.append(
              sessionId,
              {
                type: 'budget.reached',
                parent: await store.leaf(sessionId),
                turn: turnId,
                what: reservation,
              },
              { by, origin },
            ),
          );
          stopReason = 'budget';
          break;
        }
        let outcome: RoundOutcome;
        try {
          outcome = await this.round(sessionId, turnId, card, request, signal);
        } finally {
          this.options.budgets.settle(reservation);
        }
        // A reply cut off because the window filled up is an overflow too.
        const filled =
          outcome.stop === 'length' &&
          outcome.usage !== undefined &&
          !outcome.usage.estimated &&
          outcome.usage.input + outcome.usage.output >= card.contextTokens - FULL_WINDOW_SLACK;
        if ((outcome.overflow || filled) && overflows < OVERFLOW_STEPS) {
          // The runtime's window is smaller than the estimate said: first
          // the clearing keeps only the newest round's output, then a
          // forced fold keeps only the newest round, then the retry.
          overflows += 1;
          if (overflows === 1) await this.compaction.clearAt(sessionId, built.path, 1);
          else
            await this.compaction.fold(sessionId, state, card, t, signal, {
              minimum: true,
              history: built.history,
              ...foldFocus(agent.agent),
            });
          continue;
        }
        this.compaction.measured(sessionId, state, requestLeafSeq, outcome.usage);
        // A tool_call proposal is expanded into calls on the underlying
        // tools before the reply is recorded, so the ladder, the cards and
        // the transcript see the real names.
        const bridgedCalls = held.tools.some((t) => t.definition.name === 'tool_call');
        const expanded = outcome.toolCalls.flatMap((call) => {
          const own = { ...call, id: shortId() };
          if (call.name !== 'tool_call' || !bridgedCalls) {
            // A deferred tool called by its own name is a call through
            // the bridge.
            const deferred =
              bridgedCalls &&
              !held.tools.some((t) => t.definition.name === call.name) &&
              this.options.capabilities.resolve(appId, call.name) !== null;
            return [deferred ? { ...own, deferred: true as const } : own];
          }
          let calls: unknown;
          try {
            calls = (JSON.parse(call.arguments) as { calls?: unknown }).calls;
          } catch {
            return [own];
          }
          if (!Array.isArray(calls) || calls.length === 0) return [own];
          return calls.map((c: { name?: unknown; arguments?: unknown }) => ({
            id: shortId(),
            name: typeof c?.name === 'string' ? c.name : '',
            arguments: JSON.stringify(
              c?.arguments && typeof c.arguments === 'object' ? c.arguments : {},
            ),
            deferred: true as const,
          }));
        });
        const toolCalls = expanded.map((call) => ({
          id: call.id,
          name: call.name,
          arguments: call.arguments,
        }));
        const leaf = await store.leaf(sessionId);
        const parts: AgentPart[] = [];
        if (outcome.reasoning.trim()) parts.push({ kind: 'reasoning', text: outcome.reasoning });
        if (outcome.text) parts.push({ kind: 'text', text: outcome.text });
        this.emitEntry(
          await store.append(
            sessionId,
            {
              type: 'agent.message',
              parent: leaf,
              turn: turnId,
              parts,
              ...(toolCalls.length > 0 && { toolCalls }),
              ...(outcome.usage && { usage: outcome.usage }),
              stop: outcome.stop,
              model: card.id,
              provider: card.provider,
              ...(outcome.error && { error: outcome.error }),
            },
            { by, origin },
          ),
        );
        if (outcome.stop === 'cancelled') {
          stopReason = turn.stopWith ?? 'cancelled';
          break;
        }
        if (outcome.stop === 'error') {
          stopReason = 'error';
          break;
        }
        if (outcome.stop === 'length') stopReason = 'length';
        if (toolCalls.length > 0) {
          // Every prepared call is durable before any runs. A call that
          // repeats an earlier call of the same message is a model loop
          // inside one reply and never runs. A refused call is answered
          // right after it is prepared, so a resumed turn finds its result.
          batch = [];
          const seen = new Set<string>();
          for (const call of expanded) {
            const key = `${call.name}\0${call.arguments}`;
            recent = [...recent.slice(-(LOOP_LIMIT - 1)), key];
            const looping =
              (recent.length >= LOOP_LIMIT &&
                recent.every((k) => k === key) &&
                !COLLECTING.has(call.name)) ||
              seen.has(key);
            seen.add(key);
            let args: Record<string, unknown> = {};
            let parseError: string | null = null;
            try {
              const parsed: unknown = call.arguments.trim() ? JSON.parse(call.arguments) : {};
              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
                args = parsed as Record<string, unknown>;
              else parseError = 'the arguments are not a JSON object';
            } catch {
              parseError = 'the arguments are not valid JSON';
            }
            const invocation = this.invocationOf(sessionId, state, turnId, call.id, signal);
            let tool = held.tools.find((t) => t.definition.name === call.name) ?? null;
            let deferredRefusal: string | null = null;
            if ('deferred' in call) {
              const resolved = this.options.dispatcher.resolve(invocation, call.name);
              if (typeof resolved === 'string') deferredRefusal = resolved;
              else tool = resolved;
            }
            const context = contextOf(invocation, [...invocation.chain, ...(tool?.chain ?? [])]);
            this.emitEntry(
              await store.append(
                sessionId,
                {
                  type: 'call.prepared',
                  callId: call.id,
                  turn: turnId,
                  name: call.name,
                  arguments: call.arguments,
                  context,
                  ...(tool?.capability && { pin: tool.capability.pin }),
                  ...(tool?.label && { label: tool.label }),
                },
                { by, origin, fsync: true },
              ),
            );
            const refusal = looping
              ? `refused: the same call ${LOOP_LIMIT} times in a row`
              : parseError
                ? `refused: ${parseError}`
                : deferredRefusal
                  ? deferredRefusal
                  : !tool
                    ? `refused: there is no tool named "${call.name}"`
                    : null;
            if (refusal) {
              await this.options.dispatcher.settle(invocation, failed(refusal));
              continue;
            }
            batch.push({
              callId: call.id,
              name: call.name,
              arguments: call.arguments,
              args,
              tool,
              ...('deferred' in call && { deferred: true as const }),
            });
          }
          continue;
        }
        recent = [];
        if (signal.aborted) break;
        // A session asked for a result is reminded once to answer it with
        // finish; a second end without it has none, and a reply cut at its
        // length ends the turn unreminded.
        if (turn.queue.length === 0 && asked && !resultOf(state.entries, turnId)) {
          if (reminded) {
            stopReason = 'no_result';
            break;
          }
          if (stopReason === 'length') break;
          reminded = true;
          turn.queue.push({
            parts: [{ kind: 'text', text: 'Call finish now with your result.' }],
            by,
            origin: 'steer',
          });
          continue;
        }
        if (turn.queue.length === 0) break;
      }
    } catch (e) {
      if (e instanceof TurnInterrupted) {
        stopReason = 'interrupted';
      } else {
        stopReason = 'error';
        await log.write(
          'turn',
          'error',
          `${sessionId}: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    } finally {
      this.options.dispatcher.leaveTurn(sessionId);
    }
    await finish(stopReason);
  }

  /** A call of a turn as the dispatcher runs it: a root of the
   *  conversation, at its app's level. */
  private invocationOf(
    sessionId: string,
    state: Loaded,
    turnId: string,
    callId: string,
    signal: AbortSignal,
  ): Invocation {
    const app = state.created.app;
    return {
      id: callId,
      under: null,
      app,
      caller: app,
      chain: [{ kind: 'app', id: app }],
      depth: 0,
      origin: 'agent',
      session: { id: sessionId, turn: turnId, authoritySession: state.created.authoritySession },
      signal,
    };
  }

  /** The root calls of a resumed turn that still need a result, with the
   *  ask the log holds open for each; a call through the bridge is looked
   *  up in the catalogue as it is now. */
  private openBatch(
    sessionId: string,
    state: Loaded,
    turnId: string,
    tools: CoreTool[],
    signal: AbortSignal,
  ): Pending[] {
    const results = new Set<string>();
    const asks = new Map<string, Ask>();
    for (const entry of state.entries) {
      if (entry.type === 'tool.result' && entry.turn === turnId) results.add(entry.callId);
      if (entry.type === 'ask.opened' && entry.ask.turn === turnId && entry.ask.callId)
        asks.set(entry.ask.callId, entry.ask);
      if (entry.type === 'ask.closed') {
        for (const [callId, ask] of asks) if (ask.id === entry.ask) asks.delete(callId);
      }
    }
    const bridged = tools.some((t) => t.definition.name === 'tool_call');
    const batch: Pending[] = [];
    for (const entry of state.entries) {
      if (entry.type !== 'call.prepared' || entry.turn !== turnId || entry.under !== undefined)
        continue;
      if (results.has(entry.callId)) continue;
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(entry.arguments) as Record<string, unknown>;
      } catch {
        args = {};
      }
      const ask = asks.get(entry.callId);
      const own = tools.find((t) => t.definition.name === entry.name) ?? null;
      const invocation = this.invocationOf(sessionId, state, turnId, entry.callId, signal);
      const found =
        own || !bridged ? null : this.options.dispatcher.resolve(invocation, entry.name);
      batch.push({
        callId: entry.callId,
        name: entry.name,
        arguments: entry.arguments,
        args,
        tool: own ?? (found && typeof found !== 'string' ? found : null),
        ...(typeof found === 'string' && { refusal: found }),
        ...(found !== null && { deferred: true as const }),
        ...(ask && { ask }),
      });
    }
    return batch;
  }

  /** Runs one batch: the readers together, the writers one at a time in
   *  call order, all of them one at a time when a writer's path is one
   *  another call touches. Answers `cancelled` when the turn was aborted
   *  before every call settled. */
  private async runBatch(
    sessionId: string,
    state: Loaded,
    turnId: string,
    roots: SessionRoot[],
    batch: Pending[],
    signal: AbortSignal,
  ): Promise<'settled' | 'cancelled'> {
    const targetOf = (call: Pending): string | null => {
      if (!call.tool) return null;
      try {
        const target = call.tool.target(call.args, roots);
        if (!target || typeof target === 'string') return null;
        return pathKey('outside' in target ? target.outside : target.path);
      } catch {
        // Arguments the tool refuses name no path; the ladder answers them.
        return null;
      }
    };
    const paths = batch.map(targetOf);
    const isWriter = (call: Pending) =>
      call.tool === null || call.tool.mutating || call.tool.outbound;
    const conflicts = batch.some(
      (call, i) =>
        isWriter(call) && paths[i] !== null && paths.some((p, k) => k !== i && p === paths[i]),
    );
    const settle = (call: Pending) => this.runCall(sessionId, state, turnId, call, signal);
    if (conflicts) {
      for (const call of batch) await settle(call);
      return signal.aborted ? 'cancelled' : 'settled';
    }
    // Reads next to each other run together; a writer waits for the calls
    // before it, and the calls after it wait for the writer.
    let readers: Pending[] = [];
    for (const call of batch) {
      if (!isWriter(call)) {
        readers.push(call);
        continue;
      }
      await Promise.all(readers.map(settle));
      readers = [];
      await settle(call);
    }
    await Promise.all(readers.map(settle));
    return signal.aborted ? 'cancelled' : 'settled';
  }

  /** One call of the batch through the dispatcher. A call through the
   *  bridge is looked up again, so a connector that reconnected or an app
   *  enabled since the call was prepared counts, and the dispatcher checks
   *  it against the schema as it is now. A call whose executor ended
   *  without an answer ends the turn. */
  private async runCall(
    sessionId: string,
    state: Loaded,
    turnId: string,
    call: Pending,
    signal: AbortSignal,
  ): Promise<void> {
    const { dispatcher } = this.options;
    const invocation = this.invocationOf(sessionId, state, turnId, call.callId, signal);
    if (signal.aborted) {
      await dispatcher.settle(invocation, skipped());
      return;
    }
    if (call.refusal || !call.tool) {
      await dispatcher.settle(invocation, failed(call.refusal ?? 'refused'));
      return;
    }
    let tool = call.tool;
    if (call.deferred) {
      const now = dispatcher.resolve(invocation, call.name);
      if (typeof now === 'string') {
        await dispatcher.settle(invocation, failed(now));
        return;
      }
      tool = now;
    }
    const settled = await dispatcher.call(invocation, tool, call.args, call.arguments, call.ask);
    if (settled.outcome === 'unknown') throw new TurnInterrupted();
  }

  /** Appends the queued messages as tree entries before a model call; the
   *  person's own is a steer, and any other keeps its origin. */
  private async drainSteers(sessionId: string, turn: ActiveTurn): Promise<void> {
    for (const message of turn.queue.splice(0)) {
      await this.appendMessage(
        sessionId,
        message,
        message.origin === 'user' ? 'steer' : message.origin,
      );
    }
  }

  /** Folds everything before the newest round now, on a person's
   *  request, with an optional focus for the summariser; `turn-running`
   *  while a turn runs. */
  async compact(
    sessionId: string,
    focus: string | undefined,
    signal: AbortSignal,
  ): Promise<CompactResult | 'turn-running'> {
    const state = await this.options.store.open(sessionId);
    if (!state) return { folded: false, reason: `no session ${sessionId}` };
    if (this.active.has(sessionId)) return 'turn-running';
    const definition = this.definitionOf(state);
    if (typeof definition === 'string') return { folded: false, reason: definition };
    const { agent, card } = definition;
    const held = await this.readable(sessionId, state, agent, card, false);
    if (typeof held === 'string') return { folded: false, reason: held };
    const t = thresholdsOf(card.contextTokens, prefixTokens(held));
    const { history } = await this.viewOf(sessionId, state, card, held, t, '');
    return this.compaction.fold(sessionId, state, card, t, signal, {
      minimum: true,
      history,
      ...foldFocus(agent.agent, focus),
    });
  }

  /** One reviewer turn on the utility role. In a session its leaf path is
   *  the transcript and the role is the session's own card when no
   *  utility model is set; outside any conversation the act alone is
   *  reviewed, on the app's utility role. */
  async review(app: string, sessionId: string | null, action: string, signal: AbortSignal) {
    const { models, store, apps, log } = this.options;
    let card: ResolvedCard;
    let entries: Entry[] = [];
    if (sessionId === null) {
      const choice = models.choose('utility', { app });
      if (typeof choice === 'string') throw new Error(choice);
      card = choice.card as ResolvedCard;
    } else {
      const state = await store.open(sessionId);
      if (!state) throw new Error(`no session ${sessionId}`);
      card = utilityCard(apps, models, state);
      // A child's model never sees the person's words; the reviewer reads
      // them from the root of the tree.
      entries = await store.leafPath(state.created.authoritySession);
    }
    return reviewAction({
      app,
      action,
      entries,
      model: card.id,
      complete: (request, s) => models.complete(card, request, s),
      log: (message) => void log.write('review', 'warn', message),
      signal,
    });
  }

  /**
   * One model call with its retries. A transient failure before any
   * token and an empty reply are each retried up to three times with
   * backoff; after that the round ends visibly. Streamed text is
   * snapshotted as it grows and kept on a cancel or an error.
   */
  private async round(
    sessionId: string,
    turnId: string,
    card: ResolvedCard,
    request: Parameters<ModelRegistry['complete']>[1],
    signal: AbortSignal,
  ): Promise<RoundOutcome> {
    const { store, models, bus } = this.options;
    let transientRetries = 0;
    let emptyRetries = 0;
    for (;;) {
      const partId = shortId();
      let text = '';
      let reasoning = '';
      let writtenAt = 0;
      let writtenLen = 0;
      const snapshot = async () => {
        if (!text) return;
        const due =
          Date.now() - writtenAt >= PART_SNAPSHOT_MS ||
          text.length - writtenLen >= PART_SNAPSHOT_CHARS;
        if (!due) return;
        writtenAt = Date.now();
        writtenLen = text.length;
        this.emitEntry(
          await store.append(
            sessionId,
            { type: 'agent.part', turn: turnId, partId, text },
            { by: { kind: 'core' }, origin: 'user' },
          ),
        );
      };
      let usage: Usage | undefined;
      let toolCalls: ToolCall[] = [];
      let stop: 'end_turn' | 'length' | 'tool_calls' = 'end_turn';
      const reading = ({ processed, total, cache }: PromptProgress) => {
        if (total - cache < READ_SHOWN_FROM) return;
        bus.emit({
          type: 'prompt.progress',
          session: sessionId,
          turn: turnId,
          processed: processed - cache,
          total: total - cache,
        });
      };
      try {
        for await (const delta of models.complete(card, request, signal, reading)) {
          if ('done' in delta) {
            usage = delta.usage;
            toolCalls = delta.toolCalls ?? [];
            stop =
              delta.stop === 'length'
                ? 'length'
                : delta.stop === 'tool_calls'
                  ? 'tool_calls'
                  : 'end_turn';
            break;
          }
          if (delta.reasoning) {
            reasoning += delta.text;
            bus.emit({
              type: 'text.delta',
              session: sessionId,
              turn: turnId,
              partId,
              delta: delta.text,
              reasoning: true,
            });
            continue;
          }
          text += delta.text;
          bus.emit({
            type: 'text.delta',
            session: sessionId,
            turn: turnId,
            partId,
            delta: delta.text,
          });
          await snapshot();
        }
      } catch (e) {
        if (signal.aborted) return { text, reasoning, toolCalls: [], stop: 'cancelled' };
        const error = e instanceof ModelError ? e : null;
        if (error?.transient && !text && transientRetries < MAX_RETRIES) {
          await this.backoff(transientRetries++, signal);
          if (signal.aborted) return { text, reasoning, toolCalls: [], stop: 'cancelled' };
          continue;
        }
        return {
          text,
          reasoning,
          toolCalls: [],
          stop: 'error',
          error: e instanceof Error ? e.message : String(e),
          ...(error?.code === 'context_overflow' && { overflow: true as const }),
        };
      }
      // Reasoning alone answers the person nothing; a reply cut at its
      // limit is not tried again, because it would run to the limit again.
      if (!text && toolCalls.length === 0 && stop !== 'length') {
        if (emptyRetries < MAX_RETRIES) {
          await this.backoff(emptyRetries++, signal);
          if (signal.aborted) return { text, reasoning, toolCalls: [], stop: 'cancelled' };
          continue;
        }
        return {
          text,
          reasoning,
          toolCalls: [],
          ...(usage && { usage }),
          stop: 'error',
          error: 'the model answered nothing four times in a row',
        };
      }
      return {
        text,
        reasoning,
        toolCalls: toolCalls.filter((c) => c.name),
        ...(usage && { usage }),
        stop:
          stop === 'length'
            ? 'length'
            : toolCalls.length > 0
              ? 'tool_calls'
              : stop === 'tool_calls'
                ? 'end_turn'
                : stop,
      };
    }
  }

  private async backoff(attempt: number, signal: AbortSignal): Promise<void> {
    const base = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)]!;
    const wait = base + Math.floor(Math.random() * base * 0.5);
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, wait);
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });
  }
}

/** How the model reads pictures on this card, the fold's summary, and
 *  the roots and skills the named files and skills resolve in. */
function viewOptions(
  state: Loaded,
  card: ResolvedCard,
  projection: Projection,
  held: HeldPrefix,
): ViewOptions {
  return {
    vision: card.vision === true,
    descriptions: state.descriptions,
    summary: projection.summary,
    roots: held.roots,
    skills: held.skills,
  };
}

/** What the prefix costs the window: every layer and every schema. */
function prefixTokens(held: HeldPrefix): number {
  return (
    held.prefix.layers.reduce((sum, l) => sum + l.tokens, 0) +
    held.prefix.toolCosts.reduce((sum, t) => sum + t.tokens, 0)
  );
}

/** The pictures a person's message, the context a view attached to it, or
 *  a tool's result carries. */
function picturesOf(entry: Entry): { asset: string; mediaType: string; name: string }[] {
  const parts =
    entry.type === 'user.message'
      ? entry.parts.map((p) => (p.kind === 'context' ? p.content : p))
      : entry.type === 'tool.result'
        ? entry.content
        : [];
  return parts.flatMap((p) =>
    p.kind === 'asset' && isImage(p.mediaType)
      ? [{ asset: p.asset, mediaType: p.mediaType, name: p.name ?? p.asset }]
      : [],
  );
}

/** The tools a session's searches found, from the `tool_search` answers
 *  in its log, each once, in the order found. */
function foundTools(entries: Entry[]): string[] {
  const searches = new Set<string>();
  const found = new Set<string>();
  for (const entry of entries) {
    if (entry.type === 'call.prepared' && entry.name === 'tool_search') searches.add(entry.callId);
    if (entry.type !== 'tool.result' || !searches.has(entry.callId)) continue;
    const names = entry.structured?.found;
    if (Array.isArray(names)) {
      for (const name of names) if (typeof name === 'string') found.add(name);
    }
  }
  return [...found];
}

/** How a turn ended, with the newest reply's text and the result the
 *  turn answered. */
function endOf(entries: Entry[], turn: string, stopReason: StopReason): TurnEnd {
  const result = resultOf(entries, turn);
  return { turn, stopReason, text: lastReply(entries), ...(result && { result }) };
}

/** The text of the newest reply in a session's entries. */
function lastReply(entries: Entry[]): string {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i]!;
    if (entry.type === 'agent.message') return replyText(entry.parts);
  }
  return '';
}
