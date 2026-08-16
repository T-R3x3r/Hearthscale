/**
 * The runtime's core interfaces. See README.md for the design inputs and
 * the invariants these types carry.
 */
import type {
  ChatCompletionChunk,
  ChatCompletionRequest,
  ImageGenerationRequest,
  ImageGenerationResponse,
  ToolDefinition,
} from '@hearthscale/contract';

/**
 * Where tokens come from. The only seam between the harness and inference:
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

/**
 * What a tool call is allowed to do, decided before it runs.
 * - Reads are silent by default.
 * - Every mutation and every outbound action asks; only the human at a
 *   surface can refuse.
 * - A durable allow exists only for local file writes in user-chosen folders.
 */
export type PermissionDecision = 'allow' | 'ask';

export interface PermissionPolicy {
  decide(tool: Tool, args: unknown): Promise<PermissionDecision>;
}

/** A tool the loop may offer the model. Execution always passes the policy. */
export interface Tool {
  definition: ToolDefinition;
  /** True when the tool mutates state or sends anything off the machine —
   *  such tools are never silently allowed outside a durable, user-created
   *  grant (which exists only for local file writes in chosen folders). */
  mutating: boolean;
  /** `onUpdate` may be called with a full snapshot of the output so far;
   *  long-running tools use it to stream progress to the surfaces. */
  execute(args: unknown, signal: AbortSignal, onUpdate?: (output: string) => void): Promise<string>;
}

/** What the loop hands a consent surface when a call must ask. */
export interface ConsentRequest {
  consentId: string;
  callId: string;
  name: string;
  arguments: string;
}

/**
 * A harness: one product experience over the shared runtime. The stable
 * interface the platform vision needs — the v0 chat harness is its first
 * consumer, and a capability it cannot reach through here is a defect in
 * this interface, not cause for a bypass.
 */
export interface Harness {
  id: string;
  /** The system prompt every session under this harness starts from. */
  systemPrompt: string;
  tools: Tool[];
}
