/**
 * The agent engine's core interfaces. The engine runs turns and executes
 * tools; who may do what is decided outside it, behind the `ToolGate` seam.
 */
import type {
  AskKind,
  ChatCompletionChunk,
  ChatCompletionRequest,
  ConsentEntry,
  ImageGenerationRequest,
  ImageGenerationResponse,
  ModelCard,
  ToolDefinition,
} from '@hearthscale/contract';
import type { SkillCollision, SkillListing } from './skills.ts';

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
  /** The session the call runs in. */
  sessionId: string;
  signal: AbortSignal;
  /** Called with a full snapshot of the output so far; long-running tools
   *  use it to stream progress to the surfaces. */
  onUpdate?: (output: string) => void;
  /** Writes one artifact into the session's `files/`; `token` is what the
   *  model sees and what the read tool accepts. A tool never names a path
   *  for its output. */
  file(data: Uint8Array, ext: string): Promise<{ name: string; token: string }>;
  /** Names an absolute path this call created or changed, so the record
   *  carries the file itself rather than a sentence about it. */
  wrote(path: string): void;
  /** Resolves a `file:<handle>` token to an absolute path the core owns. */
  resolve(handle: string): Promise<string | null>;
  /** Records an ask the body raised and the permission level answered.
   *  A decision made inside a tool body reaches the session log through
   *  here and nowhere else. */
  consent(record: { ask: AskKind; decision: 'allowed'; by: 'level' }): void;
}

/** A tool the loop may offer the model. Execution always passes the gate. */
export interface Tool {
  definition: ToolDefinition;
  /** Who vouches for the flags: the core’s own kit, an app’s believed
   *  manifest, or a connector whose claims are hints. */
  origin?: 'core' | 'app' | 'connector';
  /** The connector that published the tool, present exactly when
   *  `origin` is `connector`. The gate reads it instead of splitting the
   *  composed `<connector>_<tool>` name. */
  connector?: string;
  /** True when the tool changes state on the machine. */
  mutating: boolean;
  /** True when the tool sends anything off the machine. An outbound call
   *  is consented like a mutating one, whatever `mutating` says. */
  outbound: boolean;
  /** The root a relative path in the arguments resolves against, for the
   *  tools that take a path. The gate reads it, so it decides on the file
   *  the tool opens. */
  root?: string;
  /** The smallest model the tool is offered on, as a raw parameter count;
   *  the harness withholds it from a smaller card. */
  minParams?: number;
  execute(args: unknown, run: ToolRun): Promise<string>;
}

/** What the gate decided for one proposed call. A refused call becomes a
 *  tool error the model is told about in words; `record` carries the
 *  consent-entry material for a refusal the user made or missed. */
export type GateResult =
  | {
      run: true;
      by: 'silent' | 'grant' | 'level' | 'user' | 'manifest' | 'sandbox' | 'review';
      answeredBy?: string;
      grantAdded?: boolean;
      /** What the command review decided, on the calls it answered. */
      review?: ConsentEntry['review'];
    }
  | {
      run: false;
      error: string;
      record?: {
        decision: 'refused' | 'unattended';
        answeredBy?: string;
        /** The review that refused, where one did. */
        by?: 'review';
        review?: ConsentEntry['review'];
      };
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
 * One app’s agent as the runtime runs it. Prompt and tool set are
 * resolved at the turn boundary and never mid-stream, so a capability
 * granted mid-session needs no reload.
 */
/** A card a turn may run on. The resolver refuses a card with no window,
 *  so past resolution the window is a number. */
export type ResolvedCard = ModelCard & { contextTokens: number };

export interface AgentInstance {
  id: string;
  /** The turn's system prompt, composed against the card the turn runs
   *  on: its window budgets the skills index, and a card that is not on
   *  this computer is disclosed in a layer of its own. */
  prompt(sessionId: string, card: ResolvedCard): Promise<string>;
  tools(sessionId: string): Promise<Tool[]>;
  /** `carried` is the index this agent's prompt holds, one skill per
   *  name; `found` is every skill its folders hold, the ones a name
   *  collision displaced included; `collisions` names each one once. */
  skills(): Promise<{
    carried: SkillListing[];
    found: SkillListing[];
    collisions: SkillCollision[];
  }>;
}
