/**
 * A capability call: the provider is found by the tool's source, the
 * arguments are checked against the schema the caller described, and
 * the call runs on the provider's host or the connector's client with a
 * chain that names the caller and the provider. A connector tool runs
 * only for an app the person attached the connector to; a listing that
 * is not installed answers "not installed" and a suggestion frame. A
 * nested call from a provider adds a hop and stops at depth three.
 */
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type {
  CapabilityEntry,
  CallContext,
  Content,
  Origin,
  PlatformEvent,
  PrincipalRef,
  ReviewRecord,
} from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { HostSupervisor } from '../apps/hosts.ts';
import type { GrantStore } from '../authority/grants.ts';
import type { LevelStore } from '../authority/levels.ts';
import type { ConnectorSupervisor } from '../connectors/connectors.ts';
import type { Asks } from '../consent/asks.ts';
import { reviewRuns, unreviewed } from '../consent/ladder.ts';
import type { AssetStore } from '../session/assets.ts';
import type { CoreTool, ToolRun } from '../tools/types.ts';
import { text } from '../tools/types.ts';
import type { Capabilities } from './index.ts';
import { schemaProblem } from './schema.ts';

/** How many hops a chain of capability calls may carry. */
const MAX_DEPTH = 3;

export interface CallDeps {
  capabilities: Capabilities;
  catalogue: AppCatalogue;
  hosts: HostSupervisor;
  connectors: ConnectorSupervisor;
  assets: AssetStore;
  asks: Asks;
  levels: LevelStore;
  grants: GrantStore;
  emit(event: PlatformEvent): void;
  /** One reviewer turn for an act outside any conversation; throws where
   *  no review could be obtained. */
  review(app: string, session: null, action: string, signal: AbortSignal): Promise<ReviewRecord>;
}

/** A call made outside a turn: from a surface, a realm, a backend or a
 *  view. `activation` is set for a click inside a view, with the label of
 *  the control the view reported. */
export interface OutsideCall {
  caller: string;
  name: string;
  input: Record<string, unknown>;
  chain: PrincipalRef[];
  origin: Origin;
  by: PrincipalRef;
  signal: AbortSignal;
  activation?: { label?: string };
}

/**
 * A capability call with no turn to draw a card in, at the level of the
 * app the person acts in or whose backend calls. A call that neither
 * changes nor reaches out runs, as does one the app holds a pinned grant
 * for. Otherwise Bypass all permissions and Full access run it; Auto runs
 * a click in a view, which is the person's act, and a call that reaches
 * out without changing anything, and sends a change made outside any
 * conversation to the reviewer; Supervised raises a card outside any
 * session, with "always" minting the pinned grant. An app without an
 * agent has no level, and runs only what its grants cover.
 */
export async function callCapability(
  deps: CallDeps,
  call: OutsideCall,
): Promise<{ content: Content[]; refusal?: string }> {
  const entry = deps.capabilities.resolve(call.caller, call.name);
  if (!entry) return { content: [], refusal: `there is no tool named "${call.name}"` };
  const refused = callRefusal(
    entry,
    deps.catalogue.manifest(call.caller)?.name ?? call.caller,
    call.chain,
  );
  if (refused) return { content: [], refusal: refused };
  const problem = entry.parameters ? schemaProblem(entry.parameters, call.input) : null;
  if (problem) return { content: [], refusal: problem };
  const principal: PrincipalRef = { kind: 'app', id: call.caller };
  const provider: PrincipalRef | null = entry.id.startsWith('connector:')
    ? null
    : { kind: 'app', id: entry.source };
  const right = entry.id.startsWith('connector:')
    ? ('connector' as const)
    : ('capability' as const);
  const granted =
    entry.pin !== undefined &&
    deps.grants
      .forPrincipal(principal)
      .some((g) => g.right === right && g.subject === entry.id && g.pin === entry.pin);
  if (!granted && (entry.mutating || entry.outbound)) {
    const refusal = await consent(deps, call, entry, principal, provider, right);
    if (refusal) return { content: [], refusal };
  }
  const context: CallContext = {
    principal,
    origin: call.origin,
    chain: [...call.chain, ...(provider ? [provider] : [])],
    call: randomUUID(),
  };
  const result = await runCapability(deps, entry, call.input, context, call.signal);
  if (result.isError) {
    return {
      content: [],
      refusal:
        result.content.map((c) => (c.kind === 'text' ? c.text : '')).join('\n') ||
        `${call.name} reported an error`,
    };
  }
  return { content: result.content };
}

/** The consent a call outside a turn needs before it changes something or
 *  reaches out: null to run, or the refusal in words. */
async function consent(
  deps: CallDeps,
  call: OutsideCall,
  entry: CapabilityEntry,
  principal: PrincipalRef,
  provider: PrincipalRef | null,
  right: 'connector' | 'capability',
): Promise<string | null> {
  const app = deps.catalogue.manifest(call.caller);
  if (!app?.agent) {
    return `refused: ${app?.name ?? call.caller} has no agent, so it runs only what the person granted it, and ${entry.title} is not granted`;
  }
  const level = deps.levels.levelFor(call.caller);
  if (level === 'bypass' || level === 'skip') return null;
  if (level === 'auto') {
    if (call.activation || !entry.mutating) return null;
    let review: ReviewRecord;
    try {
      review = await deps.review(
        call.caller,
        null,
        `The tool "${entry.title}" of ${entry.sourceName}, with the arguments:\n${JSON.stringify(call.input).slice(0, 1500)}`,
        call.signal,
      );
    } catch (e) {
      return unreviewed(e);
    }
    return reviewRuns(review) ? null : `refused by the review: ${review.reason}`;
  }
  const answer = await deps.asks.askOutside({
    kind: 'tool',
    principal,
    chain: [principal, ...(provider ? [provider] : [])],
    facts: {
      tool: call.name,
      title: entry.title,
      source: entry.source,
      arguments: JSON.stringify(call.input).slice(0, 1500),
      ...(call.activation?.label && { label: call.activation.label }),
    },
    options: [
      { id: 'once', label: 'Allow once' },
      ...(entry.pin
        ? [
            {
              id: 'always',
              label: `Always allow ${entry.title}`,
              grant: {
                principal,
                right,
                subject: entry.id,
                scope: 'always' as const,
                pin: entry.pin,
              },
            },
          ]
        : []),
    ],
  });
  return answer.allow ? null : 'The person did not allow this call.';
}

/** The refusal a call earns before it runs, or null. */
export function callRefusal(
  entry: CapabilityEntry,
  callerName: string,
  chain: PrincipalRef[],
): string | null {
  if (chain.length > MAX_DEPTH)
    return `refused: a chain of capability calls stops at depth ${MAX_DEPTH}`;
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

/** Runs one call on its provider. */
export async function runCapability(
  deps: CallDeps,
  entry: CapabilityEntry,
  args: Record<string, unknown>,
  context: CallContext,
  signal: AbortSignal,
  onUpdate?: (output: string) => void,
): Promise<{ content: Content[]; isError: boolean; view?: { app: string; id: string } }> {
  if (entry.id.startsWith('connector:')) {
    const [connector, tool] = entry.id.slice('connector:'.length).split('/') as [string, string];
    const result = await deps.connectors.call(connector, tool, args, signal, onUpdate);
    return { content: result.content, isError: result.isError };
  }
  const provider = entry.source;
  const manifest = deps.catalogue.manifest(provider);
  const declared = manifest?.tools?.find(
    (t) => t.name === entry.title || `${provider}_${t.name}` === entry.name,
  );
  if (!manifest || !declared) throw new Error(`${provider} no longer declares ${entry.name}`);
  const answer = await deps.hosts.execute(provider, declared, args, context, signal, onUpdate);
  if (declared.output) {
    const json = answer.content.find((c) => c.kind === 'json');
    const problem = json ? schemaProblem(declared.output, json.json, 'the result') : null;
    if (problem) {
      return {
        content: text(
          `refused: ${provider} answered a result its schema does not allow: ${problem}`,
        ),
        isError: true,
      };
    }
  }
  // An asset the provider answered is referenced for the caller's session.
  const session = context.session;
  if (session) {
    for (const part of answer.content) {
      if (part.kind !== 'asset') continue;
      const held = deps.assets.get(part.asset);
      if (!held) continue;
      await deps.assets.publish(
        await readFile(deps.assets.path(part.asset)),
        held.mediaType,
        { kind: 'session', id: session },
        part.name,
      );
    }
  }
  // A view rides only when it is the one the tool declares, so a card
  // never shows less than the result renders through.
  const view =
    answer.view !== undefined && answer.view === declared.view
      ? { app: provider, id: declared.view }
      : undefined;
  return { content: answer.content, isError: false, ...(view && { view }) };
}

/**
 * The core tool the loop runs for one `tool_call` entry: the ladder,
 * the cards and the transcript see the underlying name, its flags and
 * its source.
 */
export function deferredTool(deps: CallDeps, entry: CapabilityEntry, caller: string): CoreTool {
  const provider: PrincipalRef = entry.id.startsWith('connector:')
    ? { kind: 'app', id: caller }
    : { kind: 'app', id: entry.source };
  return {
    definition: deps.capabilities.definitionOf(entry) ?? {
      name: entry.name,
      description: entry.description,
      parameters: { type: 'object', properties: {} },
    },
    title: entry.title,
    mutating: entry.mutating,
    outbound: entry.outbound,
    target: () => null,
    source: entry.source,
    ...(entry.pin && {
      capability: {
        right: entry.id.startsWith('connector:') ? ('connector' as const) : ('capability' as const),
        subject: entry.id,
        pin: entry.pin,
      },
    }),
    chain: entry.id.startsWith('connector:') ? [] : [provider],
    ...(entry.id.startsWith('app:') && !entry.id.startsWith('connector:')
      ? { executor: () => deps.hosts.instanceOf(entry.source) }
      : {}),
    async body(args: Record<string, unknown>, run: ToolRun) {
      const context: CallContext = {
        ...run.context,
        chain: [...run.context.chain, ...(entry.id.startsWith('connector:') ? [] : [provider])],
      };
      const result = await runCapability(deps, entry, args, context, run.signal, run.onUpdate);
      if (result.view && !result.isError) return { content: result.content, view: result.view };
      if (result.isError) {
        const words = result.content.map((c) => (c.kind === 'text' ? c.text : '')).join('\n');
        throw new Error(words || `${entry.name} reported an error`);
      }
      return result.content;
    },
  };
}
