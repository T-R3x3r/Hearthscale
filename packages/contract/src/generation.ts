/**
 * Generation: the OpenAI-compatible half of the contract.
 *
 * The inference client serves these shapes on OpenAI-compatible routes
 * (`/v1/chat/completions`, `/v1/models`, `/v1/embeddings`,
 * `/v1/images/generations`, `/v1/audio/*`). Only the subset the product
 * actually uses is typed here — this file is the source of truth for that
 * subset, not a transcription of the whole OpenAI surface.
 */

/** One piece of a multimodal message, in the OpenAI wire shape the
 *  generation routes carry it in: the field names travel to the engine
 *  untranslated, so this is the one place in the contract that is not
 *  camelCase. An image is a `data:` URL — the bytes never leave the
 *  machine as a fetchable address. */
export type ContentPart =
  { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  /** Parts only where the message carries something that is not text; a
   *  model that takes no image parts never sees the array form. */
  content: string | ContentPart[];
  /** Present on assistant messages that propose tool calls. Emitting a
   *  proposal is a model output format, never authority to execute it —
   *  execution belongs to the requester's harness alone. */
  toolCalls?: ToolCall[];
  /** Present on `tool` role messages: which call this result answers. */
  toolCallId?: string;
}

export interface ToolCall {
  id: string;
  name: string;
  /** JSON-encoded arguments exactly as the model emitted them. */
  arguments: string;
}

export interface ChatCompletionRequest {
  model: string;
  messages: ChatMessage[];
  /** Tool definitions offered to the model, OpenAI function-tool shape. */
  tools?: ToolDefinition[];
  /** The ceiling on the reply, where the caller has one. */
  maxTokens?: number;
  /** The sampling temperature, where the caller pins one: zero for a
   *  verdict that must not vary between two identical asks. */
  temperature?: number;
}

export interface ToolDefinition {
  name: string;
  description: string;
  /** JSON Schema for the arguments object. */
  parameters: Record<string, unknown>;
}

export interface ImageGenerationRequest {
  prompt: string;
  /** The image model to render with; the host's selected one when absent. */
  model?: string;
}

/** Speech or music request; the response body is WAV audio. */
export interface AudioSpeechRequest {
  model: string;
  /** Speech text, or music lyrics passed to the pipeline as written. */
  input: string;
  voice?: string;
  speed?: number;
  response_format?: string;
  /** Required musical description for music models. */
  instructions?: string;
  /** Music duration upper bound in seconds, from 1 to 300. */
  duration?: number;
  seed?: number;
  steps?: number;
  guidance_scale?: number;
}

export interface ImageGenerationResponse {
  created: number;
  data: { b64Json: string }[];
}

export interface ChatCompletionChunk {
  id: string;
  model: string;
  /** What this frame adds: text as it arrives, and the completed calls on
   *  the frame that closes the reply. A reply is never multimodal, so a
   *  delta is never content parts. */
  delta: { content?: string; toolCalls?: ToolCall[] };
  finishReason?: 'stop' | 'length' | 'tool_calls';
  /** The engine's own count for the whole call, carried on the last chunk
   *  of a stream that asked for it. */
  usage?: { promptTokens: number; completionTokens: number };
}
