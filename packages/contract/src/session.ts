/**
 * The session API's wire vocabulary: what the platform daemon serves to
 * every surface and the shapes that cross it. Versioned by one integer
 * major, answered by `GET /hello` before any token; a peer on another
 * major is told so and fails visibly.
 *
 * This file is surface-facing protocol and stays free of Node imports:
 * browser renderers import it directly.
 */
import type { AgentDefinition, Manifest, ModelKind } from './manifest.ts';

/** The session API major. */
export const PLATFORM_API = 2;

/** The discovery file, `<data>/hearthp.json`, written last at boot and
 *  removed at close. No token is in it. A reader treats a dead pid as
 *  absent and compares `instanceId` and `api` against `GET /hello` before
 *  trusting the port. */
export interface DiscoveryFile {
  pid: number;
  port: number;
  instanceId: string;
  api: number;
}

// ---------- Principals ----------

/** Who acts. A surface is one attachment of a client; an app is a package;
 *  a view is an app's view hosted by another app; the core is the daemon
 *  itself, which appears only as the author of entries it writes. */
export type PrincipalRef =
  | { kind: 'surface'; id: string }
  | { kind: 'app'; id: string }
  | { kind: 'view'; id: string; host: string }
  | { kind: 'core' };

/** The words a principal is shown by. */
export function principalWords(principal: PrincipalRef): string {
  switch (principal.kind) {
    case 'surface':
      return `surface:${principal.id}`;
    case 'app':
      return `app:${principal.id}`;
    case 'view':
      return `view:${principal.host}/${principal.id}`;
    case 'core':
      return 'core';
  }
}

/** Where a user entry came from: a person at a surface, a person steering
 *  a running turn, an app posting through the channel, or a realm. */
export type Origin = 'user' | 'steer' | 'app' | 'realm';

// ---------- Errors ----------

/** Every error body is `{ error, message }`; the codes are a closed list. */
export const ERROR_CODES = [
  'unauthorized',
  'scope',
  'not-found',
  'invalid',
  'busy',
  'unavailable',
  'refused',
  'storage.full',
  'stale-leaf',
  'turn-running',
  'call.settled',
  'terminal.bound',
  'schema.changed',
  'capability.denied',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ErrorBody {
  error: ErrorCode;
  message: string;
}

// ---------- Surfaces ----------

/** One registered client: a desktop window, the desktop's tray, or one
 *  CLI command. `commands: true` means a desktop window, which can draw
 *  cards and execute surface commands. */
export interface SurfaceAttachment {
  id: string;
  /** The paired peer a remote attachment registered through. */
  peer?: string;
  commands: boolean;
}

/** `GET /hello` before a token, with the proof of the daemon's identity
 *  when the client sent a nonce. */
export interface Hello {
  api: number;
  instanceId: string;
  /** The HMAC-SHA256 of the client's nonce keyed by the bootstrap token,
   *  as lowercase hex. */
  proof?: string;
}

/** `GET /hello` with an attachment token. */
export interface AttachedHello extends Hello {
  seq: number;
  attachments: SurfaceAttachment[];
  /** Sessions with a turn running now. */
  running: string[];
}

// ---------- The authority log ----------

/** One act that created, moved or removed authority. */
export type AuthorityAct =
  | { type: 'surface.registered'; id: string; commands: boolean }
  | { type: 'surface.detached'; id: string; reason: 'closed' | 'detached' | 'restart' }
  | { type: 'token.minted'; kind: 'bootstrap' | 'realm' | 'view'; app?: string }
  | { type: 'app.enabled'; app: string };

/** One line of `<data>/authority.jsonl`: an act with the answering
 *  principal. */
export type AuthorityEntry = { seq: number; at: string; by: PrincipalRef } & AuthorityAct;

// ---------- Apps ----------

export type AppState = 'found' | 'needs-review' | 'enabled' | 'disabled' | 'quarantined' | 'error';

/** One installed app as `GET /apps` lists it. `manifest` is the parsed
 *  `app.json`, or the placeholder of a folder that did not parse, whose
 *  `reason` says why. */
export interface AppRecord {
  id: string;
  manifest: Manifest;
  /** The consent facts the person accepted, or null before the first
   *  enable. */
  facts: string[] | null;
  state: AppState;
  /** Whether this machine can run the app as its manifest needs. */
  available: boolean;
  reason?: string;
  /** Whether the folder is a developer's dev-link. */
  dev: boolean;
}

// ---------- Models ----------

export type ProviderKind = 'hearthd' | 'ollama' | 'lmstudio' | 'openai-compatible';

/** One model card: `<provider>/<model>`, what it answers on, the window
 *  one request gets and how many run at once, as its provider publishes
 *  them. A card with no window is listed and cannot run. */
export interface ModelCard {
  id: string;
  kind: ModelKind;
  provider: string;
  label: string;
  contextTokens?: number;
  slots?: number;
  params?: number;
  vision?: boolean;
  tools?: boolean;
  location: 'local' | 'lan' | 'cloud';
  state: 'ready' | 'absent' | 'unavailable';
}

/** The card each kind runs on, and the utility card the core's own work
 *  (folds, titles, reviews) runs on. */
export type Roles = Partial<Record<ModelKind | 'utility', string>>;

export interface ProviderSummary {
  id: string;
  kind: ProviderKind;
  label: string;
  location: ModelCard['location'];
  status: 'ready' | 'unreachable' | 'unauthenticated' | 'error';
  /** The upstream's own words, rendered as quoted untrusted text. */
  message?: string;
  checkedAt: number;
}

/** `GET /models`. */
export interface ModelsAnswer {
  providers: ProviderSummary[];
  cards: ModelCard[];
  roles: Roles;
}

/** One chat message as the platform's own model API carries it. */
export type ChatContentPart =
  { type: 'text'; text: string } | { type: 'image'; asset: string; mediaType: string };

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | ChatContentPart[];
  toolCalls?: ToolCall[];
  toolCallId?: string;
}

export interface ToolCall {
  id: string;
  name: string;
  /** JSON-encoded arguments exactly as the model emitted them. */
  arguments: string;
}

export interface ToolDefinition {
  name: string;
  description: string;
  /** JSON Schema for the arguments object. */
  parameters: Record<string, unknown>;
}

/** The sampling an agent tunes, as the manifest declares it. */
export type Sampling = NonNullable<AgentDefinition['model']['sampling']>;

/** The body of `POST /models/complete` and of the channel's
 *  `models.complete`. */
export interface CompletionRequest {
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  sampling?: Sampling;
  reasoning?: 'none' | 'auto' | 'high';
}

/** Token counts as the runtime reported them, or as the shared estimator
 *  counted them with `estimated: true`. */
export interface Usage {
  input: number;
  output: number;
  cached?: number;
  estimated?: true;
}

export type CompletionStop = 'end_turn' | 'tool_calls' | 'length' | 'cancelled' | 'error';

/** One frame of a streamed completion. */
export type CompletionDelta =
  | { text: string; reasoning?: boolean }
  | { done: true; toolCalls?: ToolCall[]; usage?: Usage; stop: CompletionStop; error?: string };

// ---------- Sessions ----------

export type SessionStatus = 'idle' | 'running' | 'requires_action' | 'terminated';

export type StopReason =
  | 'end_turn'
  | 'length'
  | 'budget'
  | 'cancelled'
  | 'error'
  | 'refused'
  | 'app_disabled'
  | 'app_update'
  | 'interrupted';

export type AgentStop =
  | 'end_turn'
  | 'tool_calls'
  | 'length'
  | 'cancelled'
  | 'error'
  | 'refused'
  | 'interrupted'
  | 'budget';

/** The limits of a session and its descendants, as the manifest declares
 *  them; a field that is absent is no cap. */
export type Budget = NonNullable<AgentDefinition['budget']>;

/** One session as `GET /sessions` lists it. */
export interface Session {
  id: string;
  app: string;
  appVersion: string;
  agent: string;
  project?: string;
  startedBy?: PrincipalRef;
  title: string;
  preview: string;
  /** The card the next turn uses, when a person chose one. */
  model?: string;
  createdAt: string;
  updatedAt: string;
  status: SessionStatus;
  stopReason?: StopReason;
  leaf: string | null;
  entries: number;
  bytes: number;
  pinned: boolean;
  archived: boolean;
  rank: number;
  forkedFrom?: string;
  spawnedBy?: string;
  authoritySession: string;
  budget: Budget;
  lastTurn?: { id: string; stopReason: StopReason };
}

/** A part of a user message. */
export type UserPart =
  | { kind: 'text'; text: string }
  | { kind: 'asset'; asset: string; name: string; mediaType: string };

/** A part of an agent message. */
export type AgentPart = { kind: 'text'; text: string } | { kind: 'reasoning'; text: string };

/** The envelope every entry shares. Tree entries carry `parent`; the
 *  others are out of the tree and apply to the whole session. */
export interface EntryBase {
  seq: number;
  id: string;
  at: string;
  session: string;
  by: PrincipalRef;
  origin: Origin;
}

export type Entry = EntryBase &
  (
    | {
        type: 'session.created';
        app: string;
        appVersion: string;
        agent: string;
        authoritySession: string;
        project?: string;
        forkedFrom?: { session: string; leaf: string };
        spawnedBy?: { session: string; callId: string; parentLeaf: string | null };
        startedBy?: PrincipalRef;
      }
    | { type: 'session.title'; title: string }
    | {
        type: 'session.filing';
        project: string | null;
        pinned: boolean;
        archived: boolean;
        rank: number;
      }
    | { type: 'session.settings'; model?: string | null }
    | {
        type: 'session.definition';
        appVersion: string;
        agent: string;
        revision: string;
        model: string;
        contextTokens: number;
      }
    | { type: 'session.leaf'; to: string | null }
    | ({ type: 'session.budget' } & Budget)
    | {
        type: 'turn.started';
        turn: string;
        model: string;
        provider: string;
        location: ModelCard['location'];
        revision: string;
      }
    | { type: 'turn.finished'; turn: string; stopReason: StopReason }
    | { type: 'user.message'; parent: string | null; parts: UserPart[] }
    | {
        type: 'agent.message';
        parent: string | null;
        turn: string;
        parts: AgentPart[];
        toolCalls?: ToolCall[];
        usage?: Usage;
        stop: AgentStop;
        model: string;
        provider: string;
        error?: string;
      }
    | { type: 'agent.part'; turn: string; partId: string; text: string }
    | { type: 'repair.interrupted'; parent: string | null; turn: string; calls: string[] }
    | { type: 'repair.tail'; cut: number; skipped: number }
  );

export type EntryType = Entry['type'];

/** Whether an entry is a node of the branch tree. */
export function isTreeEntry(entry: Entry): entry is Entry & { parent: string | null } {
  return 'parent' in entry;
}

/** The body of a `user.message` posted to `/sessions/:id/events`. */
export interface UserMessageEvent {
  type: 'user.message';
  parts: UserPart[];
  /** The card this and later turns use. */
  model?: string;
  /** The leaf the client believes is current; a mismatch answers
   *  `stale-leaf` with the real one. */
  expectedLeaf?: string | null;
}

export interface UserInterruptEvent {
  type: 'user.interrupt';
}

export type SessionEvent = UserMessageEvent | UserInterruptEvent;

// ---------- Connectors ----------

/** One connector as `<data>/connectors.json` records it and as a
 *  Marketplace connector entry templates it. */
export interface ConnectorConfig {
  id: string;
  transport:
    | { kind: 'stdio'; command: string; args?: string[] }
    /** `headers` rides every request to the server. An `Authorization`
     *  key is refused when the connector is written, so OAuth stays the
     *  only credential path. */
    | { kind: 'http'; url: string; headers?: Record<string, string> };
  enabled: boolean;
  timeouts?: { connectMs?: number; callMs?: number };
  /** Environment variable → keychain reference; the reference must match
   *  `connector:<own id>/…`. */
  envSecrets?: Record<string, string>;
  /** The remote endpoints a stdio server talks to; its environment can
   *  reach nothing else. */
  endpoints?: string[];
  /** A pre-registered OAuth client id, when the server issued one. */
  clientId?: string;
  /** The space-separated scope every authorization request for this
   *  connector asks for. It wins over the scope a `WWW-Authenticate`
   *  challenge names, and only a registry entry authors it. */
  scope?: string;
}
