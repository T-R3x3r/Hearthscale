/**
 * Generation: the OpenAI-compatible half of the contract.
 *
 * The inference client serves these shapes on OpenAI-compatible routes
 * (`/v1/chat/completions`, `/v1/models`, `/v1/embeddings`,
 * `/v1/images/generations`, `/v1/audio/*`). Only the subset the product
 * actually uses is typed here — this file is the source of truth for that
 * subset, not a transcription of the whole OpenAI surface.
 *
 * Stubs: shapes fill in as the desktop harness and inference client grow
 * their first vertical slice.
 */

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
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
  stream?: boolean;
  temperature?: number;
  maxTokens?: number;
  /** Tool definitions offered to the model, OpenAI function-tool shape. */
  tools?: ToolDefinition[];
}

export interface ToolDefinition {
  name: string;
  description: string;
  /** JSON Schema for the arguments object. */
  parameters: Record<string, unknown>;
}

export interface ImageGenerationRequest {
  /** Defaults to the bundle's image model. */
  model?: string;
  prompt: string;
  /** "WxH"; defaults to "512x512". */
  size?: string;
}

export interface ImageGenerationResponse {
  created: number;
  data: { b64Json: string }[];
}

export interface ChatCompletionChunk {
  id: string;
  model: string;
  delta: Partial<ChatMessage>;
  finishReason?: 'stop' | 'length' | 'tool_calls' | 'cancelled';
}
