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
import type {
  CapabilityEntry,
  MarketEntry,
  ToolDeclaration,
  ToolDefinition,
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
          description: summaryOnly
            ? tool.description.slice(0, SUMMARY_CHARS)
            : tool.description.slice(0, DESCRIPTION_CHARS),
          ...(!summaryOnly && { parameters: tool.input, pin: pinOf(tool) }),
          mutating: tool.mutating,
          outbound: tool.outbound,
          state: enabled ? (record.available ? 'available' : 'unavailable') : 'unenabled',
          ...(!record.available && record.reason && { reason: record.reason }),
          attached: true,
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
        sourceName: t.connector,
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

  /** The status words a line carries beyond its description. */
  private status(entry: CapabilityEntry): string {
    if (entry.state === 'listed') return ' (not installed: suggested)';
    if (entry.state === 'unenabled') return ' (not enabled)';
    if (entry.state === 'pending') return ' (waiting for the person to accept it)';
    if (entry.state === 'unavailable') return ' (unavailable)';
    if (!entry.attached) return ' (not attached to this app)';
    return '';
  }

  private line(entry: CapabilityEntry): string {
    return `${entry.name} — ${firstSentence(entry.description)}${this.status(entry)}`;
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

  /** Names and one line each for every query, five by default. */
  search(caller: string, queries: string[], limit = SEARCH_DEFAULT): string {
    const entries = this.entries(caller).filter((e) => e.kind === 'tool');
    const cap = Math.max(1, Math.min(SEARCH_MAX, limit));
    const hits = new Map<string, CapabilityEntry>();
    for (const query of queries) {
      for (const row of rank(
        entries.map((e) => this.rowOf(e)),
        query,
        cap,
      )) {
        const entry = entries.find((e) => e.name === row.name)!;
        hits.set(entry.name, entry);
      }
    }
    if (hits.size === 0) return this.sources(entries);
    return [...hits.values()]
      .slice(0, cap)
      .map((e) => this.line(e))
      .join('\n');
  }

  /** The full schemas of installed tools, recorded as described for the
   *  session; a listing or an unenabled app answers its summary. */
  describe(caller: string, session: string, names: string[]): string {
    const entries = this.entries(caller);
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
        out.push(`${name}${this.status(entry)}: ${entry.description}`);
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
            ...(this.status(entry) && { status: this.status(entry).trim().slice(1, -1) }),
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
   * The listing layer: every deferred tool as one line under a budget,
   * grouped by source, degrading to names only and then to per-source
   * counts when it does not fit. Empty with nothing to list.
   */
  listing(caller: string, budget: number): { text: string; count: number } {
    const entries = this.entries(caller).filter((e) => e.kind === 'tool');
    if (entries.length === 0) return { text: '', count: 0 };
    const head =
      'Tools you can find and call through the bridge: search with tool_search, load a schema with tool_describe, then call with tool_call.';
    const bySource = new Map<string, CapabilityEntry[]>();
    for (const e of entries) bySource.set(e.source, [...(bySource.get(e.source) ?? []), e]);
    const full = [...bySource].map(([source, rows]) => [
      `${source}:`,
      ...rows.map((e) => `- ${this.line(e)}`),
    ]);
    const names = [...bySource].map(([source, rows]) => [
      `${source}: ${rows.map((e) => e.name + (this.status(e) ? '*' : '')).join(', ')}`,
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
