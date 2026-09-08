/**
 * The `codex app-server` messages this adapter exchanges, copied from the
 * generator the CLI itself carries:
 *
 *     codex app-server generate-ts --out <dir>
 *     codex app-server generate-json-schema --out <dir>
 *
 * Generated against codex-cli 0.153.4. The generator writes one file per
 * type over seven hundred files; the shapes below are the ones on the
 * wire between this adapter and the child, verbatim, so a version whose
 * protocol moved fails to compile against the next generation rather
 * than drifting silently.
 */

/** `initialize`. */
export interface InitializeParams {
  clientInfo: { name: string; title: string | null; version: string };
  capabilities: { experimentalApi: boolean };
}

export interface InitializeResponse {
  userAgent: string;
  codexHome: string;
  platformFamily: string;
  platformOs: string;
}

export type PlanType =
  | 'free'
  | 'go'
  | 'plus'
  | 'pro'
  | 'prolite'
  | 'team'
  | 'self_serve_business_prolite'
  | 'self_serve_business_usage_based'
  | 'business'
  | 'ent26'
  | 'enterprise_cbp_automation'
  | 'enterprise_cbp_usage_based'
  | 'enterprise'
  | 'edu'
  | 'edu_plus'
  | 'edu_pro'
  | 'unknown';

export type Account =
  | { type: 'apiKey' }
  | { type: 'chatgpt'; email: string | null; planType: PlanType }
  | { type: 'amazonBedrock'; usesCodexManagedCredentials: boolean };

/** `account/read`. */
export interface GetAccountResponse {
  account: Account | null;
  requiresOpenaiAuth: boolean;
}

/** One row of `model/list`. */
export interface Model {
  id: string;
  model: string;
  displayName: string;
  description: string;
  hidden: boolean;
  isDefault: boolean;
  inputModalities: ('text' | 'image' | 'audio')[];
}

export interface ModelListParams {
  cursor?: string | null;
}

export interface ModelListResponse {
  data: Model[];
  nextCursor: string | null;
}

export type SandboxMode = 'read-only' | 'workspace-write' | 'danger-full-access';

export type AskForApproval = 'untrusted' | 'on-request' | 'never';

/** `config/read`. The response carries the whole configuration document;
 *  the two tables below are the ones a thread's own overrides switch
 *  off, so the agent holds no tool but this turn's. */
export interface ConfigReadResponse {
  config: {
    mcp_servers?: Record<string, unknown> | null;
    plugins?: Record<string, unknown> | null;
  };
}

/** One MCP server as a thread's `config` override states it. A stdio
 *  server names a command; an entry that only clears `enabled` switches
 *  off one the configuration file already describes. */
export type McpServerOverride =
  | { enabled: false }
  | {
      command: string;
      args: string[];
      env: Record<string, string>;
      startup_timeout_sec: number;
      tool_timeout_sec: number;
    };

/** The `config` overrides a thread carries: the tables the vendor's own
 *  configuration file fills, restated for this thread alone. */
export interface ThreadConfigOverride {
  mcp_servers: Record<string, McpServerOverride>;
  plugins: Record<string, { enabled: false }>;
  apps: { _default: { enabled: false } };
  features: Record<string, false>;
  /** The blocks the vendor prepends to its own agent's prompt: where it
   *  is running, what it may ask for, how it collaborates, and the apps
   *  it carries. The agent here is not its own. */
  include_environment_context: false;
  include_permissions_instructions: false;
  include_collaboration_mode_instructions: false;
  include_apps_instructions: false;
}

/** `thread/start`. */
export interface ThreadStartParams {
  model?: string | null;
  cwd?: string | null;
  approvalPolicy?: AskForApproval | null;
  sandbox?: SandboxMode | null;
  /** Replaces the vendor's own agent prompt for this thread. */
  baseInstructions?: string | null;
  ephemeral?: boolean | null;
  config?: ThreadConfigOverride | null;
}

export interface ThreadStartResponse {
  thread: { id: string };
}

/** `thread/inject_items`: raw Responses API items appended to the
 *  thread's model-visible history. */
export interface ThreadInjectItemsParams {
  threadId: string;
  items: unknown[];
}

/** `thread/unsubscribe`. */
export interface ThreadUnsubscribeParams {
  threadId: string;
}

export type UserInput = { type: 'text'; text: string } | { type: 'image'; url: string };

/** `turn/start`. */
export interface TurnStartParams {
  threadId: string;
  input: UserInput[];
}

export interface TurnStartResponse {
  turn: { id: string };
}

/** `turn/interrupt`. */
export interface TurnInterruptParams {
  threadId: string;
  turnId: string;
}

export type TurnStatus = 'completed' | 'interrupted' | 'failed' | 'inProgress';

export type CodexErrorInfo =
  | 'contextWindowExceeded'
  | 'sessionBudgetExceeded'
  | 'usageLimitExceeded'
  | 'rateLimitExceeded'
  | 'serverOverloaded'
  | 'cyberPolicy'
  | 'misalignmentPolicyViolation'
  | { httpConnectionFailed: { httpStatusCode: number | null } }
  | { responseStreamConnectionFailed: { httpStatusCode: number | null } }
  | 'internalServerError'
  | 'unauthorized'
  | 'badRequest'
  | 'threadRollbackFailed'
  | 'sandboxError'
  | { responseStreamDisconnected: { httpStatusCode: number | null } }
  | { responseTooManyFailedAttempts: { httpStatusCode: number | null } }
  | { activeTurnNotSteerable: { turnKind: string } }
  | 'other';

export interface TurnError {
  message: string;
  codexErrorInfo: CodexErrorInfo | null;
  additionalDetails: string | null;
}

/** `item/agentMessage/delta`. */
export interface AgentMessageDeltaNotification {
  threadId: string;
  turnId: string;
  itemId: string;
  delta: string;
}

/** `turn/completed`. */
export interface TurnCompletedNotification {
  threadId: string;
  turn: { id: string; status: TurnStatus; error: TurnError | null };
}

/** `error`. */
export interface ErrorNotification {
  threadId: string;
  turnId: string;
  error: TurnError;
  willRetry: boolean;
}

interface TokenUsageBreakdown {
  totalTokens: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
}

/** `thread/tokenUsage/updated`. */
export interface ThreadTokenUsageUpdatedNotification {
  threadId: string;
  turnId: string;
  tokenUsage: { total: TokenUsageBreakdown; last: TokenUsageBreakdown };
}

/** The decision `item/commandExecution/requestApproval` and
 *  `item/fileChange/requestApproval` take. */
export type ApprovalDecision = 'accept' | 'acceptForSession' | 'decline' | 'cancel';

/** The decision `execCommandApproval` and `applyPatchApproval` take; the
 *  only one of the two shapes that carries the reason for the refusal. */
export type ReviewDecision =
  'approved' | 'approved_for_session' | { denied: { rejection: string } } | 'abort';
