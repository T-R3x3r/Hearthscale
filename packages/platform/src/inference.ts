/**
 * The inference plane as the platform sees it: the loopback provider
 * speaking the contract to the inference client, and the lazily resolved
 * model set. An unreachable inference client is a state the daemon
 * serves through — sessions stay readable and a turn fails with a named
 * error — never a reason not to start.
 *
 * Wire note: the generation routes are proxied byte-for-byte to the engine,
 * so they speak the OpenAI snake_case shape; this file translates from the
 * camelCase contract types. Control routes speak camelCase directly.
 */
import {
  CONTRACT_VERSION,
  LOOPBACK_PORT,
  type ChatCompletionChunk,
  type ChatCompletionRequest,
  type ChatMessage,
  type HelloResponse,
  type ImageGenerationRequest,
  type ImageGenerationResponse,
  type TierBundle,
  type ToolCall,
} from '@hearthscale/contract';
import type { ImageProvider, InferenceProvider } from '@hearthscale/agent';

/** No chunk for this long aborts a model stream (§10): a `hearthd` that
 *  slept on another machine ends the turn instead of hanging it. */
const IDLE_DEADLINE_MS = 60_000;

export class LoopbackProvider implements InferenceProvider, ImageProvider {
  constructor(readonly baseUrl = `http://127.0.0.1:${LOOPBACK_PORT}`) {}

  /** The handshake. Throws when the client is unreachable or the contract
   *  majors disagree — an outdated pairing is an error to surface, never a
   *  state to work around. */
  async hello(): Promise<HelloResponse> {
    const res = await fetch(`${this.baseUrl}/hello`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contractVersion: CONTRACT_VERSION }),
    });
    if (!res.ok) throw new Error(`hello: HTTP ${res.status}`);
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
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
      signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`images: HTTP ${res.status} ${detail}`.trim());
    }
    const wire = (await res.json()) as { created: number; data: { b64_json: string }[] };
    return { created: wire.created, data: wire.data.map((d) => ({ b64Json: d.b64_json })) };
  }

  /** Streams one completion. Text deltas pass through as they arrive;
   *  tool-call fragments accumulate and emerge complete on the final chunk,
   *  so consumers never see a partial call.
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
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(toWire(request)),
      signal: combined,
    }).catch((e: unknown) => {
      clearTimeout(timer);
      if (idled) throw new Error('the inference machine stopped responding');
      throw e;
    });
    if (!res.ok || !res.body) {
      clearTimeout(timer);
      const detail = await res.text().catch(() => '');
      throw new Error(`chat: HTTP ${res.status} ${detail}`.trim());
    }

    const calls: ToolCall[] = [];
    for await (const wire of sseJson(res.body)) {
      arm();
      const choice = (wire as WireChunk).choices?.[0];
      if (!choice) continue;

      const fragments = choice.delta?.tool_calls;
      if (fragments) {
        for (const f of fragments) {
          const call = (calls[f.index] ??= { id: '', name: '', arguments: '' });
          if (f.id) call.id = f.id;
          if (f.function?.name) call.name += f.function.name;
          if (f.function?.arguments) call.arguments += f.function.arguments;
        }
      }

      const chunk: ChatCompletionChunk = {
        id: (wire as WireChunk).id ?? '',
        model: (wire as WireChunk).model ?? request.model,
        delta: {},
      };
      if (choice.delta?.content) chunk.delta.content = choice.delta.content;
      if (choice.finish_reason) {
        chunk.finishReason = finishReason(choice.finish_reason);
        if (calls.length) chunk.delta.toolCalls = calls.filter(Boolean);
      }
      if (chunk.delta.content || chunk.finishReason) yield chunk;
    }
    clearTimeout(timer);
  }
}

export interface ResolvedModels {
  /** The bundle's chat model — there is no model menu. */
  model: string;
  /** The model that folds outgrown history — the bundle's utility model
   *  where one exists. */
  summaryModel: string;
  /** The chat model's context length; compaction triggers against it. */
  contextTokens: number;
}

/** The provider plus the model set it serves, resolved lazily so the
 *  daemon starts whether or not the inference client is up. */
export class InferencePlane {
  readonly provider: LoopbackProvider;
  /** The resolved provider id every turn discloses (`docs/PLATFORM.md`
   *  §5.2); one loopback `hearthd` is the only provider today. */
  readonly providerId = 'hearthd:loopback';
  private models: ResolvedModels | null = null;

  constructor(provider = new LoopbackProvider()) {
    this.provider = provider;
  }

  status(): 'ok' | 'unreachable' {
    return this.models ? 'ok' : 'unreachable';
  }

  /** The models, resolving on first need and cached after. Throws a named
   *  error the turn surfaces when the inference client stays away. */
  async ensure(): Promise<ResolvedModels> {
    if (this.models) return this.models;
    try {
      await this.provider.hello();
      const res = await fetch(`${this.provider.baseUrl}/control/bundle`);
      if (!res.ok) throw new Error(`bundle: HTTP ${res.status}`);
      const bundle = (await res.json()) as TierBundle;
      const chat = bundle.models.find((m) => m.role === 'chat');
      if (!chat) throw new Error('the installed bundle has no chat model');
      const utility = bundle.models.find((m) => m.role === 'utility');
      // HEARTHSCALE_CTX shrinks the window so compaction can be exercised
      // by hand without filling a real 16k context first.
      this.models = {
        model: chat.id,
        summaryModel: (utility ?? chat).id,
        contextTokens: Number(process.env.HEARTHSCALE_CTX) || chat.contextLength,
      };
      return this.models;
    } catch (e) {
      throw new Error(
        `the Hearthscale inference client is not reachable on this computer (${
          e instanceof Error ? e.message : String(e)
        })`,
      );
    }
  }

  /** One probe at boot, so `GET /hello` reports the state; failure is a
   *  state, not an error. */
  async probe(): Promise<void> {
    await this.ensure().catch(() => {});
  }
}

interface WireChunk {
  id?: string;
  model?: string;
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
