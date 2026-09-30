/**
 * One streamed chat completion over an OpenAI-shaped endpoint, which is
 * what this device's Server, Ollama, LM Studio and a key-backed endpoint
 * all answer on. Text deltas pass through as they arrive; tool-call
 * fragments accumulate and emerge complete on the final frame, so a
 * consumer never sees a partial call; the runtime's own token counts
 * arrive on the frame that closes the reply.
 */
import {
  INFERENCE_ERROR_CODES,
  type ChatMessage,
  type CompletionDelta,
  type CompletionRequest,
  type CompletionStop,
  type InferenceErrorCode,
  type ToolCall,
  type Usage,
} from '@hearthscale/contract';

/** How long a stream may go without a frame before the request aborts:
 *  a provider that went to sleep on another machine would otherwise hang
 *  a turn forever. */
const IDLE_DEADLINE_MS = 60_000;

/** The contract's codes, and the ones read off the status of a provider
 *  that states none of them. */
type ModelErrorCode =
  InferenceErrorCode | 'tools_unsupported' | 'upstream_auth' | 'upstream_rate_limit';

/** A refusal or a failure a provider answered, classified for the caller
 *  that keys on the code; the words shown are always the upstream's own. */
export class ModelError extends Error {
  constructor(
    readonly code: ModelErrorCode,
    message: string,
    readonly provider: string,
    /** Whether a retry before any token could reasonably succeed. */
    readonly transient: boolean,
  ) {
    super(message);
    this.name = 'ModelError';
  }
}

export interface Endpoint {
  /** The provider record the error names. */
  provider: string;
  /** The record's own base URL: what a runtime's catalogue routes and
   *  the Server's control routes hang off. */
  base: string;
  /** What `/chat/completions` hangs off. */
  openai: string;
  /** Whether the provider reports how far it has read a prompt when a
   *  request asks it to: a Hearthscale Server does. */
  progress: boolean;
  headers(): Promise<Record<string, string>>;
}

/** How far the engine has read a request's prompt, in tokens: `cache` of
 *  them it found in its cache, and those count in `processed`. */
export interface PromptProgress {
  processed: number;
  total: number;
  cache: number;
}

/** A picture as a data URL, which is how an image part reaches a runtime
 *  that holds no asset. */
export function dataUrl(image: { bytes: Uint8Array; mediaType: string }): string {
  return `data:${image.mediaType};base64,${Buffer.from(image.bytes).toString('base64')}`;
}

/** A message as it goes to the runtime: an image part carries its data
 *  URL, because the runtime holds no asset. */
export interface WireMessage extends Omit<ChatMessage, 'content'> {
  content: string | ({ type: 'text'; text: string } | { type: 'image'; url: string })[];
}

interface WireRequest extends Omit<CompletionRequest, 'messages'> {
  model: string;
  messages: WireMessage[];
}

/** One request to a path under the endpoint's base URL. A connection
 *  that never opens is the provider being away. */
export async function send(
  endpoint: Endpoint,
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const headers = {
    ...(await endpoint.headers()),
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  };
  try {
    return await fetch(`${endpoint.base}${path}`, { ...init, headers });
  } catch (e) {
    if (init?.signal?.aborted)
      throw new ModelError('cancelled', 'cancelled', endpoint.provider, false);
    throw new ModelError('upstream_unavailable', reason(e), endpoint.provider, true);
  }
}

/** The refusal a non-2xx answer states, in the contract's vocabulary
 *  where the body names it and from the status otherwise. */
export async function refusalOf(res: Response, provider: string): Promise<ModelError> {
  return refusal(res, provider, false);
}

/** What the idle deadline weighs beside a stream's own frames: a Server
 *  that loads a model sends nothing until the load ends, under its own
 *  load limit, and a request that waits for the engine behind other
 *  requests on the same model sends nothing while they are served. */
export interface EngineHold {
  /** Whether a load is under way. */
  held(): boolean;
  /** Calls back whenever `held` may have changed; answers the unsubscribe. */
  watch(change: () => void): () => void;
  /** Records a frame one of the provider's streams received for a model. */
  beat(model: string): void;
  /** When a stream last received a frame for a model, in epoch ms. */
  lastBeat(model: string): number;
}

/** A stream that received no frame for the deadline, while no other
 *  stream on its model did: the engine does no work for it. Trying again
 *  only queues behind the same engine. */
function stalled(provider: string): ModelError {
  return new ModelError(
    'upstream_unavailable',
    'the inference machine stopped responding',
    provider,
    false,
  );
}

/** Streams one completion. The generator ends after the `done` frame.
 *  The idle deadline is off while the hold is held, and waits on while
 *  another stream on the same model receives frames. */
export async function* streamChat(
  endpoint: Endpoint,
  request: WireRequest,
  signal: AbortSignal,
  hold: EngineHold,
  onProgress?: (progress: PromptProgress) => void,
): AsyncGenerator<CompletionDelta> {
  const idle = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  let idled = false;
  const arm = () => {
    clearTimeout(timer);
    if (hold.held()) return;
    timer = setTimeout(() => {
      if (Date.now() - hold.lastBeat(request.model) < IDLE_DEADLINE_MS) return arm();
      idled = true;
      idle.abort();
    }, IDLE_DEADLINE_MS);
  };
  const unwatch = hold.watch(arm);
  arm();
  const combined = AbortSignal.any([signal, idle.signal]);
  let res: Response;
  try {
    res = await fetch(`${endpoint.openai}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(await endpoint.headers()) },
      body: JSON.stringify(toWire(request, endpoint.progress)),
      signal: combined,
    });
  } catch (e) {
    clearTimeout(timer);
    unwatch();
    if (signal.aborted) throw new ModelError('cancelled', 'cancelled', endpoint.provider, false);
    if (idled) throw stalled(endpoint.provider);
    throw new ModelError('upstream_unavailable', reason(e), endpoint.provider, true);
  }
  if (!res.ok || !res.body) {
    clearTimeout(timer);
    unwatch();
    throw await refusal(res, endpoint.provider, Boolean(request.tools?.length));
  }

  const calls: ToolCall[] = [];
  let usage: Usage | undefined;
  let stop: CompletionStop | undefined;
  try {
    for await (const frame of sseJson(res.body, combined)) {
      hold.beat(request.model);
      arm();
      const wire = frame as WireChunk;
      if (wire.prompt_progress) {
        onProgress?.({
          processed: wire.prompt_progress.processed,
          total: wire.prompt_progress.total,
          cache: wire.prompt_progress.cache,
        });
      }
      if (wire.usage) {
        usage = { input: wire.usage.prompt_tokens, output: wire.usage.completion_tokens };
      }
      const choice = wire.choices?.[0];
      for (const f of choice?.delta?.tool_calls ?? []) {
        const call = (calls[f.index] ??= { id: '', name: '', arguments: '' });
        if (f.id) call.id = f.id;
        if (f.function?.name) call.name += f.function.name;
        if (f.function?.arguments) call.arguments += f.function.arguments;
      }
      // A think tag a server's parser leaves in the reasoning stream is
      // markup, not reasoning.
      const reasoning = (choice?.delta?.reasoning_content ?? choice?.delta?.reasoning)?.replace(
        /<\/?think>/g,
        '',
      );
      if (reasoning) yield { text: reasoning, reasoning: true };
      if (choice?.delta?.content) yield { text: choice.delta.content };
      if (choice?.finish_reason) stop = finishReason(choice.finish_reason);
    }
  } catch (e) {
    if (signal.aborted) throw new ModelError('cancelled', 'cancelled', endpoint.provider, false);
    if (idled) throw stalled(endpoint.provider);
    throw new ModelError('upstream_unavailable', reason(e), endpoint.provider, true);
  } finally {
    clearTimeout(timer);
    unwatch();
  }
  const complete = calls.filter(Boolean);
  yield {
    done: true,
    ...(complete.length && { toolCalls: complete }),
    ...(usage && { usage }),
    stop: stop === 'length' ? 'length' : complete.length ? 'tool_calls' : (stop ?? 'end_turn'),
  };
}

/** `fetch` reports every transport failure as "fetch failed"; what
 *  happened is on the cause. */
function reason(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  const cause = (e as { cause?: unknown }).cause;
  return cause instanceof Error ? cause.message : e.message;
}

/** A third party answers in a vocabulary of its own, so a body is only
 *  read as the contract's when the code it states is one of these. */
const CONTRACT_CODES = new Set<string>(INFERENCE_ERROR_CODES);

async function refusal(res: Response, provider: string, sentTools: boolean): Promise<ModelError> {
  const text = await res.text().catch(() => '');
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  const raw =
    parsed && typeof parsed === 'object' ? (parsed as { error?: unknown }).error : undefined;
  const error =
    raw && typeof raw === 'object' ? (raw as { code?: unknown; message?: unknown }) : null;
  const message =
    (typeof error?.message === 'string' && error.message) ||
    (typeof raw === 'string' && raw) ||
    text.trim() ||
    `HTTP ${res.status}`;
  const named =
    typeof error?.code === 'string' && CONTRACT_CODES.has(error.code)
      ? (error.code as InferenceErrorCode)
      : null;
  const code: ModelErrorCode =
    named ??
    (res.status === 401 || res.status === 403
      ? 'upstream_auth'
      : res.status === 429
        ? 'upstream_rate_limit'
        : res.status === 404
          ? 'model_unknown'
          : res.status === 400 && sentTools
            ? 'tools_unsupported'
            : res.status >= 500
              ? 'upstream_unavailable'
              : 'engine_failed');
  const transient =
    code === 'upstream_unavailable' ||
    code === 'upstream_rate_limit' ||
    code === 'no_capacity' ||
    code === 'engine_failed';
  return new ModelError(code, message, provider, transient);
}

interface WireChunk {
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
  };
  /** A Server's frame while the engine reads the prompt, one per batch. */
  prompt_progress?: {
    processed: number;
    total: number;
    cache: number;
  };
  choices?: {
    delta?: {
      content?: string | null;
      reasoning_content?: string | null;
      reasoning?: string | null;
      tool_calls?: {
        index: number;
        id?: string;
        function?: { name?: string; arguments?: string };
      }[];
    };
    finish_reason?: string | null;
  }[];
}

function finishReason(wire: string): CompletionStop {
  if (wire === 'length') return 'length';
  if (wire === 'tool_calls') return 'tool_calls';
  return 'end_turn';
}

/** Yields each JSON payload of an SSE byte stream, split on blank lines;
 *  ends at `[DONE]` or at the end of the body. */
export async function* sseJson(
  body: ReadableStream<Uint8Array>,
  signal?: AbortSignal,
): AsyncGenerator<unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const cancel = () => void reader.cancel().catch(() => {});
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      let cut;
      while ((cut = buffer.indexOf('\n\n')) !== -1) {
        const event = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        for (const line of event.split('\n')) {
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') return;
          if (data) yield JSON.parse(data);
        }
      }
    }
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
}

function toWire(request: WireRequest, progress: boolean): unknown {
  return {
    model: request.model,
    stream: true,
    stream_options: { include_usage: true },
    ...(progress && { return_progress: true }),
    messages: request.messages.map(toWireMessage),
    ...(request.sampling?.maxTokens !== undefined && { max_tokens: request.sampling.maxTokens }),
    ...(request.sampling?.temperature !== undefined && {
      temperature: request.sampling.temperature,
    }),
    ...(request.sampling?.topP !== undefined && { top_p: request.sampling.topP }),
    ...(request.reasoning !== undefined && { reasoning_effort: request.reasoning }),
    ...(request.format && {
      response_format: {
        type: 'json_schema',
        json_schema: { name: request.format.name ?? 'answer', schema: request.format.schema },
      },
    }),
    ...(request.tools?.length && {
      tools: request.tools.map((t) => ({
        type: 'function',
        function: { name: t.name, description: t.description, parameters: t.parameters },
      })),
    }),
  };
}

function toWireMessage(m: WireMessage): unknown {
  const content =
    typeof m.content === 'string'
      ? m.content
      : m.content.map((part) =>
          part.type === 'text'
            ? { type: 'text', text: part.text }
            : { type: 'image_url', image_url: { url: part.url } },
        );
  return {
    role: m.role,
    content,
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
