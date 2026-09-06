/**
 * The inference plane as the platform sees it: the provider speaking the
 * contract to `hearthd`, and the catalogue subscription every turn
 * resolves against. An unreachable engine is a state the daemon serves
 * through — sessions stay readable and a turn fails with a named error —
 * never a reason not to start.
 *
 * Wire note: the generation routes are proxied byte-for-byte to the engine,
 * so they speak the OpenAI snake_case shape; this file translates from the
 * camelCase contract types. Control routes speak camelCase directly.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Entry } from '@napi-rs/keyring';
import {
  CONTRACT_VERSION,
  LOOPBACK_PORT,
  type CatalogRole,
  type ChatCompletionChunk,
  type ChatCompletionRequest,
  type ChatMessage,
  type ControlEvent,
  type HelloResponse,
  type ImageGenerationRequest,
  type ImageGenerationResponse,
  type InferenceError,
  type InferenceErrorCode,
  type ModelCatalog,
  type ToolCall,
} from '@hearthscale/contract';
import type { ImageProvider, InferenceProvider } from '@hearthscale/agent';
import { inferenceDataRoot } from './paths.ts';

/** No chunk for this long aborts a model stream (§10): a `hearthd` that
 *  slept on another machine ends the turn instead of hanging it. */
const IDLE_DEADLINE_MS = 60_000;

/** How long a dropped event stream waits before it dials again. */
const RECONNECT_MS = 2_000;

/** This machine's own engine. Any other base URL is a paired remote one,
 *  reached over the iroh proxy, where the grant is the principal and no
 *  token is sent. */
const LOOPBACK_ENGINE = `http://127.0.0.1:${LOOPBACK_PORT}`;

const ROLES: ReadonlySet<string> = new Set<CatalogRole>(['chat', 'utility', 'vision', 'image']);

/** A refusal the engine named. Every non-2xx answer carries one, and the
 *  turn that caused it reports the code rather than matching prose. */
export class InferenceFailure extends Error {
  constructor(
    readonly code: InferenceErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'InferenceFailure';
  }
}

export class LoopbackProvider implements InferenceProvider, ImageProvider {
  private token: string | null = null;

  constructor(readonly baseUrl = LOOPBACK_ENGINE) {}

  /** The headers every request to the engine carries. On loopback the
   *  bearer token is the principal; over the iroh proxy the grant already
   *  is, and a peer cannot read this machine's keychain. */
  async headers(): Promise<Record<string, string>> {
    if (this.baseUrl !== LOOPBACK_ENGINE) return {};
    if (!this.token) this.token = await readInferenceToken();
    return { authorization: `Bearer ${this.token}` };
  }

  /** The handshake. Throws when the client is unreachable or the contract
   *  majors disagree — an outdated pairing is an error to surface, never a
   *  state to work around. */
  async hello(): Promise<HelloResponse> {
    const res = await fetch(`${this.baseUrl}/hello`, {
      method: 'POST',
      headers: { ...(await this.headers()), 'content-type': 'application/json' },
      body: JSON.stringify({ contractVersion: CONTRACT_VERSION }),
    });
    if (!res.ok) throw await refusal(res);
    const body = (await res.json()) as HelloResponse;
    if (body.outdated) throw new Error(body.outdated);
    return body;
  }

  /** One image, synchronous from the caller's view. The inference client
   *  frees VRAM for the image model itself; this call just waits. */
  async generateImage(
    request: ImageGenerationRequest,
    signal: AbortSignal,
  ): Promise<ImageGenerationResponse> {
    const res = await fetch(`${this.baseUrl}/v1/images/generations`, {
      method: 'POST',
      headers: { ...(await this.headers()), 'content-type': 'application/json' },
      body: JSON.stringify(request),
      signal,
    });
    if (!res.ok) throw await refusal(res);
    const wire = (await res.json()) as { created: number; data: { b64_json: string }[] };
    return { created: wire.created, data: wire.data.map((d) => ({ b64Json: d.b64_json })) };
  }

  /** Streams one completion. Text deltas pass through as they arrive;
   *  tool-call fragments accumulate and emerge complete on the final chunk,
   *  so consumers never see a partial call. The engine's own token counts
   *  arrive on a chunk of their own after the reply has finished.
   *
   *  An idle deadline (§10) covers a `hearthd` that went to sleep on
   *  another machine: with no chunk for `IDLE_DEADLINE_MS` the request
   *  aborts and the turn ends with a named error, instead of hanging
   *  forever on a stream that will never produce a token. */
  async *complete(
    request: ChatCompletionRequest,
    signal: AbortSignal,
  ): AsyncIterable<ChatCompletionChunk> {
    const idle = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    let idled = false;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        idled = true;
        idle.abort();
      }, IDLE_DEADLINE_MS);
    };
    arm();
    const combined = AbortSignal.any([signal, idle.signal]);
    const res = await fetch(`${this.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { ...(await this.headers()), 'content-type': 'application/json' },
      body: JSON.stringify(toWire(request)),
      signal: combined,
    }).catch((e: unknown) => {
      clearTimeout(timer);
      if (idled) throw new Error('the inference machine stopped responding');
      throw e;
    });
    if (!res.ok || !res.body) {
      clearTimeout(timer);
      throw await refusal(res);
    }

    const calls: ToolCall[] = [];
    for await (const frame of sseJson(res.body)) {
      arm();
      const wire = frame as WireChunk;
      const chunk: ChatCompletionChunk = {
        id: wire.id ?? '',
        model: wire.model ?? request.model,
        delta: {},
      };
      if (wire.usage) {
        chunk.usage = {
          promptTokens: wire.usage.prompt_tokens,
          completionTokens: wire.usage.completion_tokens,
        };
      }

      const choice = wire.choices?.[0];
      const fragments = choice?.delta?.tool_calls;
      if (fragments) {
        for (const f of fragments) {
          const call = (calls[f.index] ??= { id: '', name: '', arguments: '' });
          if (f.id) call.id = f.id;
          if (f.function?.name) call.name += f.function.name;
          if (f.function?.arguments) call.arguments += f.function.arguments;
        }
      }
      if (choice?.delta?.content) chunk.delta.content = choice.delta.content;
      if (choice?.finish_reason) {
        chunk.finishReason = finishReason(choice.finish_reason);
        if (calls.length) chunk.delta.toolCalls = calls.filter(Boolean);
      }
      if (chunk.delta.content || chunk.finishReason || chunk.usage) yield chunk;
    }
    clearTimeout(timer);
  }
}

/** The frame the engine emits when a model's load state moves. */
export type ResidencyFrame = Extract<ControlEvent, { type: 'model/residency' }>;

/** The provider plus the catalogue it serves, kept current by the engine's
 *  event stream. Every turn resolves a role or an id against it before its
 *  first token. */
export class InferencePlane {
  readonly provider: LoopbackProvider;
  /** The paired machine's endpoint id when the engine runs elsewhere, and
   *  null when it is this machine's own; the local plane is loopback only,
   *  so a download names the machine that would run it. */
  readonly remoteEngine: string | null;
  private models: ModelCatalog | null = null;
  private events: AbortController | null = null;
  private stream: ReadableStream<Uint8Array> | null = null;
  private residency: ((frame: ResidencyFrame) => void) | null = null;
  private waking: (() => void) | null = null;
  private timer: NodeJS.Timeout | undefined;
  private closed = false;

  constructor(provider = new LoopbackProvider(), remoteEngine: string | null = null) {
    this.provider = provider;
    this.remoteEngine = remoteEngine;
  }

  catalog(): ModelCatalog | null {
    return this.models;
  }

  status(): 'ok' | 'unreachable' {
    return this.models ? 'ok' : 'unreachable';
  }

  /** Where a residency frame goes once the engine emits it. */
  onResidency(listener: (frame: ResidencyFrame) => void): void {
    this.residency = listener;
  }

  /** The row a role or an id names, with the provider the turn discloses.
   *  A role takes the first row that is on this machine and not withdrawn;
   *  an id takes its own row. */
  resolve(roleOrId: string): { providerId: string; model: string } {
    const rows = this.models?.models ?? [];
    const row = ROLES.has(roleOrId)
      ? rows.find((m) => m.role === roleOrId && m.state !== 'absent' && m.state !== 'unavailable')
      : rows.find((m) => m.id === roleOrId);
    if (!row) {
      throw new InferenceFailure(
        'model_unavailable',
        `no model on this computer answers "${roleOrId}"`,
      );
    }
    return { providerId: row.provider, model: row.id };
  }

  /** The context window a prompt is composed against: what the engine
   *  allocated while the model is loaded, and the load config it will ask
   *  for before that. A row that states neither has no window. */
  window(model: string): number {
    const row = this.models?.models.find((m) => m.id === model);
    const length = row?.instance?.contextLength ?? row?.plannedContextLength;
    if (!length) {
      throw new InferenceFailure('model_unavailable', `${model} states no context window`);
    }
    return length;
  }

  /** One connect at boot, so `GET /hello` reports a real state, then the
   *  subscription that keeps the catalogue current for as long as the
   *  daemon runs. */
  async probe(): Promise<void> {
    await this.connect().catch(() => {});
    void this.pump();
  }

  /** Ends the subscription: the open stream is aborted and the reconnect
   *  wait is released, so nothing holds the process open. */
  close(): void {
    this.closed = true;
    this.events?.abort();
    clearTimeout(this.timer);
    this.waking?.();
  }

  /** Opens the event stream, then reads the catalogue: a document fetched
   *  after the stream is live cannot miss a change the stream announced. */
  private async connect(): Promise<void> {
    const controller = new AbortController();
    this.events = controller;
    const res = await fetch(`${this.provider.baseUrl}/control/events`, {
      headers: await this.provider.headers(),
      signal: controller.signal,
    });
    if (!res.ok || !res.body) throw await refusal(res);
    this.stream = res.body;
    await this.refresh();
    // A surface that saw the engine go away learns each row's state again.
    for (const row of this.models?.models ?? []) {
      this.residency?.({ type: 'model/residency', modelId: row.id, state: row.state });
    }
  }

  /** Consumes the stream, dialling again after a short wait when it ends;
   *  a catalogue read on every connect makes a missed frame harmless. */
  private async pump(): Promise<void> {
    for (;;) {
      try {
        if (!this.stream) await this.connect();
        const stream = this.stream;
        this.stream = null;
        if (stream) {
          for await (const frame of sseJson(stream)) this.notice(frame as ControlEvent);
        }
      } catch {
        this.stream = null;
      }
      // The engine is gone: every row it served is unavailable until the
      // stream is back, and the surfaces hear it as such.
      const gone = this.models?.models ?? [];
      this.models = null;
      for (const row of gone) {
        this.residency?.({ type: 'model/residency', modelId: row.id, state: 'unavailable' });
      }
      if (this.closed) return;
      await new Promise<void>((resolve) => {
        this.waking = resolve;
        this.timer = setTimeout(resolve, RECONNECT_MS);
        this.timer.unref();
      });
      if (this.closed) return;
    }
  }

  private notice(event: ControlEvent): void {
    if (event.type === 'catalog/changed') {
      void this.refresh().catch(() => {});
      return;
    }
    if (event.type !== 'model/residency') return;
    this.residency?.(event);
    // A residency change moves the row's state and, on a load, the window
    // the engine allocated; download progress moves neither.
    if (event.state !== 'downloading') void this.refresh().catch(() => {});
  }

  private async refresh(): Promise<void> {
    const res = await fetch(`${this.provider.baseUrl}/control/models`, {
      headers: await this.provider.headers(),
    });
    if (!res.ok) throw await refusal(res);
    this.models = (await res.json()) as ModelCatalog;
  }
}

/** The install's one inference token: the keychain where the OS has one,
 *  and an owner-only file on the headless shape that has no Secret
 *  Service to answer. */
async function readInferenceToken(): Promise<string> {
  if (process.platform === 'linux') {
    return (await readFile(join(inferenceDataRoot(), 'token'), 'utf8')).trim();
  }
  const password = new Entry('hearthscale', 'inference-token').getPassword();
  if (!password) throw new Error('the inference engine has minted no token on this computer');
  return password;
}

/** The error a non-2xx answer states, or an engine failure carrying the
 *  text when the body is not the contract's shape. */
async function refusal(res: Response): Promise<InferenceFailure> {
  const text = await res.text().catch(() => '');
  const named = parseError(text);
  if (named) return new InferenceFailure(named.code, named.message);
  return new InferenceFailure('engine_failed', text.trim() || `HTTP ${res.status}`);
}

function parseError(text: string): InferenceError['error'] | null {
  try {
    const body = JSON.parse(text) as Partial<InferenceError>;
    const error = body.error;
    if (error && typeof error.code === 'string' && typeof error.message === 'string') return error;
  } catch {
    return null;
  }
  return null;
}

interface WireChunk {
  id?: string;
  model?: string;
  usage?: { prompt_tokens: number; completion_tokens: number };
  choices?: {
    delta?: {
      content?: string | null;
      tool_calls?: {
        index: number;
        id?: string;
        function?: { name?: string; arguments?: string };
      }[];
    };
    finish_reason?: string | null;
  }[];
}

function finishReason(wire: string): NonNullable<ChatCompletionChunk['finishReason']> {
  return wire === 'length' || wire === 'tool_calls' ? wire : 'stop';
}

/** Yields each JSON payload of an SSE byte stream; ends at `[DONE]`. */
async function* sseJson(body: ReadableStream<Uint8Array>): AsyncGenerator<unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    let cut;
    while ((cut = buffer.indexOf('\n\n')) !== -1) {
      const event = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      for (const line of event.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        const data = line.slice(6).trim();
        if (data === '[DONE]') return;
        yield JSON.parse(data);
      }
    }
  }
}

function toWire(request: ChatCompletionRequest): unknown {
  return {
    model: request.model,
    stream: true,
    stream_options: { include_usage: true },
    messages: request.messages.map(toWireMessage),
    ...(request.tools?.length && {
      tools: request.tools.map((t) => ({
        type: 'function',
        function: { name: t.name, description: t.description, parameters: t.parameters },
      })),
    }),
  };
}

function toWireMessage(m: ChatMessage): unknown {
  return {
    role: m.role,
    content: m.content,
    ...(m.toolCalls?.length && {
      tool_calls: m.toolCalls.map((c) => ({
        id: c.id,
        type: 'function',
        function: { name: c.name, arguments: c.arguments },
      })),
    }),
    ...(m.toolCallId && { tool_call_id: m.toolCallId }),
  };
}
