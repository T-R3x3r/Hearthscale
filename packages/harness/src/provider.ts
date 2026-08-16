/**
 * The loopback inference provider: the contract spoken over HTTP to the
 * inference client on the same machine.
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
  type ToolCall,
} from '@hearthscale/contract';
import type { ImageProvider, InferenceProvider } from './types.ts';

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
   *  so consumers never see a partial call. */
  async *complete(
    request: ChatCompletionRequest,
    signal: AbortSignal,
  ): AsyncIterable<ChatCompletionChunk> {
    const res = await fetch(`${this.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(toWire(request)),
      signal,
    });
    if (!res.ok || !res.body) {
      const detail = await res.text().catch(() => '');
      throw new Error(`chat: HTTP ${res.status} ${detail}`.trim());
    }

    const calls: ToolCall[] = [];
    for await (const wire of sseJson(res.body)) {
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
  }
}

interface WireChunk {
  id?: string;
  model?: string;
  choices?: {
    delta?: {
      content?: string | null;
      tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[];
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
    ...(request.temperature !== undefined && { temperature: request.temperature }),
    ...(request.maxTokens !== undefined && { max_tokens: request.maxTokens }),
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
