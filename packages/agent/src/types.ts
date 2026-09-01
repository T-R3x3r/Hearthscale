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

/** What a running tool body reaches beyond its arguments. */
export interface ToolRun {
  signal: AbortSignal;
  /** Called with a full snapshot of the output so far; long-running tools
   *  use it to stream progress to the surfaces. */
  onUpdate?: (output: string) => void;
  /** Writes one artifact into the session's `files/`; `token` is what the
   *  model sees and what the read tool accepts. A tool never names a path
   *  for its output. */
  file(data: Uint8Array, ext: string): Promise<{ name: string; token: string }>;
  /** Resolves a `file:<handle>` token to an absolute path the core owns. */
  resolve(handle: string): Promise<string | null>;
}

/** A tool the loop may offer the model. Execution always passes the gate. */
export interface Tool {
  definition: ToolDefinition;
  /** True when the tool changes state on the machine. */
  mutating: boolean;
  /** True when the tool sends anything off the machine. An outbound call
   *  is consented like a mutating one, whatever `mutating` says. */
  outbound: boolean;
  execute(args: unknown, run: ToolRun): Promise<string>;
}

/** What the gate decided for one proposed call. A refused call becomes a
 *  tool error the model is told about in words; `record` carries the
 *  consent-entry material for a refusal the user made or missed. */
export type GateResult =
  | {
      run: true;
      by: 'silent' | 'grant' | 'skip' | 'user';
      answeredBy?: string;
      grantAdded?: boolean;
    }
  | {
      run: false;
      error: string;
      record?: { decision: 'refused' | 'unattended'; answeredBy?: string };
    };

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
