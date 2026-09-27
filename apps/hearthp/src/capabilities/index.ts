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
} from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { toolPin, type ConnectorSupervisor } from '../connectors/connectors.ts';
import { tokensOf } from '../session/estimate.ts';
import { declarationOf, sampleArguments, signatureOf, typeOf } from './schema-text.ts';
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

/** What a search answers: the definitions for the model, the names of
 *  the tools it can call among them, and the packages to suggest when the
 *  best match of a query is in one that is not installed. */
export interface SearchAnswer {
  text: string;
  found: string[];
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
function pinOf(tool: ToolDeclaration): string {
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

function firstSentence(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const cut = flat.search(/[.!?](\s|$)/);
  const sentence = cut === -1 ? flat : flat.slice(0, cut + 1);
  return sentence.length > LINE_CHARS ? `${sentence.slice(0, LINE_CHARS - 1)}…` : sentence;
}

/** One call of a tool in words: its name and its arguments. */
function exampleCall(entry: CapabilityEntry): string {
  return `For example, call the tool ${entry.name} with the arguments ${JSON.stringify(sampleArguments(entry.parameters))}.`;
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
          ...(!summaryOnly && {
            parameters: tool.input,
            ...(tool.output && { output: tool.output }),
            pin: pinOf(tool),
          }),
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
        ...(t.tool.outputSchema && { output: t.tool.outputSchema }),
        pin: toolPin(t.tool),
        mutating: t.mutating,
        outbound: true,
        state: t.pending ? 'pending' : t.available ? 'available' : 'unavailable',
        ...(t.tool.problem && { reason: t.tool.problem }),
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
    const output = entry.output ? ` → ${typeOf(entry.output)}` : '';
    return `${signatureOf(entry.name, entry.parameters)}${output}: ${firstSentence(entry.description)}${this.status(entry, callerName)}`;
  }

  /** An entry's whole definition, with its status; one known only by
   *  its summary is its line. */
  private definition(entry: CapabilityEntry, callerName: string): string {
    if (!entry.parameters) return this.line(entry, callerName);
    const status = this.status(entry, callerName).trim();
    return [
      declarationOf({
        name: entry.name,
        description: entry.description,
        parameters: entry.parameters,
        ...(entry.output && { output: entry.output }),
      }),
      ...(status ? [`// ${status.slice(1, -1)}`] : []),
    ].join('\n');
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

  /** The whole definition of each match of every query, five by
   *  default; a match from a package that is not installed is its summary.
   *  When the best match of a query is in such a package, the answer says
   *  the person can install it, and names the package to suggest. */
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
    if (hits.size === 0) return { text: this.sources(entries), found: [], suggest: [] };
    const callerName = this.nameOf(caller);
    const matches = [...hits.values()].slice(0, cap);
    const lines = matches.map((e) => this.definition(e, callerName)).join('\n\n');
    const found = matches.filter(isCallable).map((e) => e.name);
    if (packages.size === 0) return { text: lines, found, suggest: [] };
    const names = [...packages.values()].join(', ');
    const one = packages.size === 1;
    return {
      found,
      text: `${lines}\n${names} ${one ? 'is' : 'are'} not installed. The person can install ${one ? 'it' : 'them'} from the suggestion in the chat; call the tool after that.`,
      suggest: [...packages].map(([source, name]) => ({ source, name })),
    };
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
        signature: signatureOf(e.name, e.parameters),
      }));
  }

  /** One entry by the name the model uses. */
  resolve(caller: string, name: string): CapabilityEntry | null {
    return this.entries(caller).find((e) => e.name === name && e.kind === 'tool') ?? null;
  }

  /**
   * The listing layer for a window. When the definitions of every tool the
   * app can call fit a small budget, they are held whole; otherwise every
   * deferred tool is one line with its output type under a budget,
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
    const definitions = callable.map((e) => this.definition(e, callerName)).join('\n\n');
    if (callable.length > 0 && tokensOf(definitions) <= schemaBudget) {
      const others = entries.filter((e) => !isCallable(e));
      const text = [
        `Tools you call with tool_call. ${example}`,
        definitions,
        ...(others.length > 0
          ? [
              'Other tools, not ready to call:',
              ...others.map((e) => `- ${this.line(e, callerName)}`),
            ]
          : []),
      ].join('\n');
      return { text, count: entries.length };
    }
    const head = `Tools you can find and call through the bridge: tool_search answers each one's whole definition, and tool_call calls it. ${example}`;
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
