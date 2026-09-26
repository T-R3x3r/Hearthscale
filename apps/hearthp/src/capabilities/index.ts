/**
 * The capability catalogue: every tool an enabled app offers to other
 * apps, every connector's tools attached or not, and the tools the
 * Marketplace lists for packages that are not installed, each with its
 * availability, its attachment to the calling app and its pin status,
 * discoverable before any consent. Private tools stay absent; a listing
 * that is not installed and an app whose enable card is unanswered carry
 * a summary and no schema. Discovery never invokes tool code. The
 * catalogue is read fresh on every question, so an app installed, a
 * connector reconnected or a listing refreshed is in the next answer.
 *
 * The model sees a tool as `<source>_<name>`; the wire name of an app's
 * tool is `app:<id>/<name>` and a connector's `connector:<id>/<tool>`.
 */
import { createHash } from 'node:crypto';
import {
  isPlugin,
  type CapabilityEntry,
  type MarketEntry,
  type ToolDeclaration,
  type ToolDefinition,
} from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { ConnectorSupervisor } from '../connectors/connectors.ts';
import { tokensOf } from '../session/estimate.ts';
import { rank, type SearchRow } from './search.ts';

/** The most words one search or listing line carries of a description. */
const LINE_CHARS = 60;
/** A summary of a listing or an unenabled app is clipped to this. */
const SUMMARY_CHARS = 200;
/** An enabled capability's description is clipped to this. */
const DESCRIPTION_CHARS = 400;
const SEARCH_DEFAULT = 5;
const SEARCH_MAX = 25;
/** The listing's share of the window, and its ceilings: one for the
 *  lines, a smaller one under which every callable schema is held whole. */
const LISTING_SHARE = 0.05;
const LISTING_MAX_TOKENS = 4_000;
const SCHEMAS_MAX_TOKENS = 1_500;

/** What a search answers: the lines for the model, and the packages to
 *  suggest when every tool it found is in one that is not installed. */
export interface SearchAnswer {
  text: string;
  suggest: { source: string; name: string }[];
}

/** A tool the calling app can call now, as the model names and calls it. */
export interface Callable {
  name: string;
  source: string;
  sourceName: string;
  connector: boolean;
  signature: string;
}

export interface CapabilitiesOptions {
  catalogue: AppCatalogue;
  connectors: ConnectorSupervisor;
  /** The Marketplace entries in force. */
  listed(): MarketEntry[];
}

/** The pin of a declared tool: its name, description, schemas and flags. */
export function pinOf(tool: ToolDeclaration): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        name: tool.name,
        description: tool.description,
        input: tool.input,
        output: tool.output ?? null,
        mutating: tool.mutating,
        outbound: tool.outbound,
      }),
    )
    .digest('hex');
}

function pinOfConnectorTool(description: string, parameters: Record<string, unknown>): string {
  return createHash('sha256').update(JSON.stringify({ description, parameters })).digest('hex');
}

function firstSentence(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const cut = flat.search(/[.!?](\s|$)/);
  const sentence = cut === -1 ? flat : flat.slice(0, cut + 1);
  return sentence.length > LINE_CHARS ? `${sentence.slice(0, LINE_CHARS - 1)}…` : sentence;
}

type Schema = Record<string, unknown>;

/** A property's type as a signature writes it: `string[]` for an array. */
function typeOf(schema: Schema): string {
  const type = Array.isArray(schema.type)
    ? (schema.type as string[]).join(' | ')
    : typeof schema.type === 'string'
      ? schema.type
      : 'any';
  if (type === 'array' && schema.items && typeof schema.items === 'object') {
    return `${typeOf(schema.items as Schema)}[]`;
  }
  return type;
}

/** How a model calls a tool: `name(a: string, b?: number)`; a tool known
 *  only by its summary is its name. */
export function signatureOf(entry: CapabilityEntry): string {
  if (!entry.parameters) return entry.name;
  const properties = (entry.parameters.properties ?? {}) as Record<string, Schema>;
  const required = new Set((entry.parameters.required as string[] | undefined) ?? []);
  const params = Object.entries(properties).map(
    ([name, schema]) => `${name}${required.has(name) ? '' : '?'}: ${typeOf(schema)}`,
  );
  return `${entry.name}(${params.join(', ')})`;
}

/** A value of a property's type, for a written-out example call. */
function sampleOf(schema: Schema): unknown {
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return schema.enum[0];
  switch (typeOf(schema)) {
    case 'string':
      return '…';
    case 'number':
    case 'integer':
      return 1;
    case 'boolean':
      return true;
    case 'object':
      return {};
    default:
      return typeOf(schema).endsWith('[]') ? [] : null;
  }
}

/** One call of a tool in words: its name and its arguments. */
function exampleCall(entry: CapabilityEntry): string {
  const properties = (entry.parameters?.properties ?? {}) as Record<string, Schema>;
  const required = (entry.parameters?.required as string[] | undefined) ?? [];
  const args = Object.fromEntries(required.map((name) => [name, sampleOf(properties[name] ?? {})]));
  return `For example, call the tool ${entry.name} with the arguments ${JSON.stringify(args)}.`;
}

/** Whether the calling app can call an entry now. */
function isCallable(entry: CapabilityEntry): boolean {
  return (
    entry.kind === 'tool' &&
    entry.state === 'available' &&
    entry.attached &&
    entry.parameters !== undefined &&
    entry.pin !== undefined
  );
}

export class Capabilities {
  /** What each session described, by model name → pin, so a call against
   *  a schema described before it changed is refused. */
  private readonly described = new Map<string, Map<string, string>>();

  constructor(private readonly options: CapabilitiesOptions) {}

  /** Every entry, seen from the calling app. */
  entries(caller: string): CapabilityEntry[] {
    const out: CapabilityEntry[] = [];
    const { catalogue, connectors } = this.options;
    const installed = new Set<string>();
    for (const record of catalogue.records()) {
      installed.add(record.id);
      const manifest = record.manifest;
      const enabled = record.state === 'enabled';
      const summaryOnly = !enabled;
      for (const name of manifest.capabilities?.tools ?? []) {
        const tool = manifest.tools?.find((t) => t.name === name);
        if (!tool) continue;
        out.push({
          id: `app:${record.id}/${name}`,
          name: `${record.id}_${name}`,
          kind: 'tool',
          source: record.id,
          sourceName: manifest.name,
          title: tool.title,
          ...(tool.icon && { icon: tool.icon }),
          description: summaryOnly
            ? tool.description.slice(0, SUMMARY_CHARS)
            : tool.description.slice(0, DESCRIPTION_CHARS),
          ...(!summaryOnly && { parameters: tool.input, pin: pinOf(tool) }),
          mutating: tool.mutating,
          outbound: tool.outbound,
          state: enabled ? (record.available ? 'available' : 'unavailable') : 'unenabled',
          ...(!record.available && record.reason && { reason: record.reason }),
          attached: !isPlugin(manifest) || catalogue.attached(record.id, caller),
        });
      }
      for (const view of manifest.capabilities?.views ?? []) {
        out.push({
          id: `app:${record.id}/view:${view.id}`,
          name: `${record.id}_${view.id}`,
          kind: 'view',
          source: record.id,
          sourceName: manifest.name,
          title: view.title,
          description: `A view of ${manifest.name}: ${view.title}.`,
          mutating: false,
          outbound: false,
          state: enabled ? 'available' : 'unenabled',
          attached: true,
        });
      }
      for (const folder of manifest.capabilities?.skills ?? []) {
        out.push({
          id: `app:${record.id}/skills:${folder}`,
          name: `${record.id}_skills`,
          kind: 'skills',
          source: record.id,
          sourceName: manifest.name,
          title: 'Skills',
          description: `Skills ${manifest.name} offers as text, from its folder ${folder}.`,
          mutating: false,
          outbound: false,
          state: enabled ? 'available' : 'unenabled',
          attached: true,
        });
      }
    }
    for (const t of connectors.tools(caller)) {
      const attached = connectors.attached(caller, t.connector);
      out.push({
        id: `connector:${t.connector}/${t.tool.name}`,
        name: t.definition.name,
        kind: 'tool',
        source: t.connector,
        sourceName: t.connectorName,
        title: t.tool.name,
        description: t.tool.description,
        parameters: t.tool.inputSchema,
        pin: pinOfConnectorTool(t.tool.description, t.tool.inputSchema),
        mutating: t.mutating,
        outbound: true,
        state: t.pending ? 'pending' : t.available ? 'available' : 'unavailable',
        attached,
      });
    }
    for (const entry of this.options.listed()) {
      if (entry.kind !== 'app' && entry.kind !== 'plugin') continue;
      if (installed.has(entry.id)) continue;
      for (const tool of entry.capabilities?.tools ?? []) {
        out.push({
          id: `app:${entry.id}/${tool.name}`,
          name: `${entry.id}_${tool.name}`,
          kind: 'tool',
          source: entry.id,
          sourceName: entry.name,
          title: tool.title,
          description: tool.summary.slice(0, SUMMARY_CHARS),
          mutating: tool.mutating,
          outbound: tool.outbound,
          state: 'listed',
          attached: false,
        });
      }
    }
    return out;
  }

  private rowOf(entry: CapabilityEntry): SearchRow {
    return {
      name: entry.name,
      source: entry.sourceName,
      description: entry.description,
      parameters: Object.keys((entry.parameters?.properties as object | undefined) ?? {}),
    };
  }

  /** An app's name, for the words a model reads. */
  private nameOf(app: string): string {
    return this.options.catalogue.manifest(app)?.name ?? app;
  }

  /** The status words a line carries beyond its description. */
  private status(entry: CapabilityEntry, callerName: string): string {
    if (entry.state === 'listed') return ' (not installed: suggested)';
    if (entry.state === 'unenabled') return ' (not enabled)';
    if (entry.state === 'pending') return ' (waiting for the person to accept it)';
    if (entry.state === 'unavailable') return ' (unavailable)';
    if (!entry.attached) return ` (not attached to ${callerName})`;
    return '';
  }

  private line(entry: CapabilityEntry, callerName: string): string {
    return `${signatureOf(entry)}: ${firstSentence(entry.description)}${this.status(entry, callerName)}`;
  }

  /** The sources of the catalogue, for a search that matched nothing. */
  private sources(entries: CapabilityEntry[]): string {
    const bySource = new Map<string, number>();
    for (const e of entries) bySource.set(e.source, (bySource.get(e.source) ?? 0) + 1);
    if (bySource.size === 0) return 'No tools are available through the bridge.';
    return `No tool matched. The sources are: ${[...bySource]
      .map(([s, n]) => `${s} (${n})`)
      .join(', ')}.`;
  }

  /** A signature and one line each for every query, five by default.
   *  When the best match of a query is in a package that is not
   *  installed, the answer says the person can install it, and names the
   *  package to suggest. */
  search(caller: string, queries: string[], limit = SEARCH_DEFAULT): SearchAnswer {
    const entries = this.entries(caller).filter((e) => e.kind === 'tool');
    const cap = Math.max(1, Math.min(SEARCH_MAX, limit));
    const hits = new Map<string, CapabilityEntry>();
    const packages = new Map<string, string>();
    for (const query of queries) {
      const ranked = rank(
        entries.map((e) => this.rowOf(e)),
        query,
        cap,
      ).map((row) => entries.find((e) => e.name === row.name)!);
      for (const entry of ranked) hits.set(entry.name, entry);
      const best = ranked[0];
      if (best?.state === 'listed') packages.set(best.source, best.sourceName);
    }
    if (hits.size === 0) return { text: this.sources(entries), suggest: [] };
    const callerName = this.nameOf(caller);
    const lines = [...hits.values()]
      .slice(0, cap)
      .map((e) => this.line(e, callerName))
      .join('\n');
    if (packages.size === 0) return { text: lines, suggest: [] };
    const names = [...packages.values()].join(', ');
    const one = packages.size === 1;
    return {
      text: `${lines}\n${names} ${one ? 'is' : 'are'} not installed. The person can install ${one ? 'it' : 'them'} from the suggestion in the chat; call the tool after that.`,
      suggest: [...packages].map(([source, name]) => ({ source, name })),
    };
  }

  /** The full schemas of installed tools, recorded as described for the
   *  session; a listing or an unenabled app answers its summary. */
  describe(caller: string, session: string, names: string[]): string {
    const entries = this.entries(caller);
    const callerName = this.nameOf(caller);
    const held = this.described.get(session) ?? new Map<string, string>();
    this.described.set(session, held);
    const out: string[] = [];
    for (const name of names) {
      const entry = entries.find((e) => e.name === name);
      if (!entry) {
        out.push(`${name}: there is no such tool; search for it with tool_search.`);
        continue;
      }
      if (entry.kind !== 'tool') {
        out.push(`${name}: a ${entry.kind}, not a tool: ${entry.description}`);
        continue;
      }
      if (!entry.parameters || !entry.pin) {
        out.push(`${name}${this.status(entry, callerName)}: ${entry.description}`);
        continue;
      }
      held.set(name, entry.pin);
      out.push(
        JSON.stringify(
          {
            name: entry.name,
            description: entry.description,
            parameters: entry.parameters,
            mutating: entry.mutating,
            outbound: entry.outbound,
            ...(this.status(entry, callerName) && {
              status: this.status(entry, callerName).trim().slice(1, -1),
            }),
          },
          null,
          1,
        ),
      );
    }
    return out.join('\n');
  }

  /** What the session described a name as, or null. */
  describedPin(session: string, name: string): string | null {
    return this.described.get(session)?.get(name) ?? null;
  }

  /** Records a tool as described with its current pin: a call checked
   *  against the current schema counts as a describe. */
  markDescribed(session: string, name: string, pin: string): void {
    const held = this.described.get(session) ?? new Map<string, string>();
    held.set(name, pin);
    this.described.set(session, held);
  }

  /** The tools the calling app can call now, with their signatures. */
  callable(caller: string): Callable[] {
    return this.entries(caller)
      .filter(isCallable)
      .map((e) => ({
        name: e.name,
        source: e.source,
        sourceName: e.sourceName,
        connector: e.id.startsWith('connector:'),
        signature: signatureOf(e),
      }));
  }

  /** The tool definitions the session has loaded, for the harness view. */
  loaded(session: string): string[] {
    return [...(this.described.get(session)?.keys() ?? [])];
  }

  forget(session: string): void {
    this.described.delete(session);
  }

  /** One entry by the name the model uses. */
  resolve(caller: string, name: string): CapabilityEntry | null {
    return this.entries(caller).find((e) => e.name === name && e.kind === 'tool') ?? null;
  }

  /** The definition of an installed tool, for a call. */
  definitionOf(entry: CapabilityEntry): ToolDefinition | null {
    if (!entry.parameters) return null;
    return { name: entry.name, description: entry.description, parameters: entry.parameters };
  }

  /**
   * The listing layer for a window. When the schemas of every tool the app
   * can call fit a small budget, they are held whole and need no
   * describe; otherwise every deferred tool is one line under a budget,
   * grouped by source, degrading to names only and then to per-source
   * counts when it does not fit. Empty with nothing to list.
   */
  listing(caller: string, window: number): { text: string; count: number } {
    const entries = this.entries(caller).filter((e) => e.kind === 'tool');
    if (entries.length === 0) return { text: '', count: 0 };
    const callerName = this.nameOf(caller);
    const budget = Math.min(Math.floor(window * LISTING_SHARE), LISTING_MAX_TOKENS);
    const schemaBudget = Math.min(Math.floor(window * LISTING_SHARE), SCHEMAS_MAX_TOKENS);
    const callable = entries.filter(isCallable);
    const example = exampleCall(callable[0] ?? entries[0]!);
    const schemas = callable.map((e) =>
      JSON.stringify({ name: e.name, description: e.description, parameters: e.parameters }),
    );
    if (callable.length > 0 && tokensOf(schemas.join('\n')) <= schemaBudget) {
      const others = entries.filter((e) => !isCallable(e));
      const text = [
        `Tools you call with tool_call; no describe is needed. ${example}`,
        ...schemas,
        ...(others.length > 0
          ? [
              'Other tools, not ready to call:',
              ...others.map((e) => `- ${this.line(e, callerName)}`),
            ]
          : []),
      ].join('\n');
      return { text, count: entries.length };
    }
    const head = `Tools you can find and call through the bridge: search with tool_search, load a schema with tool_describe when you need it, then call with tool_call. ${example}`;
    const bySource = new Map<string, CapabilityEntry[]>();
    for (const e of entries) bySource.set(e.source, [...(bySource.get(e.source) ?? []), e]);
    const full = [...bySource].map(([source, rows]) => [
      `${source}:`,
      ...rows.map((e) => `- ${this.line(e, callerName)}`),
    ]);
    const names = [...bySource].map(([source, rows]) => [
      `${source}: ${rows.map((e) => e.name + (this.status(e, callerName) ? '*' : '')).join(', ')}`,
    ]);
    const counts = [...bySource].map(([source, rows]) => [
      `${source} (${rows.length} tools): ${firstSentence(this.purposeOf(source, rows))}`,
    ]);
    for (const shape of [full, names, counts]) {
      const text = [head, ...shape.flat()].join('\n');
      if (tokensOf(text) <= budget) return { text, count: entries.length };
    }
    return { text: [head, ...counts.flat()].join('\n'), count: entries.length };
  }

  private purposeOf(source: string, rows: CapabilityEntry[]): string {
    const app = this.options.catalogue.manifest(source);
    if (app) return app.description;
    const listed = this.options.listed().find((e) => e.id === source);
    if (listed) return listed.description;
    return rows[0]?.description ?? source;
  }
}
