/**
 * The turn runtime: one session's turn from the message that starts it to
 * `turn.finished`. The card, the prompt and the tool set are resolved at
 * the turn boundary and never mid-stream; `turn.started` is durable before
 * the first token; streamed text is snapshotted as `agent.part` so a crash
 * keeps it; steers queued while the turn runs are drained before each
 * model call and late ones become follow-up rounds; an interrupt keeps the
 * streamed text; transient failures before any token and empty replies are
 * retried with backoff and then end the turn visibly.
 */
import type {
  AgentDefinition,
  AgentPart,
  Entry,
  Origin,
  PrincipalRef,
  StopReason,
  UserPart,
  Usage,
} from '@hearthscale/contract';
import type { LocalLog } from '../boot/log.ts';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { ModelRegistry, ResolvedCard } from '../models/registry.ts';
import { ModelError } from '../models/openai.ts';
import { EventBus } from './bus.ts';
import { buildPrefix, dateFact, turnBlock, type Prefix } from './prompt.ts';
import { shortId } from './store/ids.ts';
import type { SessionStore } from './store/store.ts';
import { messagesOf } from './view.ts';

/** How often and how much streamed text accrues before a durable
 *  `agent.part` snapshot is written. */
const PART_SNAPSHOT_MS = 2000;
const PART_SNAPSHOT_CHARS = 512;

/** The backoff before a retried request, with jitter added. */
const BACKOFF_MS = [1000, 2000, 4000];
const MAX_RETRIES = 3;

interface Queued {
  parts: UserPart[];
  by: PrincipalRef;
}

interface ActiveTurn {
  controller: AbortController;
  queue: Queued[];
  done: Promise<void>;
}

export interface TurnOptions {
  store: SessionStore;
  models: ModelRegistry;
  apps: AppCatalogue;
  bus: EventBus;
  log: LocalLog;
  /** `<data>/prompt`, the person's prompt files. */
  personPromptDir: string;
}

export interface StartMessage {
  parts: UserPart[];
  by: PrincipalRef;
  origin: Origin;
}

/** One session's prefix, kept while its definition holds. */
interface HeldPrefix {
  hash: string;
  revision: string;
  model: string;
  contextTokens: number;
  prefix: Prefix;
}

export class TurnRunner {
  private readonly active = new Map<string, ActiveTurn>();
  private readonly prefixes = new Map<string, HeldPrefix>();
  private accepting = true;

  constructor(private readonly options: TurnOptions) {}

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
    const controller = new AbortController();
    const turn: ActiveTurn = { controller, queue: [], done: Promise.resolve() };
    this.active.set(sessionId, turn);
    turn.done = this.run(sessionId, turn, message.origin).finally(() => {
      this.active.delete(sessionId);
      this.options.bus.emit({ type: 'session.changed', session: sessionId });
    });
    return 'started';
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
  async drain(ms: number): Promise<number> {
    if (this.active.size === 0) return 0;
    await Promise.race([
      Promise.all([...this.active.values()].map((t) => t.done.catch(() => {}))),
      new Promise<void>((resolve) => setTimeout(resolve, ms).unref()),
    ]);
    return this.active.size;
  }

  /** The one abort on the shutdown path: what the drain's bound left. */
  async closeAll(): Promise<void> {
    await Promise.all(
      [...this.active.values()].map((turn) => {
        turn.controller.abort();
        return turn.done.catch(() => {});
      }),
    );
  }

  /** The prefix a session sends now, for the harness view and the turn. */
  async prefixOf(sessionId: string): Promise<{ prefix: Prefix; card: ResolvedCard } | string> {
    const state = await this.options.store.open(sessionId);
    if (!state) return `no session ${sessionId}`;
    const agent = this.options.apps.agentOf(state.created.app);
    if (typeof agent === 'string') return agent;
    const card = this.options.models.resolve(agent.agent, state.model);
    if (typeof card === 'string') return card;
    const held = await this.hold(sessionId, state.created.app, agent, card);
    return { prefix: held.prefix, card };
  }

  private emitEntry(entry: Entry): void {
    this.options.bus.emit({ type: 'entry', entry });
  }

  /** The prefix for a definition, rebuilt when the revision, the card or
   *  its window differs from the one held. */
  private async hold(
    sessionId: string,
    appId: string,
    agent: { agent: AgentDefinition; version: string },
    card: ResolvedCard,
  ): Promise<HeldPrefix> {
    const held = this.prefixes.get(sessionId);
    if (
      held &&
      held.revision === agent.version &&
      held.model === card.id &&
      held.contextTokens === card.contextTokens
    ) {
      return held;
    }
    const prefix = await buildPrefix({
      agent: agent.agent,
      appDir: this.options.apps.dir(appId) ?? '',
      personDir: this.options.personPromptDir,
      contextTokens: card.contextTokens,
      tools: [],
    });
    const fresh: HeldPrefix = {
      hash: prefix.hash,
      revision: agent.version,
      model: card.id,
      contextTokens: card.contextTokens,
      prefix,
    };
    this.prefixes.set(sessionId, fresh);
    return fresh;
  }

  private async run(sessionId: string, turn: ActiveTurn, origin: Origin): Promise<void> {
    const { store, models, apps, log } = this.options;
    const by: PrincipalRef = { kind: 'core' };
    const signal = turn.controller.signal;
    const turnId = shortId();
    const state = await store.open(sessionId);
    if (!state) return;
    const appId = state.created.app;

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
      this.emitEntry(
        await store.append(
          sessionId,
          { type: 'turn.finished', turn: turnId, stopReason: 'refused' },
          { by, origin, fsync: true },
        ),
      );
    };

    const agent = apps.agentOf(appId);
    if (typeof agent === 'string') return refuse(agent);
    const card = models.resolve(agent.agent, state.model);
    if (typeof card === 'string') return refuse(card);

    // The definition the turn runs under is recorded before the turn that
    // uses it, so a fold or a restart rebuilds the same prefix.
    const held = await this.hold(sessionId, appId, agent, card);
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

    // The turn block carries the date when it changed since the previous
    // turn; the first turn always carries it.
    const previous = [...state.entries].reverse().find((e) => e.type === 'turn.started');
    const now = new Date();
    const facts: string[] = [];
    if (!previous || previous.at.slice(0, 10) !== now.toISOString().slice(0, 10))
      facts.push(dateFact(now));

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

    let stopReason: StopReason = 'end_turn';
    try {
      for (;;) {
        await this.drainSteers(sessionId, turn, origin);
        const path = await store.leafPath(sessionId);
        const messages = messagesOf(path, turnBlock(facts));
        const request = {
          messages: [{ role: 'system' as const, content: held.prefix.system }, ...messages],
          ...(agent.agent.model.sampling && { sampling: agent.agent.model.sampling }),
          ...(agent.agent.model.reasoning && { reasoning: agent.agent.model.reasoning }),
        };

        const outcome = await this.round(sessionId, turnId, card, request, signal);
        const leaf = await store.leaf(sessionId);
        const parts: AgentPart[] = [];
        if (outcome.reasoning) parts.push({ kind: 'reasoning', text: outcome.reasoning });
        if (outcome.text) parts.push({ kind: 'text', text: outcome.text });
        this.emitEntry(
          await store.append(
            sessionId,
            {
              type: 'agent.message',
              parent: leaf,
              turn: turnId,
              parts,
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
          stopReason = 'cancelled';
          break;
        }
        if (outcome.stop === 'error') {
          stopReason = 'error';
          break;
        }
        if (outcome.stop === 'length') stopReason = 'length';
        if (signal.aborted || turn.queue.length === 0) break;
      }
    } catch (e) {
      stopReason = 'error';
      await log.write(
        'turn',
        'error',
        `${sessionId}: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
    this.emitEntry(
      await store.append(
        sessionId,
        { type: 'turn.finished', turn: turnId, stopReason },
        { by, origin, fsync: true },
      ),
    );
  }

  /** Appends the queued steers as tree entries before a model call. */
  private async drainSteers(sessionId: string, turn: ActiveTurn, origin: Origin): Promise<void> {
    void origin;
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
  ): Promise<{
    text: string;
    reasoning: string;
    usage?: Usage;
    stop: Extract<Entry, { type: 'agent.message' }>['stop'];
    error?: string;
  }> {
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
        await store.append(
          sessionId,
          { type: 'agent.part', turn: turnId, partId, text },
          { by: { kind: 'core' }, origin: 'user' },
        );
      };
      let usage: Usage | undefined;
      let stop: 'end_turn' | 'length' | 'tool_calls' = 'end_turn';
      try {
        for await (const delta of models.complete(card, request, signal)) {
          if ('done' in delta) {
            usage = delta.usage;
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
        if (signal.aborted) return { text, reasoning, stop: 'cancelled' };
        const error = e instanceof ModelError ? e : null;
        if (error?.transient && !text && transientRetries < MAX_RETRIES) {
          await this.backoff(transientRetries++, signal);
          if (signal.aborted) return { text, reasoning, stop: 'cancelled' };
          continue;
        }
        return {
          text,
          reasoning,
          stop: 'error',
          error: e instanceof Error ? e.message : String(e),
        };
      }
      if (!text && !reasoning) {
        if (emptyRetries < MAX_RETRIES) {
          await this.backoff(emptyRetries++, signal);
          if (signal.aborted) return { text, reasoning, stop: 'cancelled' };
          continue;
        }
        return {
          text,
          reasoning,
          ...(usage && { usage }),
          stop: 'error',
          error: 'the model answered nothing four times in a row',
        };
      }
      return {
        text,
        reasoning,
        ...(usage && { usage }),
        stop: stop === 'tool_calls' ? 'end_turn' : stop,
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
