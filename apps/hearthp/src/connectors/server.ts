/**
 * One MCP server the platform holds a connection to: a connector, or a
 * server an app's manifest names in `mcp`. The connection keeps its state,
 * starts again with a backoff when it is lost, lists the server's tools
 * with what their annotations and `_meta.ui` say, calls them, reads the
 * server's resources and its `ui://` views, and passes the forms the
 * server asks the person to fill to the call that is running.
 *
 * The client declares form elicitation twice: the standard
 * `elicitation.form` and OpenAI's `extensions["openai/elicitation"].form`,
 * whose requests arrive as `openai/elicitation/create`. Both become one
 * `elicitation` card.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import {
  ElicitRequestSchema,
  ResourceListChangedNotificationSchema,
  ToolListChangedNotificationSchema,
  type JSONRPCMessage,
  type ReadResourceResult,
} from '@modelcontextprotocol/sdk/types.js';
import { schemaError } from '@hearthscale/contract';
import type { ConnectorState, Content, Structured } from '@hearthscale/contract';
import type { LocalLog } from '../boot/log.ts';
import type { Environment } from '../env/provider.ts';

const BACKOFF_MIN_MS = 1_000;
const BACKOFF_MAX_MS = 60_000;
const BACKOFF_TRIES = 10;
/** A server that has never connected fails in seconds, not minutes,
 *  after this many starts: a bad entry or address does not fix itself. */
const FIRST_CONNECT_TRIES = 3;
const FIRST_CONNECT_DELAY_MS = 2_000;
export const CONNECT_TIMEOUT_MS = 30_000;
const CALL_TIMEOUT_MS = 120_000;
/** The most of one result the model reads; the rest is kept as an asset. */
const RESULT_CHARS = 50_000;
/** Descriptions are clipped before they enter any index or prompt. */
const DESCRIPTION_CHARS = 400;

/** OpenAI's form elicitation: its capability key and its request. */
const OPENAI_ELICITATION = 'openai/elicitation';
const OPENAI_ELICITATION_CREATE = 'openai/elicitation/create';

/** The MIME type of an MCP Apps view document. */
const VIEW_MIME = 'text/html;profile=mcp-app';

/** The display modes a view may take, as MCP Apps names them. */
export type McpViewMode = 'inline' | 'fullscreen';
const VIEW_MODES: readonly McpViewMode[] = ['inline', 'fullscreen'];

/** One tool as the server lists it. */
export interface LiveTool {
  name: string;
  /** The words a person reads for it: its title, else its name. */
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  /** The server's `readOnlyHint`. */
  readOnly: boolean;
  /** The server's `openWorldHint`, which MCP takes as true when absent. */
  openWorld: boolean;
  /** Who may call it, as `_meta.ui.visibility` names them: `model`, an
   *  agent; `app`, the server's own views. Both when absent. */
  visibility: ('model' | 'app')[];
  /** The `ui://` view that renders its results, from `_meta.ui.resourceUri`. */
  view?: string;
  /** Why the tool cannot be called: a schema that does not compile, or an
   *  output schema that is not an object schema. */
  problem?: string;
}

/** A `ui://` view as its server serves it: the whole document and what
 *  its `_meta.ui` asks of the host. */
export interface McpView {
  html: string;
  csp: {
    connectDomains: string[];
    resourceDomains: string[];
    frameDomains: string[];
    baseUriDomains: string[];
  };
  prefersBorder?: boolean;
  /** The origin the view asks to run on. */
  domain?: string;
  /** The modes the host offers, narrowed to the ones the resource's
   *  `_meta["openai/ui"].availableDisplayModes` names. */
  modes: McpViewMode[];
}

/** A form the server asks the person to fill. */
export interface ElicitForm {
  message: string;
  /** The JSON Schema object of the form. */
  schema: Record<string, unknown>;
}

/** How the person answered a form, as MCP returns it. */
export type ElicitAnswer =
  { action: 'accept'; content: Record<string, unknown> } | { action: 'decline' | 'cancel' };

/** What a call answers: the content and the structured object, the
 *  values for the view that never reach a model, whether it failed, and
 *  the `ui://` view the tool names for its results. */
export interface McpCallResult {
  content: Content[];
  structured?: Structured;
  meta?: Record<string, unknown>;
  isError: boolean;
  view?: string;
}

/** What one call runs with beyond its arguments. */
export interface McpCallOptions {
  signal: AbortSignal;
  /** Keeps bytes the answer carries as an asset, and answers the part. */
  keep: (bytes: Uint8Array, name: string, mediaType: string) => Promise<Content>;
  onProgress?: (text: string) => void;
  /** `_meta` the call carries to the server. */
  meta?: Record<string, unknown>;
  /** Shows a form the server asks for while this call runs. */
  elicit?: (form: ElicitForm) => Promise<ElicitAnswer>;
}

export interface McpServerOptions {
  /** The log line prefix. */
  label: string;
  log: LocalLog;
  /** Opens the transport to the server. An error whose words start with
   *  `unavailable:` names why the server cannot run on this machine. */
  open(): Promise<Transport>;
  /** The state or the tool list changed. */
  changed?(): void;
  /** The tool list arrived, on a connect or a change notice. */
  listed?(): Promise<void>;
}

/** The MCP transport over a stdio server's host channel: every message
 *  the client sends crosses as `mcp.in`, every line the server writes back
 *  arrives as `mcp.out`. Closing it stops the host. */
export class ChannelTransport implements Transport {
  onclose?: () => void;
  onerror?: (error: Error) => void;
  onmessage?: (message: JSONRPCMessage) => void;

  constructor(private readonly env: Environment) {
    env.channel.onRequest(async (method, params) => {
      if (method !== 'mcp.out') throw new Error(`no method ${method}`);
      const { line } = params as { line: string };
      try {
        this.onmessage?.(JSON.parse(line) as JSONRPCMessage);
      } catch (e) {
        this.onerror?.(e instanceof Error ? e : new Error(String(e)));
      }
      return null;
    });
    void env.ended.then(() => this.onclose?.());
  }

  async start(): Promise<void> {}

  async send(message: JSONRPCMessage): Promise<void> {
    this.env.channel.event('mcp.in', { line: JSON.stringify(message) });
  }

  async close(): Promise<void> {
    await this.env.stop();
  }
}

/** The modes a view's resource `_meta` allows. */
function viewModes(meta: Record<string, unknown> | undefined): McpViewMode[] {
  const named = (meta?.['openai/ui'] as { availableDisplayModes?: unknown } | undefined)
    ?.availableDisplayModes;
  if (!Array.isArray(named)) return [...VIEW_MODES];
  return VIEW_MODES.filter((mode) => named.includes(mode));
}

/** A list of origins out of a CSP field of `_meta.ui`. */
function origins(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

export class McpServer {
  state: ConnectorState;
  error?: string;
  tools = new Map<string, LiveTool>();
  private client: Client | null = null;
  private transport: Transport | null = null;
  private retries = 0;
  private retryTimer: NodeJS.Timeout | null = null;
  /** Increases on every (re)connect so a stale attempt cannot write. */
  private epoch = 0;
  private everConnected = false;
  /** The `_meta` of each resource as the server lists it, read once per
   *  connection and again after a change notice. */
  private listedMeta: Promise<Map<string, Record<string, unknown>>> | null = null;
  /** The form handlers of the calls running now, newest last. */
  private readonly running: NonNullable<McpCallOptions['elicit']>[] = [];

  constructor(
    private readonly options: McpServerOptions,
    state: ConnectorState,
  ) {
    this.state = state;
  }

  setState(state: ConnectorState, error?: string): void {
    this.state = state;
    if (error === undefined) delete this.error;
    else this.error = error;
    this.options.changed?.();
  }

  /** Connects with a fresh try budget. */
  restart(): Promise<void> {
    this.retries = 0;
    return this.connect();
  }

  async connect(): Promise<void> {
    const epoch = ++this.epoch;
    this.clearRetry();
    await this.teardown();
    this.setState('connecting');
    try {
      const transport = await this.options.open();
      if (epoch !== this.epoch) {
        await transport.close().catch(() => {});
        return;
      }
      this.transport = transport;
      const client = new Client(
        { name: 'hearthscale', version: '2' },
        {
          capabilities: {
            elicitation: { form: {} },
            extensions: { [OPENAI_ELICITATION]: { form: {} } },
          },
        },
      );
      client.setRequestHandler(ElicitRequestSchema, async (request) => {
        const params = request.params as { message?: unknown; requestedSchema?: unknown };
        return this.elicit(params);
      });
      client.fallbackRequestHandler = async (request) => {
        if (request.method !== OPENAI_ELICITATION_CREATE) {
          throw new Error(`Method not found: ${request.method}`);
        }
        return this.elicit(
          (request.params ?? {}) as { message?: unknown; requestedSchema?: unknown },
        );
      };
      await client.connect(transport, { timeout: CONNECT_TIMEOUT_MS });
      if (epoch !== this.epoch) {
        await client.close().catch(() => {});
        return;
      }
      this.client = client;
      this.retries = 0;
      this.everConnected = true;
      client.setNotificationHandler(ToolListChangedNotificationSchema, () =>
        this.refreshTools().catch((e: unknown) =>
          this.options.log.write(
            this.options.label,
            'error',
            `the changed tool list could not be read: ${e instanceof Error ? e.message : String(e)}`,
          ),
        ),
      );
      client.setNotificationHandler(ResourceListChangedNotificationSchema, () => {
        this.listedMeta = null;
      });
      client.onclose = () => {
        if (epoch === this.epoch && this.state === 'connected') this.scheduleReconnect();
      };
      await this.refreshTools();
      if (epoch === this.epoch) this.setState('connected');
    } catch (e) {
      if (epoch !== this.epoch) return;
      await this.teardown();
      if (is401(e)) {
        this.setState('needs_auth');
        return;
      }
      // A refusal for a missing scope already parked the server for a
      // sign-in, with the scope's words.
      if (this.state === 'needs_auth') return;
      const reason = e instanceof Error ? e.message : String(e);
      if (reason.startsWith('unavailable:')) {
        this.setState('unavailable', reason.slice('unavailable:'.length).trim());
        return;
      }
      await this.options.log.write(this.options.label, 'error', reason);
      this.scheduleReconnect(reason);
    }
  }

  /** Ends the connection and stays in `state` until the next connect. */
  async stop(state: ConnectorState): Promise<void> {
    this.epoch += 1;
    this.clearRetry();
    await this.teardown();
    this.setState(state);
  }

  /** Ends the connection for good, as the daemon closes. */
  async close(): Promise<void> {
    this.epoch += 1;
    this.clearRetry();
    await this.teardown();
  }

  private clearRetry(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private scheduleReconnect(error?: string): void {
    const firstConnect = !this.everConnected;
    // The first connect's budget counts its first start; a lost
    // connection's counts the reconnects after it.
    const budget = firstConnect ? FIRST_CONNECT_TRIES - 1 : BACKOFF_TRIES;
    if (this.retries >= budget) {
      this.setState('failed', error ?? 'the connection was lost and ten reconnects failed');
      return;
    }
    const delay = firstConnect
      ? FIRST_CONNECT_DELAY_MS
      : Math.min(BACKOFF_MAX_MS, BACKOFF_MIN_MS * 2 ** this.retries);
    this.retries += 1;
    this.setState('connecting', error);
    this.retryTimer = setTimeout(() => void this.connect(), delay);
    this.retryTimer.unref();
  }

  private async teardown(): Promise<void> {
    const client = this.client;
    const transport = this.transport;
    this.client = null;
    this.transport = null;
    this.listedMeta = null;
    this.tools.clear();
    if (client) await client.close().catch(() => {});
    else if (transport) await transport.close().catch(() => {});
  }

  private async refreshTools(): Promise<void> {
    if (!this.client) return;
    const listed = (await this.client.listTools()).tools;
    this.tools = new Map(
      listed.map((t) => {
        const inputSchema = t.inputSchema as Record<string, unknown>;
        const outputSchema = t.outputSchema as Record<string, unknown> | undefined;
        const input = schemaError(inputSchema);
        const output = outputSchema && schemaError(outputSchema);
        const problem = input
          ? `its input schema does not compile: ${input}`
          : outputSchema && outputSchema.type !== 'object'
            ? 'its output schema is not an object schema'
            : output
              ? `its output schema does not compile: ${output}`
              : null;
        const ui = (t._meta?.ui ?? {}) as { resourceUri?: unknown; visibility?: unknown };
        const visibility = Array.isArray(ui.visibility)
          ? ui.visibility.filter((v): v is 'model' | 'app' => v === 'model' || v === 'app')
          : (['model', 'app'] as const);
        return [
          t.name,
          {
            name: t.name,
            title: t.title ?? t.annotations?.title ?? t.name,
            description: (t.description ?? t.name).slice(0, DESCRIPTION_CHARS),
            inputSchema,
            ...(outputSchema && { outputSchema }),
            readOnly: t.annotations?.readOnlyHint === true,
            openWorld: t.annotations?.openWorldHint !== false,
            visibility: [...visibility],
            ...(typeof ui.resourceUri === 'string' &&
              ui.resourceUri.startsWith('ui://') && { view: ui.resourceUri }),
            ...(problem && { problem }),
          },
        ];
      }),
    );
    await this.options.listed?.();
    this.options.changed?.();
  }

  /** The client of a connected server, or the reason there is none. */
  private connected(): Client {
    if (!this.client || this.state !== 'connected') throw new Error(`the server is ${this.state}`);
    return this.client;
  }

  /** One `resources/read` on the server, as it answers it. */
  read(uri: string, meta?: Record<string, unknown>): Promise<ReadResourceResult> {
    return this.connected().readResource({ uri, ...(meta && { _meta: meta }) });
  }

  /** A `ui://` view the server serves, with the `_meta.ui` its resource
   *  carries in the listing and in the read, the read's winning; null when
   *  the server answers no document for the address. */
  async view(uri: string): Promise<McpView | null> {
    const client = this.connected();
    const [read, listed] = await Promise.all([client.readResource({ uri }), this.metaOf(uri)]);
    const content = read.contents.find(
      (c): c is typeof c & { text: string } => c.uri === uri && 'text' in c,
    );
    if (!content || (content.mimeType && content.mimeType !== VIEW_MIME)) return null;
    const meta = { ...listed, ...content._meta };
    const ui = { ...(listed?.ui as object), ...(content._meta?.ui as object) } as {
      csp?: Record<string, unknown>;
      prefersBorder?: unknown;
      domain?: unknown;
    };
    return {
      html: content.text,
      csp: {
        connectDomains: origins(ui.csp?.connectDomains),
        resourceDomains: origins(ui.csp?.resourceDomains),
        frameDomains: origins(ui.csp?.frameDomains),
        baseUriDomains: origins(ui.csp?.baseUriDomains),
      },
      ...(typeof ui.prefersBorder === 'boolean' && { prefersBorder: ui.prefersBorder }),
      ...(typeof ui.domain === 'string' && { domain: ui.domain }),
      modes: viewModes(meta),
    };
  }

  /** The `_meta` the listing gives one resource. */
  private async metaOf(uri: string): Promise<Record<string, unknown> | undefined> {
    const client = this.connected();
    this.listedMeta ??= (async () => {
      const metas = new Map<string, Record<string, unknown>>();
      let cursor: string | undefined;
      do {
        const page = await client.listResources(cursor ? { cursor } : undefined);
        for (const r of page.resources) if (r._meta) metas.set(r.uri, r._meta);
        cursor = page.nextCursor;
      } while (cursor);
      return metas;
    })();
    return (await this.listedMeta).get(uri);
  }

  /** Answers a form request through the newest running call. A form asked
   *  while no call runs belongs to no conversation and no view, and is
   *  cancelled. */
  private async elicit(params: {
    message?: unknown;
    requestedSchema?: unknown;
  }): Promise<ElicitAnswer> {
    const schema = params.requestedSchema;
    if (typeof schema !== 'object' || schema === null || Array.isArray(schema)) {
      throw new Error('a form request carries its requestedSchema');
    }
    const handler = this.running.at(-1);
    if (!handler) return { action: 'cancel' };
    return handler({
      message: typeof params.message === 'string' ? params.message : '',
      schema: schema as Record<string, unknown>,
    });
  }

  /** One call on the connected server. Every content kind the server
   *  answers is kept: text as text, pictures, audio and embedded
   *  resources as files through `keep`, a resource link as a link, and
   *  the structured content and the `_meta` beside them. A text longer
   *  than the model reads is cut, and the whole of it kept as a file. */
  async call(
    name: string,
    args: Record<string, unknown>,
    options: McpCallOptions,
  ): Promise<McpCallResult> {
    const client = this.connected();
    if (options.elicit) this.running.push(options.elicit);
    let result: Awaited<ReturnType<Client['callTool']>>;
    try {
      result = await client.callTool(
        { name, arguments: args, ...(options.meta && { _meta: options.meta }) },
        undefined,
        {
          signal: options.signal,
          timeout: CALL_TIMEOUT_MS,
          resetTimeoutOnProgress: true,
          onprogress: (p) => options.onProgress?.(p.message ?? `progress ${p.progress}`),
        },
      );
    } finally {
      if (options.elicit) this.running.splice(this.running.lastIndexOf(options.elicit), 1);
    }
    const keep = options.keep;
    const content: Content[] = [];
    const parts = (result.content ?? []) as McpPart[];
    for (const [i, part] of parts.entries()) {
      const file = `${name}-${i + 1}`;
      if (part.type === 'text') {
        if (part.text.length <= RESULT_CHARS) {
          content.push({ kind: 'text', text: part.text });
          continue;
        }
        const whole = await keep(Buffer.from(part.text), `${file}.txt`, 'text/plain');
        content.push(
          {
            kind: 'text',
            text: `${part.text.slice(0, RESULT_CHARS)}\n[cut here; the whole text is kept as ${file}.txt]`,
          },
          whole,
        );
      } else if (part.type === 'image' || part.type === 'audio') {
        content.push(
          await keep(
            Buffer.from(part.data, 'base64'),
            fileName(file, part.mimeType),
            part.mimeType,
          ),
        );
      } else if (part.type === 'resource') {
        const { resource } = part;
        const mediaType =
          resource.mimeType ?? ('text' in resource ? 'text/plain' : 'application/octet-stream');
        const bytes =
          'text' in resource ? Buffer.from(resource.text) : Buffer.from(resource.blob, 'base64');
        content.push(
          await keep(bytes, resourceName(resource.uri) ?? fileName(file, mediaType), mediaType),
        );
      } else if (part.type === 'resource_link') {
        content.push({ kind: 'resource_link', uri: part.uri, name: part.title ?? part.name });
      } else {
        const kind = (part as { type: string }).type;
        content.push({
          kind: 'text',
          text: `(a part of the kind "${kind}", which Hearthscale does not read)`,
        });
      }
    }
    const structured: unknown = result.structuredContent;
    const isObject =
      typeof structured === 'object' && structured !== null && !Array.isArray(structured);
    const meta: unknown = result._meta;
    const view = this.tools.get(name)?.view;
    return {
      content,
      ...(isObject && { structured: structured as Structured }),
      ...(typeof meta === 'object' &&
        meta !== null &&
        !Array.isArray(meta) && { meta: meta as Record<string, unknown> }),
      isError: result.isError === true,
      ...(view && { view }),
    };
  }
}

/** The content parts an MCP tool result carries. */
type McpPart =
  | { type: 'text'; text: string }
  | { type: 'image' | 'audio'; data: string; mimeType: string }
  | {
      type: 'resource';
      resource:
        | { uri: string; mimeType?: string; text: string }
        | { uri: string; mimeType?: string; blob: string };
    }
  | { type: 'resource_link'; uri: string; name: string; title?: string };

/** A file name for a part, with the extension its media type names. */
function fileName(base: string, mediaType: string): string {
  const subtype = mediaType.split('/')[1]?.split(/[+;]/)[0];
  return subtype ? `${base}.${subtype}` : base;
}

/** The last segment of a resource's URI, when it names a file. */
function resourceName(uri: string): string | null {
  const last = uri.split(/[/\\]/).pop();
  return last && /\.[a-z0-9]+$/i.test(last) ? last : null;
}

function is401(e: unknown): boolean {
  return (
    typeof e === 'object' && e !== null && 'code' in e && (e as { code?: unknown }).code === 401
  );
}
