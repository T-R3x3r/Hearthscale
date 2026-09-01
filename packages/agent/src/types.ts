/**
 * The agent engine's core interfaces. The engine runs turns and executes
 * tools; who may do what is decided outside it, behind the `ToolGate` seam.
 */
import type {
  ChatCompletionChunk,
  ChatCompletionRequest,
  ImageGenerationRequest,
  ImageGenerationResponse,
  ToolDefinition,
} from '@hearthscale/contract';

/**
 * Where tokens come from. The only seam between the agent and inference:
 * implementations wrap a same-machine inference client or a paired remote
 * one, and the loop cannot tell them apart.
 */
export interface InferenceProvider {
  complete(request: ChatCompletionRequest, signal: AbortSignal): AsyncIterable<ChatCompletionChunk>;
}

/** The image specialist's seam, implemented by the same providers. */
export interface ImageProvider {
  generateImage(
    request: ImageGenerationRequest,
    signal: AbortSignal,
  ): Promise<ImageGenerationResponse>;
}

/** A tool the loop may offer the model. Execution always passes the gate. */
export interface Tool {
  definition: ToolDefinition;
  /** True when the tool changes state on the machine. */
  mutating: boolean;
  /** True when the tool sends anything off the machine. An outbound call
   *  is consented like a mutating one, whatever `mutating` says. */
  outbound: boolean;
  /** `onUpdate` may be called with a full snapshot of the output so far;
   *  long-running tools use it to stream progress to the surfaces. */
  execute(args: unknown, signal: AbortSignal, onUpdate?: (output: string) => void): Promise<string>;
}

/** What the gate decided for one proposed call. A refused call becomes a
 *  tool error the model is told about in words. */
export type GateResult =
  { run: true; by: 'silent' | 'grant' | 'skip' | 'user' } | { run: false; error: string };

/**
 * The consent seam: decides one tool call before its body runs, asking a
 * surface and waiting on the answer where the decision ladder says so.
 * A tool-call proposal is model output format, never authority — this gate
 * is where authority is decided.
 */
export interface ToolGate {
  (call: { tool: Tool; args: unknown; callId: string; argumentsText: string }): Promise<GateResult>;
}

/**
 * A harness: one agent definition over the shared runtime — a system
 * prompt and a tool set. The chat app is its first consumer; a capability
 * it cannot reach through here is a defect in this interface, not cause
 * for a bypass.
 */
export interface Harness {
  id: string;
  /** The system prompt every session under this harness starts from. */
  systemPrompt: string;
  tools: Tool[];
}
