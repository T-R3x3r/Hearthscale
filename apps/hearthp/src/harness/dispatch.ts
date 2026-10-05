/**
 * The dispatcher: the one path every tool call takes, whoever makes it.
 * A call is an invocation: its id, the call it runs under, the app whose
 * conversation it belongs to, whose level applies, the app whose view of
 * the catalogue names its tool, the chain of principals it went through,
 * its depth, and the conversation it runs for. The input is checked
 * against the tool's schema, consent is had at the level of the
 * conversation's app, the call is recorded in its session, the body runs
 * on its executor, and the answer is checked against the declared
 * output; the assets it answers reach the session, and the model tokens
 * its body spent stay on its result, where the running turn's budget
 * counts them.
 *
 * A call inside another call keeps that call's conversation and level,
 * and its cancel follows the outer one. Its entries carry the call it
 * runs under and no tree parent. Every hop counts towards the depth, a
 * cycle included, and a call at depth three is refused. A call made in a
 * running turn climbs the ladder there; any other call has the consent of
 * an act outside a turn.
 */
import { readFile } from 'node:fs/promises';
import {
  schemaProblem,
  STRUCTURED_CHARS,
  type Ask,
  type AssetOwner,
  type CallContext,
  type CapabilityEntry,
  type Content,
  type Origin,
  type PrincipalRef,
  type ReviewRecord,
  type SessionRoot,
  type Structured,
  type ToolOutcome,
  type Usage,
} from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { HostLost, type HostSupervisor } from '../apps/hosts.ts';
import { appTool } from '../apps/tools.ts';
import type { GrantStore } from '../authority/grants.ts';
import type { Capabilities } from '../capabilities/index.ts';
import { declarationOf } from '../capabilities/schema-text.ts';
import type { AppServers } from '../connectors/apps.ts';
import type { ConnectorSupervisor } from '../connectors/connectors.ts';
import type { McpCallOptions, McpCallResult } from '../connectors/server.ts';
import type { Asks } from '../consent/asks.ts';
import { toolAction, verdictOf, type GateResult, type Ladder } from '../consent/ladder.ts';
import type { Readers } from '../readers/readers.ts';
import type { AssetStore } from '../session/assets.ts';
import type { EventBus } from '../session/bus.ts';
import type { Memory } from '../session/memory.ts';
import type { Roots } from '../session/roots.ts';
import { shortId } from '../session/store/ids.ts';
import type { Draft, SessionStore } from '../session/store/store.ts';
import { ExecutorLost } from '../surface/surface.ts';
import { ToolFailure, type CoreTool, type ToolRun } from '../tools/types.ts';

/** A call at this depth is refused. */
const MAX_DEPTH = 3;
/** The window a call outside a running turn sizes its output to. */
const OUTSIDE_CONTEXT_TOKENS = 8192;

const CORE: PrincipalRef = { kind: 'core' };

/** The conversation a call runs for, and the turn its entries belong to. */
interface InvocationSession {
  id: string;
  turn: string;
  authoritySession: string;
}

export interface Invocation {
  id: string;
  /** The call this one runs under; null for a root. */
  under: string | null;
  /** The app of the conversation, or the app acting outside any: its
   *  level and its grants apply. */
  app: string;
  /** The app whose view of the catalogue names the tool, and whose
   *  principal the body acts as. */
  caller: string;
  /** The principals the call went through to reach its caller. */
  chain: PrincipalRef[];
  depth: number;
  origin: Origin;
  session: InvocationSession | null;
  signal: AbortSignal;
  /** A click inside a view, with the label of the control the view
   *  reported. */
  activation?: { label?: string };
  /** The consent fact the person accepted on the app's enable card that
   *  covers this call, which then runs at every level. A call made inside
   *  it does not inherit it. */
  given?: string;
  /** The path of the opened file the calling view shows, which a call of
   *  its app's MCP server carries as `_meta['openai/resource'].path`. A
   *  call made inside it does not inherit it. */
  openedPath?: string;
}

/** What a running turn lends the calls made in it. */
export interface TurnScope {
  turn: string;
  /** Where the turn's words came from, for the entries its calls write. */
  origin: Origin;
  roots(): SessionRoot[];
  contextTokens: number;
  hasRead(path: string): boolean;
  markRead(path: string): void;
  /** The words of a call the turn's stop cancelled. */
  cancelled(): string;
  /** Runs one tree append after the session's previous one has settled. */
  chained<T>(step: () => Promise<T>): Promise<T>;
}

/** How a call ended. */
export interface Settled {
  content: Content[];
  structured?: Structured;
  /** Values for the view that renders the result; they never reach a
   *  model. */
  meta?: Record<string, unknown>;
  isError: boolean;
  outcome: ToolOutcome;
  view?: { app: string; id: string };
}

/** What a body kept while it ran. */
interface Kept {
  wrote: string[];
  read: string[];
  usage: Usage | null;
}

interface DispatcherOptions {
  store: SessionStore;
  bus: EventBus;
  ladder: Ladder;
  asks: Asks;
  grants: GrantStore;
  catalogue: AppCatalogue;
  capabilities: Capabilities;
  hosts: HostSupervisor;
  connectors: ConnectorSupervisor;
  appServers: AppServers;
  assets: AssetStore;
  roots: Roots;
  memory: Memory;
  readers: Readers;
  denyRead: string[];
  /** This daemon's boot, named as the executor of every call it runs. */
  instanceId: string;
  /** One reviewer turn for an act outside any turn; throws where no
   *  review could be obtained. */
  review(app: string, session: null, action: string, signal: AbortSignal): Promise<ReviewRecord>;
}

/** The context a body runs with: the caller acts, along the chain. */
export function contextOf(
  invocation: Invocation,
  chain: PrincipalRef[],
): CallContext & { call: string } {
  const session = invocation.session;
  return {
    principal: { kind: 'app', id: invocation.caller },
    origin: invocation.origin,
    chain,
    call: invocation.id,
    ...(session && {
      session: session.id,
      turn: session.turn,
      authoritySession: session.authoritySession,
    }),
  };
}

export const failed = (text: string): Settled => ({
  content: [{ kind: 'text', text }],
  isError: true,
  outcome: 'failed',
});

export const skipped = (): Settled => ({
  content: [{ kind: 'text', text: 'skipped: interrupted' }],
  isError: true,
  outcome: 'skipped',
});

const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The refusal an entry of the catalogue earns before it is called, or
 *  null when the caller can call it. */
function entryRefusal(entry: CapabilityEntry, callerName: string): string | null {
  if (entry.state === 'listed')
    return `not installed: ${entry.sourceName} is listed in the Marketplace and not installed; the person can install it from the suggestion in the chat`;
  if (entry.state === 'unenabled')
    return `refused: ${entry.sourceName} is installed and not enabled`;
  if (entry.state === 'pending')
    return `refused: ${entry.name} changed, and ${callerName} has not taken it as it is now`;
  if (entry.state === 'unavailable')
    return `refused: ${entry.name} is unavailable${entry.reason ? `: ${entry.reason}` : ''}`;
  if (!entry.attached)
    return entry.id.startsWith('connector:')
      ? `refused: the connector ${entry.sourceName} is not attached to ${callerName}; the person attaches it in Settings`
      : `refused: ${entry.sourceName} is not attached to ${callerName}; the person attaches it on ${callerName}'s settings page`;
  return null;
}

/** A tool an MCP server serves, as the dispatcher runs it: the catalogue
 *  entry is its definition and its flags, its body calls the server and
 *  shows the forms the server asks for on the call's card, and its answer
 *  names the `ui://` view the tool declares. */
function mcpTool(
  entry: CapabilityEntry,
  common: Pick<CoreTool, 'title' | 'source' | 'sourceName' | 'capability'>,
  kind: 'app' | 'connector',
  call: (args: Record<string, unknown>, options: McpCallOptions) => Promise<McpCallResult>,
): CoreTool {
  return {
    ...common,
    label: { title: entry.title, source: { kind, id: entry.source, name: entry.sourceName } },
    definition: {
      name: entry.name,
      description: entry.description,
      parameters: entry.parameters ?? { type: 'object', properties: {} },
    },
    mutating: entry.mutating,
    outbound: entry.outbound,
    target: () => null,
    declared: entry.output ? { output: entry.output } : {},
    ...(kind === 'app' && { chain: [{ kind: 'app', id: entry.source }] }),
    async body(args, run) {
      const result = await call(args, {
        signal: run.signal,
        keep: run.spill,
        ...(run.onUpdate && { onProgress: run.onUpdate }),
        ...(run.openedPath && { meta: { 'openai/resource': { path: run.openedPath } } }),
        elicit: run.elicit,
      });
      if (result.isError) throw new ToolFailure(result.content);
      return {
        content: result.content,
        ...(result.structured && { structured: result.structured }),
        ...(result.meta && { meta: result.meta }),
        ...(result.view && { view: { app: entry.source, id: result.view } }),
      };
    },
  };
}

/** Whether a call may reach an MCP tool as its server shows it. A call
 *  of the source's own screens reaches the tools shown to the app: one a
 *  view of the source made, or one a window or the source's realm makes
 *  as the source itself. Every other call reaches the tools shown to
 *  agents. */
function visibleTo(entry: CapabilityEntry, invocation: Invocation): boolean {
  if (!entry.visibility) return true;
  const fromScreens =
    invocation.chain.some((p) => p.kind === 'view' && p.id === entry.source) ||
    (invocation.caller === entry.source &&
      (invocation.origin === 'surface' || invocation.origin === 'realm'));
  return entry.visibility.includes(fromScreens ? 'app' : 'model');
}

export class Dispatcher {
  /** The invocations whose bodies run now, with the chain each body runs
   *  with, so a call made inside one finds it. */
  private readonly running = new Map<string, { invocation: Invocation; chain: PrincipalRef[] }>();
  private readonly scopes = new Map<string, TurnScope>();
  /** Calls that wait for their session's next turn, by session. */
  private readonly awaiting = new Map<string, ((scope: TurnScope) => void)[]>();

  constructor(private readonly options: DispatcherOptions) {}

  /** A turn starts lending its scope to the calls of its session. */
  enterTurn(session: string, scope: TurnScope): void {
    this.scopes.set(session, scope);
    for (const wake of this.awaiting.get(session) ?? []) wake(scope);
    this.awaiting.delete(session);
  }

  /** The scope of the session's running turn, or of its next one. */
  turnOf(session: string, signal: AbortSignal): Promise<TurnScope> {
    const scope = this.scopes.get(session);
    if (scope) return Promise.resolve(scope);
    return new Promise<TurnScope>((resolve, reject) => {
      const wake = (next: TurnScope) => {
        signal.removeEventListener('abort', stop);
        resolve(next);
      };
      const stop = () => {
        this.awaiting.set(
          session,
          (this.awaiting.get(session) ?? []).filter((w) => w !== wake),
        );
        reject(new Error('stopped'));
      };
      this.awaiting.set(session, [...(this.awaiting.get(session) ?? []), wake]);
      signal.addEventListener('abort', stop, { once: true });
    });
  }

  leaveTurn(session: string): void {
    this.scopes.delete(session);
  }

  /** The scope of the running turn a call belongs to, or null. */
  private scopeOf(invocation: Invocation): TurnScope | null {
    const session = invocation.session;
    if (!session) return null;
    const scope = this.scopes.get(session.id);
    return scope?.turn === session.turn ? scope : null;
  }

  /** A call an app makes outside any conversation and any call: the root
   *  of its own tree, acting as the app. */
  root(app: string, origin: Origin, signal: AbortSignal): Invocation {
    return {
      id: shortId(),
      under: null,
      app,
      caller: app,
      chain: [{ kind: 'app', id: app }],
      depth: 0,
      origin,
      session: null,
      signal,
    };
  }

  /** A call made inside a running one: a tool body's, a reader's or a
   *  private invoke's. It keeps that call's conversation and level; it is
   *  cancelled with the outer call or by its own signal. Null when no
   *  such call runs now. */
  nested(under: string, caller: string, origin: Origin, signal: AbortSignal): Invocation | null {
    const held = this.running.get(under);
    if (!held) return null;
    const outer = held.invocation;
    return {
      id: shortId(),
      under,
      app: outer.app,
      caller,
      chain: held.chain,
      depth: outer.depth + 1,
      origin,
      session: outer.session,
      signal: AbortSignal.any([outer.signal, signal]),
    };
  }

  /** Runs work that is not a tool call of its own, such as a reader or a
   *  private invoke, as an invocation that the calls it makes run under. */
  async hold<T>(
    invocation: Invocation,
    chain: PrincipalRef[],
    work: (context: CallContext & { call: string }) => Promise<T>,
  ): Promise<T> {
    this.running.set(invocation.id, { invocation, chain });
    try {
      return await work(contextOf(invocation, chain));
    } finally {
      this.running.delete(invocation.id);
    }
  }

  /** The tool a name stands for in the caller's view of the catalogue, or
   *  the refusal in words. A tool in a package that is not installed is
   *  offered to the person in the conversation. */
  resolve(invocation: Invocation, name: string): CoreTool | string {
    const { capabilities, catalogue, bus } = this.options;
    const entry = capabilities.resolve(invocation.caller, name);
    if (!entry || !visibleTo(entry, invocation)) return `refused: there is no tool named "${name}"`;
    const callerName = catalogue.manifest(invocation.caller)?.name ?? invocation.caller;
    const refusal = entryRefusal(entry, callerName);
    if (refusal) {
      if (entry.state === 'listed' && invocation.session) {
        bus.emit({
          type: 'suggestion',
          session: invocation.session.id,
          turn: invocation.session.turn,
          entry: entry.source,
          name: entry.sourceName,
        });
      }
      return refusal;
    }
    return this.toolOf(entry);
  }

  /** The tool a catalogue entry runs as. */
  private toolOf(entry: CapabilityEntry): CoreTool | string {
    const { catalogue, hosts, connectors, appServers } = this.options;
    const right = entry.id.startsWith('connector:') ? 'connector' : 'capability';
    const common = {
      title: entry.title,
      source: entry.source,
      sourceName: entry.sourceName,
      ...(entry.pin && { capability: { right, subject: entry.id, pin: entry.pin } as const }),
    };
    // The name the source serves the tool by.
    const served = entry.id.slice(entry.id.indexOf('/') + 1);
    if (right === 'connector') {
      return mcpTool(entry, common, 'connector', (args, options) =>
        connectors.call(entry.source, served, args, options),
      );
    }
    const declared = catalogue
      .manifest(entry.source)
      ?.tools?.find((t) => `${entry.source}_${t.name}` === entry.name);
    if (!declared) {
      if (appServers.tools(entry.source).some(({ tool }) => tool.name === served)) {
        return mcpTool(entry, common, 'app', (args, options) =>
          appServers.call(entry.source, served, args, options),
        );
      }
      return `refused: ${entry.sourceName} no longer declares ${entry.name}`;
    }
    const own = appTool({ id: entry.source, name: entry.sourceName }, declared, hosts);
    return {
      ...own,
      ...common,
      definition: { ...own.definition, name: entry.name, description: entry.description },
      chain: [{ kind: 'app', id: entry.source }],
    };
  }

  /** A call by the name the caller's view of the catalogue gives its
   *  tool; a name that resolves to no tool it can call is refused. */
  async callNamed(
    invocation: Invocation,
    name: string,
    args: Record<string, unknown>,
  ): Promise<Settled> {
    const tool = this.resolve(invocation, name);
    const argumentsText = JSON.stringify(args);
    if (typeof tool !== 'string') return this.call(invocation, tool, args, argumentsText);
    await this.prepare(invocation, name, argumentsText, contextOf(invocation, invocation.chain));
    return this.settle(invocation, failed(tool));
  }

  /** Records a call under another before anything else of it happens; a
   *  root call of a turn is prepared by its turn. The tool is absent for
   *  a name that named none. */
  private async prepare(
    invocation: Invocation,
    name: string,
    argumentsText: string,
    context: CallContext,
    tool?: CoreTool,
  ): Promise<void> {
    const session = invocation.session;
    if (invocation.under === null || !session) return;
    await this.append(
      invocation,
      {
        type: 'call.prepared',
        callId: invocation.id,
        turn: session.turn,
        under: invocation.under,
        name,
        arguments: argumentsText,
        context,
        ...(tool?.capability && { pin: tool.capability.pin }),
        ...(tool?.label && { label: tool.label }),
      },
      CORE,
      true,
    );
  }

  /**
   * One call on its whole path. A call under another is prepared here; a
   * root call of a turn was prepared by its turn with the rest of its
   * batch. `restore` is the card the log holds open for the call on a
   * resumed turn.
   */
  async call(
    invocation: Invocation,
    tool: CoreTool,
    args: Record<string, unknown>,
    argumentsText: string,
    restore?: Ask,
  ): Promise<Settled> {
    const { ladder } = this.options;
    const session = invocation.session;
    const chain = [...invocation.chain, ...(tool.chain ?? [])];
    const context = contextOf(invocation, chain);
    const scope = this.scopeOf(invocation);
    await this.prepare(invocation, tool.definition.name, argumentsText, context, tool);
    if (invocation.signal.aborted) return this.settle(invocation, skipped());
    if (invocation.depth >= MAX_DEPTH) {
      return this.settle(
        invocation,
        failed(`refused: a call inside other calls stops at depth ${MAX_DEPTH}`),
      );
    }
    if (tool.declared) {
      const problem = schemaProblem(tool.definition.parameters, args);
      if (problem) {
        const definition = declarationOf({
          ...tool.definition,
          ...(tool.declared.output && { output: tool.declared.output }),
        });
        return this.settle(
          invocation,
          failed(`refused: ${problem}. Its definition as it is now:\n${definition}`),
        );
      }
    }

    const roots = scope?.roots() ?? [];
    const gate =
      scope && session
        ? await ladder.gate({
            tool,
            args,
            argumentsText,
            app: invocation.app,
            session: session.id,
            authoritySession: session.authoritySession,
            turn: session.turn,
            callId: invocation.id,
            origin: scope.origin,
            roots,
            chain,
            via: this.via(invocation),
            signal: invocation.signal,
            ...(restore && { restore }),
          })
        : await this.outside(invocation, tool, args, chain);
    if (gate.decidedBy !== 'silent' && session) {
      await this.append(
        invocation,
        {
          type: 'consent.decision',
          turn: session.turn,
          callId: invocation.id,
          decision: gate.run ? 'run' : 'refused',
          decidedBy: gate.decidedBy,
          ...(gate.review && { review: gate.review }),
          ...(gate.ask && { ask: gate.ask }),
          ...(gate.run && gate.grant && { grant: gate.grant }),
          ...(!gate.run && { reason: gate.reason }),
        },
        gate.run && gate.answeredBy ? gate.answeredBy : CORE,
      );
    }
    if (!gate.run) return this.settle(invocation, failed(gate.reason));
    if (invocation.signal.aborted) return this.settle(invocation, skipped());

    // A body that runs in an app's host binds to the host instance that
    // takes it; a host that cannot start fails the call in words.
    let executor: { principal: PrincipalRef; instance: string } = {
      principal: CORE,
      instance: this.options.instanceId,
    };
    if (tool.executor) {
      try {
        executor = {
          principal: { kind: 'app', id: tool.source ?? invocation.caller },
          instance: await tool.executor(),
        };
      } catch (e) {
        return this.settle(invocation, failed(words(e)));
      }
    }
    if (session) {
      await this.append(
        invocation,
        {
          type: 'call.dispatched',
          callId: invocation.id,
          turn: session.turn,
          ...(invocation.under !== null && { under: invocation.under }),
          executor,
        },
        CORE,
        true,
      );
    }

    // A root the ladder widened for this call stands in for the root of
    // the same handle, and comes first among roots of equal depth.
    const widen = gate.widen;
    const reach = widen ? [widen, ...roots.filter((r) => r.handle !== widen.handle)] : roots;
    const kept: Kept = { wrote: [], read: [], usage: null };
    const cwd = await this.options.roots.ensureWorkspace(invocation.app);
    const run = this.runOf(invocation, context, {
      tool,
      reach,
      cwd,
      scope,
      kept,
      ...(restore && { restore }),
    });
    this.running.set(invocation.id, { invocation, chain });
    let settled: Settled;
    try {
      const output = await tool.body(args, run);
      const answer = Array.isArray(output) ? { content: output } : output;
      settled = await this.answered(invocation, tool, {
        ...answer,
        content: await this.wholeStructured(invocation, tool, answer, run),
      });
      if (!settled.isError) for (const path of kept.wrote) this.options.memory.changed(path);
    } catch (e) {
      if (e instanceof HostLost || e instanceof ExecutorLost) {
        settled = {
          content: [
            {
              kind: 'text',
              text:
                e instanceof HostLost
                  ? 'Interrupted; outcome unknown: the app host ended before it answered.'
                  : 'Interrupted; outcome unknown: the window running this call closed before it answered.',
            },
          ],
          isError: true,
          outcome: 'unknown',
        };
      } else if (invocation.signal.aborted) {
        settled = {
          content: [{ kind: 'text', text: this.cancelledWords(invocation, scope) }],
          isError: true,
          outcome: 'cancelled',
        };
      } else {
        settled = {
          content: e instanceof ToolFailure ? e.content : [{ kind: 'text', text: words(e) }],
          isError: true,
          outcome: 'failed',
        };
      }
    } finally {
      this.running.delete(invocation.id);
    }
    return this.settle(invocation, settled, kept);
  }

  /** Records how a call ended in its session: a root call of a turn in
   *  the conversation's tree, a call under another beside it. A call
   *  outside any conversation records nothing. */
  async settle(invocation: Invocation, settled: Settled, kept?: Kept): Promise<Settled> {
    const session = invocation.session;
    if (!session) return settled;
    const draft = {
      type: 'tool.result' as const,
      turn: session.turn,
      callId: invocation.id,
      content: settled.content,
      ...(settled.structured && { structured: settled.structured }),
      ...(settled.meta && { meta: settled.meta }),
      isError: settled.isError,
      outcome: settled.outcome,
      ...(settled.view && { view: settled.view }),
      ...(kept?.wrote.length && { wrote: kept.wrote }),
      ...(kept?.read.length && { read: kept.read }),
      ...(kept?.usage && { usage: kept.usage }),
    };
    if (invocation.under !== null) {
      await this.append(invocation, { ...draft, under: invocation.under }, CORE, true);
      return settled;
    }
    const step = async () =>
      this.append(
        invocation,
        { ...draft, parent: await this.options.store.leaf(session.id) },
        CORE,
        true,
      );
    const scope = this.scopeOf(invocation);
    await (scope ? scope.chained(step) : step());
    return settled;
  }

  /** Appends one entry of a call to its session. */
  private async append(
    invocation: Invocation,
    draft: Draft,
    by: PrincipalRef,
    fsync = false,
  ): Promise<void> {
    const session = invocation.session;
    if (!session) return;
    const origin = this.scopeOf(invocation)?.origin ?? invocation.origin;
    const entry = await this.options.store.append(session.id, draft, { by, origin, fsync });
    this.options.bus.emit({ type: 'entry', entry });
  }

  /** The names of the apps a call went through after the conversation's
   *  app, each once. */
  private via(invocation: Invocation): string[] {
    const names = invocation.chain
      .slice(1)
      .flatMap((p) =>
        p.kind === 'app' ? [this.options.catalogue.manifest(p.id)?.name ?? p.id] : [],
      );
    return [...new Set(names)];
  }

  /** The words of a cancelled call: the turn's, when its stop reached the
   *  call, or the outer call's, when that call cancelled it. */
  private cancelledWords(invocation: Invocation, scope: TurnScope | null): string {
    const outer = invocation.under === null ? undefined : this.running.get(invocation.under);
    if (outer && !outer.invocation.signal.aborted) return 'cancelled by the call it ran under';
    return scope?.cancelled() ?? 'cancelled';
  }

  /**
   * The consent of a call outside a running turn, at the level of the app
   * it runs for. A call that neither changes nor reaches out runs, as do
   * one the app holds a pinned grant for and one that a consent fact the
   * person accepted covers. Otherwise Bypass all permissions and Full
   * access run it; Auto runs a click inside a view,
   * which is the person's act, and sends any other call to the reviewer;
   * Supervised raises a card outside any conversation, whose "always"
   * mints the pinned grant. An app without an agent has no level, and
   * runs only what its grants cover.
   */
  private async outside(
    invocation: Invocation,
    tool: CoreTool,
    args: Record<string, unknown>,
    chain: PrincipalRef[],
  ): Promise<GateResult> {
    const { grants, catalogue, ladder, asks } = this.options;
    if (!tool.mutating && !tool.outbound) return { run: true, decidedBy: 'silent' };
    if (invocation.given) return { run: true, decidedBy: 'grant' };
    const principal: PrincipalRef = { kind: 'app', id: invocation.app };
    const capability = tool.capability;
    const granted =
      capability !== undefined &&
      grants
        .forPrincipal(principal)
        .some(
          (g) =>
            g.right === capability.right &&
            g.subject === capability.subject &&
            g.pin === capability.pin,
        );
    if (granted) return { run: true, decidedBy: 'grant' };
    const app = catalogue.manifest(invocation.app);
    if (!app?.agent) {
      return {
        run: false,
        decidedBy: 'level',
        reason: `refused: ${app?.name ?? invocation.app} has no agent, so it runs only what the person granted it, and ${tool.title} is not granted`,
      };
    }
    const level = ladder.levelFor(invocation.app);
    if (level === 'bypass' || level === 'skip') return { run: true, decidedBy: 'level' };
    const argumentsText = JSON.stringify(args).slice(0, 1500);
    if (level === 'auto') {
      if (invocation.activation) return { run: true, decidedBy: 'person' };
      const verdict = await verdictOf(() =>
        this.options.review(
          invocation.app,
          null,
          toolAction(tool, argumentsText),
          invocation.signal,
        ),
      );
      return { ...verdict, decidedBy: 'review' };
    }
    const answer = await asks.askOutside({
      kind: 'tool',
      principal,
      chain,
      facts: {
        tool: tool.definition.name,
        title: tool.title,
        ...(tool.source && { source: tool.source }),
        ...(tool.sourceName && { sourceName: tool.sourceName }),
        ...(this.via(invocation).length > 0 && { via: this.via(invocation) }),
        arguments: argumentsText,
        ...(invocation.activation?.label && { label: invocation.activation.label }),
      },
      options: [
        { id: 'once', label: 'Allow once' },
        ...(capability
          ? [
              {
                id: 'always',
                label: `Always allow ${tool.title}`,
                grant: {
                  principal,
                  right: capability.right,
                  subject: capability.subject,
                  scope: 'always' as const,
                  pin: capability.pin,
                },
              },
            ]
          : []),
      ],
    });
    if (!answer.allow) {
      return {
        run: false,
        decidedBy: 'person',
        reason: 'The person did not allow this call.',
        ask: answer.ask,
      };
    }
    return {
      run: true,
      decidedBy: 'person',
      ask: answer.ask,
      ...(answer.grant && { grant: answer.grant }),
      ...(answer.answeredBy && { answeredBy: answer.answeredBy }),
    };
  }

  /** An answer's content, with its structured object kept whole as a
   *  file when the model reads the result and reads that object cut: a
   *  call of a turn whose answer carries no text and a structured object
   *  past `STRUCTURED_CHARS`. */
  private async wholeStructured(
    invocation: Invocation,
    tool: CoreTool,
    answer: { content: Content[]; structured?: Structured },
    run: ToolRun,
  ): Promise<Content[]> {
    const { content, structured } = answer;
    if (invocation.under !== null || !invocation.session || !structured) return content;
    if (content.some((p) => p.kind === 'text')) return content;
    const json = JSON.stringify(structured);
    if (json.length <= STRUCTURED_CHARS) return content;
    return [
      ...content,
      await run.spill(Buffer.from(json), `${tool.definition.name}.json`, 'application/json'),
    ];
  }

  /** What a body answered, checked against the tool's declared output,
   *  with every asset it names held for the call's owners. */
  private async answered(
    invocation: Invocation,
    tool: CoreTool,
    answer: {
      content: Content[];
      structured?: Structured;
      meta?: Record<string, unknown>;
      view?: { app: string; id: string };
    },
  ): Promise<Settled> {
    const output = tool.declared?.output;
    const who = tool.source ?? invocation.caller;
    if (output) {
      if (!answer.structured) {
        return failed(
          `refused: ${who} answered no structured result, and ${tool.definition.name} declares one`,
        );
      }
      const problem = schemaProblem(output, answer.structured, 'the result');
      if (problem) {
        return failed(`refused: ${who} answered a result its schema does not allow: ${problem}`);
      }
    }
    const refusal = await this.keepAssets(invocation, tool, answer.content);
    if (refusal) return failed(refusal);
    return {
      content: answer.content,
      ...(answer.structured && { structured: answer.structured }),
      ...(answer.meta && { meta: answer.meta }),
      isError: false,
      outcome: 'completed',
      ...(answer.view && { view: answer.view }),
    };
  }

  /** Whom a call's assets are held for: its session, and the app whose
   *  backend made the call or that acts outside any conversation. */
  private ownersOf(invocation: Invocation): [AssetOwner, ...AssetOwner[]] {
    const caller: AssetOwner = { kind: 'app', id: invocation.caller };
    if (!invocation.session) return [caller];
    const session: AssetOwner = { kind: 'session', id: invocation.session.id };
    return invocation.origin === 'app' ? [session, caller] : [session];
  }

  /** References every asset an answer names for the call's owners; an
   *  asset that neither the tool's app nor an owner holds is refused. */
  private async keepAssets(
    invocation: Invocation,
    tool: CoreTool,
    content: Content[],
  ): Promise<string | null> {
    const { assets } = this.options;
    const owners = this.ownersOf(invocation);
    const provider: AssetOwner = { kind: 'app', id: tool.source ?? invocation.caller };
    for (const part of content) {
      if (part.kind !== 'asset') continue;
      const missing = owners.filter((o) => !assets.held(part.asset, o));
      if (missing.length === 0) continue;
      const held = assets.get(part.asset);
      if (!held || (missing.length === owners.length && !assets.held(part.asset, provider))) {
        return `refused: ${tool.definition.name} answered the asset ${part.asset}, which it does not hold`;
      }
      const bytes = await readFile(assets.path(part.asset));
      for (const owner of missing) await assets.publish(bytes, held.mediaType, owner, part.name);
    }
    return null;
  }

  /** What a body runs with. */
  private runOf(
    invocation: Invocation,
    context: CallContext & { call: string },
    at: {
      tool: CoreTool;
      reach: SessionRoot[];
      cwd: string;
      scope: TurnScope | null;
      kept: Kept;
      /** The card the log holds open for the call, on a resumed turn. */
      restore?: Ask;
    },
  ): ToolRun {
    const { assets, bus, ladder, readers, memory, asks, store } = this.options;
    const { scope, kept } = at;
    const session = invocation.session;
    const [owner] = this.ownersOf(invocation);
    return {
      context,
      roots: at.reach,
      signal: invocation.signal,
      contextTokens: scope?.contextTokens ?? OUTSIDE_CONTEXT_TOKENS,
      denyRead: this.options.denyRead,
      app: invocation.app,
      level: () => ladder.levelFor(invocation.app),
      cwd: at.cwd,
      ...(invocation.openedPath && { openedPath: invocation.openedPath }),
      ...(session && {
        onUpdate: (output: string) =>
          bus.emit({ type: 'run.output', session: session.id, callId: invocation.id, output }),
      }),
      spill: async (bytes, name, mediaType) => {
        const asset = await assets.publish(bytes, mediaType, owner, name);
        return { kind: 'asset', asset: asset.id, mediaType, name };
      },
      readAsset: async (id) => {
        if (!assets.held(id, owner)) return null;
        const asset = assets.get(id);
        if (!asset) return null;
        const reference = asset.references.find(
          (r) => r.owner.kind === owner.kind && r.owner.id === owner.id,
        );
        return {
          bytes: await readFile(assets.path(id)),
          mediaType: asset.mediaType,
          ...(reference?.name && { name: reference.name }),
        };
      },
      hasRead: (path) => scope?.hasRead(path) ?? false,
      markRead: (path) => {
        scope?.markRead(path);
        kept.read.push(path);
      },
      wrote: (path) => kept.wrote.push(path),
      charge: (spent) => {
        kept.usage = {
          input: (kept.usage?.input ?? 0) + spent.input,
          output: (kept.usage?.output ?? 0) + spent.output,
        };
      },
      convert: async (extension, name, bytes) => {
        const reader = readers.ownerFor(invocation.app, extension);
        if (!reader) return null;
        const under = this.nested(invocation.id, reader.app, invocation.origin, invocation.signal);
        if (!under) return null;
        return this.hold(under, [...context.chain, { kind: 'app', id: reader.app }], (inner) =>
          readers.convert(reader, extension, name, bytes, inner, under.signal),
        );
      },
      keepPrevious: (path) => memory.keepPrevious(path),
      question: async ({ question, choices }) => {
        // A tree an app's backend started has no person to answer.
        if (!session || !scope) return { unanswered: 'nobody' };
        if (store.summary(session.authoritySession)?.startedBy?.kind === 'app') {
          return { unanswered: 'nobody' };
        }
        const open = at.restore?.kind === 'question' ? at.restore : null;
        const options = open?.options ?? choices.map((label, i) => ({ id: String(i + 1), label }));
        const resolution = open
          ? await asks.restore(open, scope.origin, invocation.signal)
          : await asks.ask({
              session: session.id,
              authoritySession: session.authoritySession,
              turn: session.turn,
              callId: invocation.id,
              kind: 'question',
              principal: { kind: 'app', id: invocation.app },
              chain: invocation.chain,
              facts: { question },
              options,
              origin: scope.origin,
              signal: invocation.signal,
            });
        if (resolution.outcome !== 'answered') return { unanswered: 'stopped' };
        if (!resolution.allow) return { unanswered: 'declined' };
        if (resolution.text) return { text: resolution.text };
        const choice = options.find((o) => o.id === resolution.option)?.label;
        return choice ? { choice } : { unanswered: 'declined' };
      },
      elicit: async ({ message, schema }) => {
        // A tree an app's backend started has no person to answer.
        if (session && store.summary(session.authoritySession)?.startedBy?.kind === 'app') {
          return { action: 'cancel' };
        }
        const card = {
          kind: 'elicitation' as const,
          principal: { kind: 'app', id: invocation.app } as const,
          chain: invocation.chain,
          facts: {
            text: message,
            schema,
            tool: at.tool.definition.name,
            title: at.tool.title,
            ...(at.tool.source && { source: at.tool.source }),
            ...(at.tool.sourceName && { sourceName: at.tool.sourceName }),
          },
          options: [{ id: 'yes', label: 'Send' }],
          signal: invocation.signal,
        };
        // In a running turn the card docks in its conversation; a view's
        // call outside one raises it over the window.
        const resolution =
          session && scope
            ? await asks.ask({
                ...card,
                session: session.id,
                authoritySession: session.authoritySession,
                turn: session.turn,
                callId: invocation.id,
                origin: scope.origin,
              })
            : await asks.askOutside(card);
        if (resolution.outcome !== 'answered') return { action: 'cancel' };
        const content = resolution.content;
        return resolution.allow && content ? { action: 'accept', content } : { action: 'decline' };
      },
      violation: async (facts) => {
        // Only a command asks, and a command runs only inside a
        // conversation.
        const { id, turn, authoritySession } = session!;
        const verdict = await ladder.violation(
          {
            app: invocation.app,
            session: id,
            authoritySession,
            turn,
            callId: invocation.id,
            origin: scope?.origin ?? invocation.origin,
            signal: invocation.signal,
          },
          facts,
        );
        await this.append(
          invocation,
          {
            type: 'consent.decision',
            turn,
            callId: invocation.id,
            decision: verdict.run ? 'run' : 'refused',
            decidedBy: verdict.decidedBy,
            ...(verdict.review && { review: verdict.review }),
            ...(verdict.ask && { ask: verdict.ask }),
            ...(verdict.run && verdict.grant && { grant: verdict.grant }),
            ...(!verdict.run && { reason: verdict.reason }),
          },
          verdict.run && verdict.answeredBy ? verdict.answeredBy : CORE,
        );
        return verdict.run
          ? {
              allowed: true,
              decidedBy: verdict.decidedBy,
              lasting: verdict.grant !== undefined && !verdict.grant.session,
            }
          : { allowed: false, reason: verdict.reason };
      },
    };
  }
}
