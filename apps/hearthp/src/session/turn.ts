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
 * time. Three calls in a row with one name and one
 * set of arguments are refused. A turn the log holds open after a restart
 * resumes at its batch when every dispatched call has a result.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type {
  AgentDefinition,
  AgentPart,
  Ask,
  CallContext,
  CapabilityEntry,
  CompactResult,
  Content,
  Entry,
  HarnessView,
  Origin,
  PrincipalRef,
  SessionRoot,
  ProjectRecord,
  SkillRow,
  StopReason,
  ToolCall,
  UserPart,
  Usage,
} from '@hearthscale/contract';
import type { LocalLog } from '../boot/log.ts';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { HostLost, type HostSupervisor } from '../apps/hosts.ts';
import { ExecutorLost } from '../surface/surface.ts';
import { appTools } from '../apps/tools.ts';
import type { Ladder } from '../consent/ladder.ts';
import { reviewAction } from '../consent/reviewer.ts';
import type { Fence } from '../env/fence.ts';
import type { Jobs } from '../models/jobs.ts';
import type { Budgets } from './budget.ts';
import type { ModelRegistry, ResolvedCard } from '../models/registry.ts';
import { ModelError } from '../models/openai.ts';
import {
  DESCRIPTION_MIN_TOKENS,
  DESCRIPTION_SHARE,
  describeImage,
  isImage,
} from '../models/vision.ts';
import { ToolFailure } from '../tools/bash.ts';
import { coreTools } from '../tools/index.ts';
import { memoryTool } from '../tools/memory.ts';
import type { CoreTool, ToolRun } from '../tools/types.ts';
import type { AssetStore } from './assets.ts';
import { EventBus } from './bus.ts';
import { Compaction, thresholdsOf, type Projection } from './compaction.ts';
import { buildPrefix, dateFact, turnBlock, type Prefix } from './prompt.ts';
import { projectRoot, rootWords, type Roots } from './roots.ts';
import type { Memory } from './memory.ts';
import { mergeSkills, scanSkills, skillRoots, skillsIndex, type SkillSwitches } from './skills.ts';
import type { ProjectStore } from '../projects/projects.ts';
import type { Readers } from '../readers/readers.ts';
import type { Capabilities } from '../capabilities/index.ts';
import { callRefusal, deferredTool, type CallDeps } from '../capabilities/call.ts';
import type { Callable } from '../capabilities/index.ts';
import { schemaProblem } from '../capabilities/schema.ts';
import { shortId } from './store/ids.ts';
import { filedProject, pathKey, type Loaded, type SessionStore } from './store/store.ts';
import { messagesOf, type ViewOptions } from './view.ts';

/** How often and how much streamed text accrues before a durable
 *  `agent.part` snapshot is written. */
const PART_SNAPSHOT_MS = 2000;
const PART_SNAPSHOT_CHARS = 512;

/** The backoff before a retried request, with jitter added. */
const BACKOFF_MS = [1000, 2000, 4000];
const MAX_RETRIES = 3;

/** The same call this many times in a row is refused. */
const LOOP_LIMIT = 3;

interface Queued {
  parts: UserPart[];
  by: PrincipalRef;
}

interface ActiveTurn {
  app: string;
  /** The turn's id once its body has minted it. */
  id: string;
  controller: AbortController;
  queue: Queued[];
  done: Promise<void>;
  /** The reason an abort from outside the conversation ends the turn
   *  with: an app update or a disable, instead of a cancel. */
  stopWith: StopReason | null;
}

/** What a turn ended with, for a waiter. */
export interface TurnEnd {
  turn: string;
  stopReason: StopReason;
  /** The last reply's text. */
  text: string;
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
  ladder: Ladder;
  roots: Roots;
  assets: AssetStore;
  fence: Fence | null;
  denyRead: string[];
  /** `<data>/prompt`, the person's prompt files. */
  personPromptDir: string;
  /** `<data>/skills`, the person's own skills. */
  personSkillsDir: string;
  skillSwitches: SkillSwitches;
  projects: ProjectStore;
  memory: Memory;
  readers: Readers;
  capabilities: Capabilities;
  calls: CallDeps;
  /** This daemon's boot, named as the executor of every call it runs. */
  instanceId: string;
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
  /** How many deferred tools the listing counts. */
  deferredCount: number;
  /** The bridge tools the app could call when the prefix was built. */
  bridge: Callable[];
  prefix: Prefix;
  tools: CoreTool[];
  roots: SessionRoot[];
  /** The skills the agent carried when the prefix was built. */
  skills: SkillRow[];
}

/** What changed among the bridge tools since the previous turn, one line
 *  per source: what became callable with its signatures, and what can no
 *  longer be called; one plain line for a change of the listing alone. */
function bridgeChanges(before: Callable[], now: Callable[]): string[] {
  const gained = now.filter((t) => !before.some((b) => b.name === t.name));
  const lost = before.filter((t) => !now.some((n) => n.name === t.name));
  const lines: string[] = [];
  for (const source of new Set(gained.map((t) => t.source))) {
    const tools = gained.filter((t) => t.source === source);
    lines.push(
      `${tools[0]!.sourceName} is now ${tools[0]!.connector ? 'attached' : 'enabled'}: ${tools.map((t) => t.signature).join(', ')}`,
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
  /** Why the call never runs: no such tool, arguments that do not parse,
   *  or the same call too many times in a row. */
  refusal?: string;
  /** The ask the log holds open for the call, on a resumed turn. */
  ask?: Ask;
  /** The catalogue entry a call through the bridge runs on. */
  deferred?: CapabilityEntry;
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
  private readonly waiters = new Map<string, Set<(end: TurnEnd) => void>>();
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
      running.queue.push({ parts: message.parts, by: message.by });
      return 'queued';
    }
    const { store } = this.options;
    const state = await store.open(sessionId);
    if (!state) throw new Error(`no session ${sessionId}`);
    const entry = await store.append(
      sessionId,
      { type: 'user.message', parent: state.leaf, parts: message.parts },
      { by: message.by, origin: message.origin, fsync: true },
    );
    this.emitEntry(entry);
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

  private start(sessionId: string, app: string, body: (turn: ActiveTurn) => Promise<void>): void {
    const controller = new AbortController();
    const turn: ActiveTurn = {
      app,
      id: '',
      controller,
      queue: [],
      done: Promise.resolve(),
      stopWith: null,
    };
    this.active.set(sessionId, turn);
    turn.done = body(turn).finally(() => {
      this.active.delete(sessionId);
      this.options.bus.emit({ type: 'session.changed', session: sessionId });
    });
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
      ending.push(turn.done.catch(() => {}));
    }
    await Promise.all(ending);
  }

  /** Resolves when the session's running turn ends; a session with no
   *  running turn answers its last turn at once. */
  async wait(sessionId: string): Promise<TurnEnd> {
    if (!this.active.has(sessionId)) {
      const state = await this.options.store.open(sessionId);
      if (!state?.lastTurn) throw new Error('this session has not run a turn');
      return {
        turn: state.lastTurn.id,
        stopReason: state.lastTurn.stopReason,
        text: lastReply(state.entries),
      };
    }
    return new Promise<TurnEnd>((resolve) => {
      const set = this.waiters.get(sessionId) ?? new Set();
      set.add(resolve);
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

  /** Aborts a session's turn and waits for it to stop writing, so a
   *  delete that follows never races an append into the store. */
  async stop(sessionId: string): Promise<void> {
    const turn = this.active.get(sessionId);
    if (!turn) return;
    turn.controller.abort();
    await turn.done.catch(() => {});
  }

  /** Waits for the running turns, or for the bound, whichever comes
   *  first; answers how many are still running. */
  /** A turn waiting on a card is left as it is at shutdown: the log holds
   *  the open card, and the next boot restores it with its id. */
  private parked(sessionId: string): boolean {
    return this.options.store.summary(sessionId)?.status === 'requires_action';
  }

  async drain(ms: number): Promise<number> {
    const running = [...this.active].filter(([id]) => !this.parked(id));
    if (running.length === 0) return 0;
    await Promise.race([
      Promise.all(running.map(([, t]) => t.done.catch(() => {}))),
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
        return turn.done.catch(() => {});
      }),
    );
  }

  /** The prompt a session sends next, for the harness view. */
  async harness(sessionId: string): Promise<HarnessView | string> {
    const state = await this.options.store.open(sessionId);
    if (!state) return `no session ${sessionId}`;
    const agent = this.options.apps.agentOf(state.created.app, state.created.agent);
    if (typeof agent === 'string') return agent;
    const card = this.options.models.resolve(state.created.app, agent.agent, state.model);
    if (typeof card === 'string') return card;
    const held = await this.readable(sessionId, state, agent, card, false);
    if (typeof held === 'string') return held;
    const facts = this.turnFacts(state, new Date());
    const block = turnBlock(facts);
    const t = thresholdsOf(card.contextTokens, prefixTokens(held));
    const projection = this.compaction.project(
      state.fold,
      state.cleared,
      await this.options.store.leafPath(sessionId),
      t.usable,
    );
    const messages = messagesOf(projection.path, block, viewOptions(state, card, projection, held));
    const history = this.compaction.estimate(sessionId, state, projection, messages, t.prompt);
    return {
      model: card.id,
      contextTokens: card.contextTokens,
      ...(card.slots !== undefined && { slots: card.slots }),
      layers: held.prefix.layers,
      tools: held.prefix.toolCosts,
      deferred: {
        tokens: held.prefix.layers.find((l) => l.name === 'deferred')?.tokens ?? 0,
        eager: held.prefix.toolCosts.length,
        deferred: held.deferredCount,
        loaded: this.options.capabilities.loaded(sessionId),
      },
      turnBlock: block,
      prefixHash: held.prefix.hash,
      estimate: {
        prompt: t.prompt,
        history,
        usable: t.usable,
        reserve: t.reserve,
        tier1: t.tier1,
        fold: t.fold,
      },
      spent: { ...state.spent, reserved: this.options.budgets.reservedOf(sessionId) },
      roots: held.roots,
    };
  }

  private emitEntry(entry: Entry): void {
    this.options.bus.emit({ type: 'entry', entry });
  }

  /**
   * Describes the pictures on the leaf path that have no description
   * yet, or the one picture named again, and records each as an
   * `asset.described` entry. A message's pictures share a quarter of the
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
    for (const entry of path) {
      if (entry.type !== 'user.message') continue;
      const images = entry.parts.filter(
        (p): p is Extract<UserPart, { kind: 'asset' }> =>
          p.kind === 'asset' && isImage(p.mediaType),
      );
      const wanted = images.filter((p) =>
        again === null ? !state.descriptions.has(p.asset) : p.asset === again,
      );
      if (wanted.length === 0) continue;
      const maxTokens = Math.floor((usable * DESCRIPTION_SHARE) / images.length);
      for (const image of wanted) {
        if (signal.aborted) return;
        const target = models.visionTarget();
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
    const { store, apps, models } = this.options;
    const state = await store.open(sessionId);
    if (!state) throw new Error(`no session ${sessionId}`);
    if (this.active.has(sessionId)) throw new Error('turn-running');
    const agent = apps.agentOf(state.created.app, state.created.agent);
    if (typeof agent === 'string') throw new Error(agent);
    const card = models.resolve(state.created.app, agent.agent, state.model);
    if (typeof card === 'string') throw new Error(card);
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
   *  person's own where the name is still free. */
  async skillsOf(app: string, agent: AgentDefinition): Promise<SkillRow[]> {
    const dir = this.options.apps.dir(app);
    const on = (rows: SkillRow[]) =>
      rows.map((row) => this.options.skillSwitches.mark(row)).filter((row) => row.enabled);
    const lists: SkillRow[][] = [];
    for (const folder of agent.skills ?? []) {
      if (dir) lists.push(on(await scanSkills(join(dir, folder), { source: 'app', app })));
    }
    lists.push(on(await scanSkills(this.options.personSkillsDir, { source: 'user' })));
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
    agent: { agent: AgentDefinition; version: string; revision: string },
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
    agent: { agent: AgentDefinition; version: string; revision: string },
    card: ResolvedCard,
    keep = true,
  ): Promise<HeldPrefix> {
    const skills = await this.skillsOf(state.created.app, agent.agent);
    const roots = await this.rootsOf(state, agent.agent, skills);
    const project = await this.projectText(state);
    const memoryRoot = roots.find((r) => r.kind === 'memory');
    const memory = memoryRoot ? ((await this.options.memory.index(memoryRoot.path)) ?? '') : '';
    const memoryKey = createHash('sha256').update(memory).digest('hex');
    const names = agent.agent.tools ?? [];
    // The listing exists only for an agent that names the bridge.
    const bridged = names.includes('tool_search');
    const listing = bridged
      ? this.options.capabilities.listing(state.created.app, card.contextTokens)
      : { text: '', count: 0 };
    const bridge = bridged ? this.options.capabilities.callable(state.created.app) : [];
    const listingKey = createHash('sha256').update(listing.text).digest('hex');
    const manifest = this.options.apps.manifest(state.created.app);
    const tools = [
      ...(memoryRoot?.mode === 'read-write' ? [memoryTool] : []),
      ...coreTools(names, {
        fence: this.options.fence,
        jobs: this.options.jobs,
        models: this.options.models,
        children: {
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
      }),
      ...(manifest
        ? appTools(state.created.app, manifest, this.options.hosts).filter((t) =>
            names.includes(t.definition.name),
          )
        : []),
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
      deferred: listing.text,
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
      deferredCount: listing.count,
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

  private async run(
    sessionId: string,
    turn: ActiveTurn,
    origin: Origin,
    resumeTurn: string | null,
  ): Promise<void> {
    const { store, models, apps, log } = this.options;
    const by: PrincipalRef = { kind: 'core' };
    const signal = turn.controller.signal;
    const turnId = resumeTurn ?? shortId();
    turn.id = turnId;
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
        const end: TurnEnd = { turn: turnId, stopReason, text: lastReply(state.entries) };
        for (const resolve of waiters) resolve(end);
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

    const agent = apps.agentOf(appId, state.created.agent);
    if (typeof agent === 'string') return refuse(agent);
    const card = models.resolve(appId, agent.agent, state.model);
    if (typeof card === 'string') return refuse(card);

    // The definition the turn runs under is recorded before the turn that
    // uses it, so a fold or a restart rebuilds the same prefix.
    const heldBefore = this.prefixes.get(sessionId);
    const first = await this.readable(sessionId, state, agent, card, true);
    if (typeof first === 'string') return refuse(first);
    let held = first;
    const memoryChanged = heldBefore !== undefined && heldBefore.memoryKey !== held.memoryKey;
    const listingChanged = heldBefore !== undefined && heldBefore.listingKey !== held.listingKey;
    const definition = state.definition;
    if (
      !definition ||
      definition.revision !== held.revision ||
      definition.model !== held.model ||
      definition.contextTokens !== held.contextTokens
    ) {
      this.emitEntry(
        await store.append(
          sessionId,
          {
            type: 'session.definition',
            appVersion: agent.version,
            agent: state.created.agent,
            revision: held.revision,
            model: card.id,
            contextTokens: card.contextTokens,
          },
          { by, origin },
        ),
      );
    }

    const facts = this.turnFacts(state, new Date());
    if (memoryChanged) facts.push('Your memory index changed since your previous turn.');
    if (listingChanged) facts.push(...bridgeChanges(heldBefore.bridge, held.bridge));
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
      batch = this.openBatch(state, turnId, held.tools);
    }

    // Paths read by this turn's calls before their results are durable.
    const turnRead = new Set<string>();
    let stopReason: StopReason = 'end_turn';
    let recent: string[] = [];
    let overflows = 0;
    // A fold that failed is not tried again in the same turn: tier 1
    // stays in force and the card stays on screen.
    let foldFailed = false;
    try {
      for (;;) {
        if (batch && batch.length > 0) {
          const outcome = await this.runBatch(
            sessionId,
            turn,
            appId,
            state,
            held,
            batch,
            turnRead,
            origin,
            signal,
          );
          batch = null;
          if (outcome === 'cancelled') {
            stopReason = turn.stopWith ?? 'cancelled';
            break;
          }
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
        const view = async () => {
          const path = await store.leafPath(sessionId);
          const projection = this.compaction.project(state.fold, state.cleared, path, t.usable);
          const messages = messagesOf(
            projection.path,
            block,
            viewOptions(state, card, projection, held),
          );
          const history = this.compaction.estimate(
            sessionId,
            state,
            projection,
            messages,
            t.prompt,
          );
          return { path, messages, history };
        };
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
          // inside one reply and never runs.
          batch = [];
          const seen = new Set<string>();
          for (const call of expanded) {
            const key = `${call.name}\0${call.arguments}`;
            recent = [...recent.slice(-(LOOP_LIMIT - 1)), key];
            const looping =
              (recent.length >= LOOP_LIMIT && recent.every((k) => k === key)) || seen.has(key);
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
            const context: CallContext = {
              principal: { kind: 'app', id: appId },
              origin: 'agent',
              chain: [{ kind: 'app', id: appId }],
              session: sessionId,
              turn: turnId,
              call: call.id,
              authoritySession: state.created.authoritySession,
            };
            let tool = held.tools.find((t) => t.definition.name === call.name) ?? null;
            let deferred: CapabilityEntry | null = null;
            let deferredRefusal: string | null = null;
            if ('deferred' in call) {
              deferred = this.options.capabilities.resolve(appId, call.name);
              if (!deferred) {
                deferredRefusal = `refused: there is no tool named "${call.name}"; find it with tool_search`;
              } else tool = deferredTool(this.options.calls, deferred, appId);
            }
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
                  ...(deferred?.pin && { pin: deferred.pin }),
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
            batch.push({
              callId: call.id,
              name: call.name,
              arguments: call.arguments,
              args,
              tool,
              ...(refusal && { refusal }),
              ...(deferred && { deferred }),
            });
          }
          continue;
        }
        recent = [];
        if (signal.aborted || turn.queue.length === 0) break;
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
    }
    await finish(stopReason);
  }

  /** The calls of a resumed turn that still need a result, with the ask
   *  the log holds open for each. */
  private openBatch(state: Loaded, turnId: string, tools: CoreTool[]): Pending[] {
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
    const batch: Pending[] = [];
    for (const entry of state.entries) {
      if (entry.type !== 'call.prepared' || entry.turn !== turnId || results.has(entry.callId))
        continue;
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(entry.arguments) as Record<string, unknown>;
      } catch {
        args = {};
      }
      const ask = asks.get(entry.callId);
      batch.push({
        callId: entry.callId,
        name: entry.name,
        arguments: entry.arguments,
        args,
        tool: tools.find((t) => t.definition.name === entry.name) ?? null,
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
    turn: ActiveTurn,
    appId: string,
    state: Loaded,
    held: HeldPrefix,
    batch: Pending[],
    turnRead: Set<string>,
    origin: Origin,
    signal: AbortSignal,
  ): Promise<'settled' | 'cancelled'> {
    const roots = held.roots;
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
    const settle = (call: Pending) =>
      this.runCall(sessionId, turn, appId, state, roots, call, turnRead, origin, signal);
    if (conflicts) {
      for (const call of batch) await settle(call);
      return signal.aborted ? 'cancelled' : 'settled';
    }
    // A describe is a barrier: the calls after it in the message wait
    // for it, so a schema loaded and a call on it in one message run in
    // that order.
    const groups: Pending[][] = [[]];
    for (const call of batch) {
      groups.at(-1)!.push(call);
      if (call.name === 'tool_describe') groups.push([]);
    }
    // Reads next to each other run together; a writer waits for the calls
    // before it, and the calls after it wait for the writer.
    for (const group of groups) {
      let readers: Pending[] = [];
      for (const call of group) {
        if (!isWriter(call)) {
          readers.push(call);
          continue;
        }
        await Promise.all(readers.map(settle));
        readers = [];
        await settle(call);
      }
      await Promise.all(readers.map(settle));
    }
    return signal.aborted ? 'cancelled' : 'settled';
  }

  /** One call: the ladder, the decision entry, the dispatch, the body and
   *  its result, each durable before the next step. */
  private async runCall(
    sessionId: string,
    turn: ActiveTurn,
    appId: string,
    state: Loaded,
    roots: SessionRoot[],
    call: Pending,
    turnRead: Set<string>,
    origin: Origin,
    signal: AbortSignal,
  ): Promise<void> {
    const { store, ladder } = this.options;
    const by: PrincipalRef = { kind: 'core' };
    const turnId = turn.id;
    const result = (
      content: Content[],
      isError: boolean,
      outcome: Extract<Entry, { type: 'tool.result' }>['outcome'],
      extra: {
        wrote?: string[];
        read?: string[];
        usage?: Usage | null;
        view?: { app: string; id: string };
      } = {},
    ) =>
      this.chained(sessionId, async () => {
        this.emitEntry(
          await store.append(
            sessionId,
            {
              type: 'tool.result',
              parent: await store.leaf(sessionId),
              turn: turnId,
              callId: call.callId,
              content,
              isError,
              outcome,
              ...(extra.view && { view: extra.view }),
              ...(extra.wrote?.length && { wrote: extra.wrote }),
              ...(extra.read?.length && { read: extra.read }),
              ...(extra.usage && { usage: extra.usage }),
            },
            { by, origin, fsync: true },
          ),
        );
      });
    if (signal.aborted)
      return result([{ kind: 'text', text: 'skipped: interrupted' }], true, 'skipped');
    const cancelled =
      turn.stopWith === 'app_update'
        ? 'cancelled: the app was updated'
        : turn.stopWith === 'app_disabled'
          ? 'cancelled: the app was disabled'
          : 'cancelled by the person';
    if (call.refusal || !call.tool) {
      return result([{ kind: 'text', text: call.refusal ?? 'refused' }], true, 'failed');
    }
    if (call.deferred) {
      // The catalogue is read again here: a connector that reconnected or
      // an app enabled since the call was prepared counts.
      const entry = this.options.capabilities.resolve(appId, call.name) ?? call.deferred;
      const described = this.options.capabilities.describedPin(sessionId, call.name);
      const problem = entry.parameters ? schemaProblem(entry.parameters, call.args) : null;
      const unavailable = callRefusal(entry, this.options.apps.manifest(appId)?.name ?? appId, [
        { kind: 'app', id: appId },
      ]);
      const changed = entry.pin !== undefined && described !== null && described !== entry.pin;
      // A call checked against the current schema counts as a describe,
      // and a refused one carries the whole schema for the next attempt.
      if (entry.pin && !unavailable && !changed) {
        this.options.capabilities.markDescribed(sessionId, call.name, entry.pin);
      }
      const refusal =
        unavailable ??
        (changed
          ? `schema.changed: ${call.name} changed since you loaded it; load it again with tool_describe`
          : problem
            ? `refused: ${problem}. ${call.name} takes: ${JSON.stringify(entry.parameters)}`
            : null);
      if (refusal) {
        if (entry.state === 'listed') {
          this.options.bus.emit({
            type: 'suggestion',
            session: sessionId,
            turn: turnId,
            entry: entry.source,
            name: entry.sourceName,
          });
        }
        return result([{ kind: 'text', text: refusal }], true, 'failed');
      }
    }
    const tool = call.tool;
    const gate = await ladder.gate({
      tool,
      args: call.args,
      argumentsText: call.arguments,
      app: appId,
      session: sessionId,
      authoritySession: state.created.authoritySession,
      turn: turnId,
      callId: call.callId,
      origin,
      roots,
      signal,
      ...(call.ask && { restore: call.ask }),
    });
    if (gate.decidedBy !== 'silent') {
      this.emitEntry(
        await store.append(
          sessionId,
          {
            type: 'consent.decision',
            turn: turnId,
            callId: call.callId,
            decision: gate.run ? 'run' : 'refused',
            decidedBy: gate.decidedBy,
            ...(gate.review && { review: gate.review }),
            ...(gate.ask && { ask: gate.ask }),
            ...(gate.run && gate.grant && { grant: gate.grant }),
            ...(!gate.run && { reason: gate.reason }),
          },
          { by: gate.run && gate.answeredBy ? gate.answeredBy : by, origin },
        ),
      );
    }
    if (!gate.run) return result([{ kind: 'text', text: gate.reason }], true, 'failed');
    if (signal.aborted)
      return result([{ kind: 'text', text: 'skipped: interrupted' }], true, 'skipped');

    // A body that runs in an app's host binds to the host instance that
    // takes it; a host that cannot start fails the call in words.
    let executor: { principal: PrincipalRef; instance: string } = {
      principal: { kind: 'core' },
      instance: this.options.instanceId,
    };
    if (tool.executor) {
      try {
        executor = { principal: { kind: 'app', id: appId }, instance: await tool.executor() };
      } catch (e) {
        return result(
          [{ kind: 'text', text: e instanceof Error ? e.message : String(e) }],
          true,
          'failed',
        );
      }
    }
    this.emitEntry(
      await store.append(
        sessionId,
        { type: 'call.dispatched', callId: call.callId, turn: turnId, executor },
        { by, origin, fsync: true },
      ),
    );
    const wrote: string[] = [];
    const read: string[] = [];
    let usage: Usage | null = null;
    const cwd = await this.options.roots.ensureWorkspace(appId);
    // A root the ladder widened for this call stands in for the root of
    // the same handle, and comes first among roots of equal depth.
    const widen = gate.widen;
    const reach = widen ? [widen, ...roots.filter((r) => r.handle !== widen.handle)] : roots;
    const run: ToolRun = {
      context: {
        principal: { kind: 'app', id: appId },
        origin: 'agent',
        chain: [{ kind: 'app', id: appId }],
        session: sessionId,
        turn: turnId,
        call: call.callId,
        authoritySession: state.created.authoritySession,
      },
      roots: reach,
      signal,
      contextTokens: this.prefixes.get(sessionId)?.contextTokens ?? 8192,
      denyRead: this.options.denyRead,
      app: appId,
      decidedBy: gate.decidedBy,
      level: ladder.levelFor(appId),
      cwd,
      onUpdate: (output) =>
        this.options.bus.emit({
          type: 'run.output',
          session: sessionId,
          callId: call.callId,
          output,
        }),
      spill: async (bytes, name, mediaType) => {
        const asset = await this.options.assets.publish(
          bytes,
          mediaType,
          { kind: 'session', id: sessionId },
          name,
        );
        return { kind: 'asset', asset: asset.id, mediaType, name };
      },
      readAsset: async (id) => {
        const { assets } = this.options;
        if (!assets.held(id, { kind: 'session', id: sessionId })) return null;
        const asset = assets.get(id);
        if (!asset) return null;
        const reference = asset.references.find(
          (r) => r.owner.kind === 'session' && r.owner.id === sessionId,
        );
        return {
          bytes: await readFile(assets.path(id)),
          mediaType: asset.mediaType,
          ...(reference?.name && { name: reference.name }),
        };
      },
      hasRead: (path) => state.readPaths.has(pathKey(path)) || turnRead.has(pathKey(path)),
      markRead: (path) => {
        turnRead.add(pathKey(path));
        read.push(path);
      },
      wrote: (path) => wrote.push(path),
      charge: (spent) => {
        usage = {
          input: (usage?.input ?? 0) + spent.input,
          output: (usage?.output ?? 0) + spent.output,
        };
      },
      convert: (extension, name, bytes) =>
        this.options.readers.convert(appId, extension, name, bytes),
      keepPrevious: (path) => this.options.memory.keepPrevious(path),
      violation: async (facts) => {
        const verdict = await ladder.violation(
          {
            app: appId,
            session: sessionId,
            authoritySession: state.created.authoritySession,
            turn: turnId,
            callId: call.callId,
            origin,
            signal,
          },
          String(call.args.command ?? ''),
          facts,
        );
        this.emitEntry(
          await store.append(
            sessionId,
            {
              type: 'consent.decision',
              turn: turnId,
              callId: call.callId,
              decision: verdict.run ? 'run' : 'refused',
              decidedBy: verdict.decidedBy,
              ...(verdict.ask && { ask: verdict.ask }),
              ...(verdict.run && verdict.grant && { grant: verdict.grant }),
              ...(!verdict.run && { reason: verdict.reason }),
            },
            { by: verdict.run && verdict.answeredBy ? verdict.answeredBy : by, origin },
          ),
        );
        return verdict.run ? { allowed: true } : { allowed: false, reason: verdict.reason };
      },
    };
    try {
      const output = await tool.body(call.args, run);
      const content = Array.isArray(output) ? output : output.content;
      await result(content, false, 'completed', {
        wrote,
        read,
        usage,
        ...(!Array.isArray(output) && { view: output.view }),
      });
      for (const path of wrote) this.options.memory.changed(path);
    } catch (e) {
      if (e instanceof HostLost || e instanceof ExecutorLost) {
        await result(
          [
            {
              kind: 'text',
              text:
                e instanceof HostLost
                  ? 'Interrupted; outcome unknown: the app host ended before it answered.'
                  : 'Interrupted; outcome unknown: the window running this call closed before it answered.',
            },
          ],
          true,
          'unknown',
          { wrote, read, usage },
        );
        throw new TurnInterrupted();
      }
      if (signal.aborted) {
        return result([{ kind: 'text', text: cancelled }], true, 'cancelled', {
          wrote,
          read,
          usage,
        });
      }
      const content: Content[] =
        e instanceof ToolFailure
          ? e.content
          : [{ kind: 'text', text: e instanceof Error ? e.message : String(e) }];
      await result(content, true, 'failed', { wrote, read, usage });
    }
  }

  /** Appends the queued steers as tree entries before a model call. */
  private async drainSteers(sessionId: string, turn: ActiveTurn): Promise<void> {
    const { store } = this.options;
    for (const item of turn.queue.splice(0)) {
      const leaf = await store.leaf(sessionId);
      this.emitEntry(
        await store.append(
          sessionId,
          { type: 'user.message', parent: leaf, parts: item.parts },
          { by: item.by, origin: 'steer', fsync: true },
        ),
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
    const { store, apps, models } = this.options;
    const state = await store.open(sessionId);
    if (!state) return { folded: false, reason: `no session ${sessionId}` };
    if (this.active.has(sessionId)) return 'turn-running';
    const agent = apps.agentOf(state.created.app, state.created.agent);
    if (typeof agent === 'string') return { folded: false, reason: agent };
    const card = models.resolve(state.created.app, agent.agent, state.model);
    if (typeof card === 'string') return { folded: false, reason: card };
    const held = await this.readable(sessionId, state, agent, card, false);
    if (typeof held === 'string') return { folded: false, reason: held };
    const t = thresholdsOf(card.contextTokens, prefixTokens(held));
    const path = await store.leafPath(sessionId);
    const projection = this.compaction.project(state.fold, state.cleared, path, t.usable);
    const messages = messagesOf(projection.path, '', viewOptions(state, card, projection, held));
    const history = this.compaction.estimate(sessionId, state, projection, messages, t.prompt);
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
    let choice: ReturnType<ModelRegistry['choose']>;
    let entries: Entry[] = [];
    if (sessionId === null) {
      choice = models.choose('utility', { app });
    } else {
      const state = await store.open(sessionId);
      if (!state) throw new Error(`no session ${sessionId}`);
      const agent = apps.agentOf(state.created.app, state.created.agent);
      if (typeof agent === 'string') throw new Error(agent);
      choice = models.choose('utility', {
        app: state.created.app,
        agent: agent.agent,
        session: state.model,
      });
      // A child's model never sees the person's words; the reviewer reads
      // them from the root of the tree.
      entries = await store.leafPath(state.created.authoritySession);
    }
    if (typeof choice === 'string') throw new Error(choice);
    const card = choice.card as ResolvedCard;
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
      const snapshot = async (force = false) => {
        if (!text) return;
        const due =
          force ||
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
      try {
        for await (const delta of models.complete(card, request, signal)) {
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

/** The text of the newest reply in a session's entries. */
function lastReply(entries: Entry[]): string {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i]!;
    if (entry.type !== 'agent.message') continue;
    return entry.parts
      .filter((p) => p.kind === 'text')
      .map((p) => p.text)
      .join('');
  }
  return '';
}
