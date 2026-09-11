/**
 * The session API's wire vocabulary: what the platform daemon serves to
 * every surface, and the shapes that cross it. Versioned by one integer
 * major; additions are optional fields or new messages, never new
 * requirements on existing ones.
 *
 * This file is surface-facing protocol and must stay free of Node imports —
 * browser renderers import it directly.
 */
import type { CatalogModelState } from './control.ts';
import type { ToolCall } from './generation.ts';

/** The session API major. A peer on another major is told so and fails
 *  visibly; `GET /hello` answers it before authentication. */
export const PLATFORM_API = 1;

/**
 * Who a call comes from. The core knows the principal from the channel —
 * the keychain token for the local desktop, the peer key for an iroh
 * connection, the fork IPC channel for an app — never from a token the
 * caller could copy.
 */
export type Principal =
  { kind: 'surface'; id: string } | { kind: 'app'; id: string } | { kind: 'core' };

/** One capability a durable grant can carry (§4.3). The union grows as
 *  capabilities land; a reader ignores values it does not know. */
export type GrantCapability =
  | 'fs.read'
  | 'fs.write'
  | 'connector'
  | 'sessions.spawn'
  | 'panel.place'
  | 'schedule'
  | 'reader'
  | 'origin.read'
  | 'terminal';

/** A durable allowance the user created. A root is a grant whose subject
 *  is a folder or a single file; `fs.write` covers create, edit and
 *  delete. */
export interface Grant {
  principal: Principal;
  capability: GrantCapability;
  /** An absolute path (fs capabilities). */
  subject: string;
  /** What the user was shown when they granted it, verbatim. */
  label: string;
  createdAt: string;
}

/** What runs without asking: `manual` asks for every mutation and every
 *  outbound call, `auto` silences mutations on this machine and keeps the
 *  outbound cards, `skip` silences both. A level silences the prompt,
 *  never the record. */
export type PermissionLevel = 'manual' | 'auto' | 'skip';

/** The one dial, per app over a global default. */
export interface LevelState {
  global: PermissionLevel;
  /** An app's own level. Absent means the global one. */
  apps: Record<string, PermissionLevel>;
}

/** A paired surface. Pairing is the only act that creates authority and
 *  never expires; revocation closes the live connection. */
export interface SurfaceRecord {
  id: string;
  label: string;
  createdAt: string;
  /** The surface's iroh endpoint key (base32); absent for the local
   *  surface, which reaches the daemon over loopback with the token. */
  peerKey?: string;
  /** The last direct addresses this surface connected from, refreshed on
   *  every successful connection so an offline LAN reconnect works. */
  lastAddresses?: string[];
}

/** Core kinds, plus app-defined kinds namespaced app:<id>/<kind> and
 *  declared as data in the manifest. */
export type AskKind = 'tool' | 'root' | (string & {});

/**
 * A consent question addressed to every paired surface. Durable while
 * open; first answer wins; at the deadline the call fails with
 * `consent.unattended` instead of waiting forever.
 */
export interface Ask {
  id: string;
  kind: AskKind;
  /** Who the allowance would go to. */
  principal: Principal;
  sessionId?: string;
  /** Core-computed facts a card renders. `argumentsText` is what the model
   *  wrote and renders as quoted untrusted text; everything else the core
   *  resolved itself. */
  facts: {
    tool?: string;
    /** The resolved absolute path a file tool would touch. */
    path?: string;
    /** The command a shell tool would run. */
    command?: string;
    argumentsText?: string;
    /** The path lies in the deny-read set: even a read-only tool asks. */
    denyRead?: boolean;
    /** What a `root` ask requests: the shape and the wanted capability. */
    shape?: 'folder' | 'file';
    want?: GrantCapability;
    /** A `connector.tools` ask: the connector, its purpose, and the
     *  installed connectors the card offers, each with the measured
     *  prompt cost of its pinned tools. */
    slot?: string;
    purpose?: string;
    choices?: { connector: string; tokenCost: number }[];
    /** The connector a `connector.use`, `connector.tools` or
     *  `connector.login` ask names. */
    connector?: string;
    /** A `connector.tools` ask: the tool names awaiting acceptance, with
     *  the descriptions the user has never seen. */
    tools?: { name: string; description: string }[];
    /** A `connector.login` ask names the issuer and the loopback port
     *  before any authorization URL is issued. */
    issuer?: string;
    port?: number;
    /** A `sandbox.violation` card: the paths and hosts the quiet tier
     *  denied; empty on the not-pre-checked card. */
    paths?: string[];
    hosts?: string[];
    /** The quiet run hit its wall deadline, so nothing was pre-checked. */
    notPreChecked?: boolean;
    /** A `bash` ask on a machine without sandbox enforcement. */
    unsandboxed?: boolean;
    /** An app whose tools run under its own sandbox; the card names it. */
    sandbox?: string;
    /** A `sessions.spawn` ask: the app the caller would start a session
     *  in, which runs under that app's own principal and grants. */
    app?: string;
    /** An `origin.read` ask: the origin whose read raised the card, named
     *  as the example of what the browser profile reaches. The grant the
     *  yes mints covers the app's reads of every site. */
    origin?: string;
    /** A `tool` ask for `bash` the command review sent to the human: why
     *  it did, and the correctness finding where it made one. */
    review?: { reason: string; correctness?: string };
    /** A `terminal` ask: the absolute path of the binary the shell would
     *  start, which the card names. */
    shell?: string;
  };
  createdAt: string;
  deadline: string;
}

/** The answer to an ask. `grant` records a durable allowance beside the
 *  one-time yes: `{ path, capability }` on a tool or root ask. */
export interface AskAnswer {
  allow: boolean;
  grant?: { path: string; capability: GrantCapability };
  /** A `connector.tools` answer: the connector the user accepted. */
  connector?: string;
}

/** Marker an image tool result uses to hand surfaces an artifact name;
 *  the image is served on `GET /session/:id/file/:name`. */
export const IMAGE_MARKER = /^\[image:([a-z0-9]+\.[a-z0-9]{1,8})\]$/;

export function imageMarker(name: string): string {
  return `[image:${name}]`;
}

// ---------- The session log (docs/PLATFORM.md §5) ----------

/** One piece of a message. `parts` is reserved wider than what is
 *  implemented — image, audio and citation come later — so new content
 *  never forces a format flag day. A reader skips kinds it does not know. */
export type EntryPart =
  | { kind: 'text'; text: string }
  | {
      kind: 'file';
      /** The opaque handle the core resolves; the model sees the token
       *  `file:<handle>` beside the name. */
      handle: string;
      name: string;
      /** The absolute path of an attached file outside the session's
       *  `files/`; an artifact carries none — its handle is its basename.
       *  Resolved and read by the core alone. */
      path?: string;
    }
  | {
      kind: 'image';
      /** The opaque handle the core resolves, and the key a description
       *  entry names. */
      handle: string;
      name: string;
      /** The absolute path of the picture on the platform machine. */
      path: string;
      /** The `image/*` type the data URL carries. */
      mediaType: string;
    };

/** What started a user entry. */
export type UserOrigin = 'user' | 'steer' | 'scheduler' | 'heartbeat' | { agent: string };

export type AssistantStop =
  | 'stop'
  | 'length'
  | 'tool_calls'
  | 'cancelled'
  | 'interrupted'
  | 'error'
  | 'tool-limit'
  | 'refused'
  | 'app-disabled';

interface EntryBase {
  /** 8 hex characters, unique inside the session. */
  id: string;
  /** ISO timestamp. */
  at: string;
  /** The global sequence; the event stream replays by it. */
  seq: number;
}

/** Entries that hang in the conversation tree. */
interface TreeEntryBase extends EntryBase {
  /** The parent tree entry; null at the root. */
  parentId: string | null;
}

export interface UserEntry extends TreeEntryBase {
  type: 'user';
  parts: EntryPart[];
  origin: UserOrigin;
  by: Principal;
}

export interface AssistantEntry extends TreeEntryBase {
  type: 'assistant';
  parts: EntryPart[];
  toolCalls?: ToolCall[];
  model: string;
  /** The resolved provider id — the per-turn disclosure of where
   *  inference ran, made durable. */
  inference: string;
  /** What fenced the turn's tool calls. */
  sandbox: 'core' | 'none' | `app:${string}`;
  /** The engine's own token counts for the call this entry closes; a
   *  measurement, so a surface reads it instead of counting characters. */
  usage?: { promptTokens: number; completionTokens: number };
  stop: AssistantStop;
  error?: string;
  /** The surface that aborted, on `stop: 'cancelled'`. */
  abortedBy?: string;
}

export interface ConsentEntry extends TreeEntryBase {
  type: 'consent';
  callId: string;
  name: string;
  app: string;
  decision: 'allowed' | 'refused' | 'unattended';
  by: 'user' | 'grant' | 'level' | 'manifest' | 'sandbox' | 'review';
  answeredBy?: string;
  grantAdded?: boolean;
  /** The kind of ask a tool body raised for this call. */
  ask?: AskKind;
  /** The command review that decided, and the model it spent where it
   *  reached the reviewer stage. */
  review?: {
    stage: 'judge' | 'reviewer';
    model?: string;
    risk?: 'low' | 'high' | 'too_destructive';
    authorization?: 'explicitly_no' | 'neutral' | 'explicitly_yes';
    correctness?: string;
  };
}

export interface ToolResultEntry extends TreeEntryBase {
  type: 'tool_result';
  callId: string;
  name: string;
  /** Capped; exactly what the model saw. */
  result: string;
  isError: boolean;
  display?: string;
  /** An artifact in the session's `files/` holding the uncapped output. */
  spill?: string;
  /** Artifacts in `files/` this call produced. */
  files?: string[];
  /** Absolute paths this call created or changed. */
  wrote?: string[];
}

export interface CompactionEntry extends TreeEntryBase {
  type: 'compaction';
  /** Model-written, marked derived and untrusted in the prompt. */
  summary: string;
  /** The entry the kept tail starts at; the compaction applies only when
   *  this is an ancestor of the current leaf. */
  tailStart: string;
  tokensBefore: number;
  model: string;
  /** The provider that folded the history, so a summary that left the
   *  machine says so. */
  inference: string;
}

export interface AppEntryRecord extends TreeEntryBase {
  type: 'app';
  app: string;
  kind: string;
  data: unknown;
  /** With `context` the loop feeds the entry to the model; without, it is
   *  display and state only. Never skippable in a transcript. */
  context?: string;
}

export interface RepairEntry extends TreeEntryBase {
  type: 'repair';
  truncatedBytes: number;
  reason: string;
}

/** Out of tree; latest wins. */
export interface TitleEntry extends EntryBase {
  type: 'title';
  title: string;
}

/** Out of tree; latest wins. Where the session sits in the sidebar: its
 *  project, whether it is pinned or archived, and its manual rank. */
export interface FilingEntry extends EntryBase {
  type: 'filing';
  project: string | null;
  pinned: boolean;
  archived: boolean;
  rank: number;
}

/** Out of tree; latest wins. Rewind appends one; the next user entry
 *  parents to its `leaf`. */
export interface LeafEntry extends EntryBase {
  type: 'leaf';
  leaf: string;
}

/** Out of tree; latest wins. */
export interface SettingsEntry extends EntryBase {
  type: 'settings';
  settings: Record<string, unknown>;
}

/** Out of tree; latest wins per `partId`. The durable snapshot of streamed
 *  text, written every 2 seconds or 512 characters and finalised into the
 *  assistant entry at the end of the turn — reconnect is plain replay and a
 *  crash mid-turn keeps the partial reply. */
export interface PartEntry extends EntryBase {
  type: 'part';
  partId: string;
  kind: 'text';
  status: 'streaming' | 'final';
  text: string;
}

/** Why an image carries no description. */
export type DescriptionFailure = 'vision_model_absent' | 'engine_failed' | 'timed_out' | 'over_cap';

/** Out of tree; latest wins per `handle`. What a chat model that takes no
 *  image parts reads in place of one: the vision model's own words, or the
 *  reason there are none. Derived and untrusted, like a compaction
 *  summary — an image can carry an instruction, and here it becomes text.
 *  Reprocessing appends another, and the newest is the one in force. */
export interface DescriptionEntry extends EntryBase {
  type: 'description';
  /** The image part this describes. */
  handle: string;
  /** The vision model that wrote it; null when none did. */
  model: string | null;
  /** The description; null when none could be made. */
  text: string | null;
  reason?: DescriptionFailure;
}

export type SessionEntry =
  | UserEntry
  | AssistantEntry
  | ConsentEntry
  | ToolResultEntry
  | CompactionEntry
  | AppEntryRecord
  | RepairEntry
  | TitleEntry
  | FilingEntry
  | LeafEntry
  | SettingsEntry
  | PartEntry
  | DescriptionEntry;

/** The entry kinds that hang in the branch tree and move the leaf; every
 *  other kind — title, filing, settings, leaf, part, description — sits
 *  beside it. */
const TREE_ENTRY_TYPES: ReadonlySet<SessionEntry['type']> = new Set<SessionEntry['type']>([
  'user',
  'assistant',
  'consent',
  'tool_result',
  'compaction',
  'app',
  'repair',
]);

export function isTreeEntry(entry: SessionEntry): boolean {
  return TREE_ENTRY_TYPES.has(entry.type);
}

/** Line 1 of every session file. A different `v` is refused with a visible
 *  error and the file left untouched — the one loud break. */
export interface SessionHeader {
  type: 'session';
  v: 1;
  id: string;
  createdAt: string;
  app: string;
  api: number;
  forkedFrom?: { session: string; leaf: string };
  /** The session and the app that spawned this one; absent on a session a
   *  person started. */
  spawnedBy?: { session: string; app: string };
}

/** One session as `GET /session` lists it, served from the index. */
export interface SessionSummary {
  id: string;
  app: string;
  title: string;
  /** The first user text, clipped for the list. */
  preview: string;
  model?: string;
  createdAt: string;
  updatedAt: string;
  entries: number;
  bytes: number;
  leaf: string | null;
  forkedFrom?: string;
  /** The parent session, on a session an agent spawned. */
  spawnedBy?: string;
  project: string | null;
  pinned: boolean;
  archived: boolean;
  /** Manual sidebar order, highest first; the creation time in
   *  milliseconds until the session is dragged. */
  rank: number;
}

/** What `GET /session/:id/harness` answers: the card this session's next
 *  turn runs on and what the tool budget measured against it. A surface
 *  draws these numbers and derives none of its own — the renderer never
 *  receives a tool definition, so it cannot cost one. */
export interface SessionHarness {
  model: string;
  contextTokens: number;
  /** The card's raw parameter count; null when the row states none. */
  params: number | null;
  budgetTokens: number;
  /** What the core tools and the app's own take, before any connector. */
  mandatoryTokens: number;
  /** Declared tools this card is too small for, with the parameter count
   *  each asks for. */
  withheld: { name: string; minParams: number }[];
  /** Every connector attached to the app, in attachment order, with what
   *  its whole tool group costs and whether it fit. */
  connectors: { id: string; tools: number; tokens: number; admitted: boolean }[];
}

/** A project: one folder under its app's workspace, and the instructions
 *  its sessions read. Which sessions belong to it is their filing entry. */
export interface ProjectRecord {
  id: string;
  app: string;
  name: string;
  instructions: string;
  /** Manual sidebar order, highest first. */
  rank: number;
  createdAt: string;
  /** The folder on the platform machine; null when the app has no workspace. */
  folder: string | null;
}

// ---------- Events ----------

/** Everything the one event stream carries. Durable frames are `entry`
 *  frames — the log and the stream are the same object, and
 *  `GET /event?after=<seq>` replays them. Everything else is transient:
 *  a reconnecting client refetches state instead. */
export type PlatformEvent =
  | { type: 'entry'; sessionId: string; seq: number; entry: SessionEntry }
  /** The turn resolved its card before its first model round, so a
   *  surface draws where it runs before the first token. */
  | {
      type: 'turn/started';
      sessionId: string;
      model: string;
      provider: string;
      location: 'local' | 'lan' | 'cloud';
    }
  | { type: 'turn/finished'; sessionId: string }
  /** A transient hint that never reduces into state; the part's durable
   *  snapshot arrives as a `part` entry. */
  | { type: 'chunk'; sessionId: string; partId: string; delta: string }
  /** A long call's live output — a full snapshot, not a delta. */
  | { type: 'run/output'; sessionId: string; runId: string; output: string }
  | { type: 'session/created'; sessionId: string }
  | { type: 'session/updated'; sessionId: string }
  | { type: 'session/deleted'; sessionId: string }
  | { type: 'ask/opened'; ask: Ask }
  | {
      type: 'ask/closed';
      askId: string;
      allow: boolean;
      /** The surface that answered; absent when the deadline expired. */
      answeredBy?: string;
      outcome: 'answered' | 'expired';
    }
  | { type: 'app/event'; app: string; name: string; sessionId?: string; data: unknown }
  | { type: 'notify'; title: string; body: string; sessionId?: string }
  | { type: 'app/enabled'; app: string }
  | { type: 'app/disabled'; app: string }
  | { type: 'app/changed'; app: string }
  | { type: 'grant/changed' }
  /** The permission level moved, globally or for one app: every surface
   *  that draws it refetches `GET /level`. */
  | { type: 'level/changed' }
  | { type: 'project/changed' }
  | { type: 'connector/status'; connector: string; state: ConnectorState; error?: string }
  /** How far a catalogue install has got. A download runs inside one
   *  request, so a surface that opened mid-install and every other paired
   *  surface learn the phase from here; `error` carries the refusal. */
  | {
      type: 'market/install';
      id: string;
      phase: 'downloading' | 'verifying' | 'unpacking' | 'installed' | 'failed';
      error?: string;
    }
  /** A model's load state moved, relayed from the engine's own stream;
   *  `progress` fills while the weights download. */
  | {
      type: 'model/residency';
      modelId: string;
      state: CatalogModelState;
      progress?: { receivedBytes: number; totalBytes: number };
    }
  /** A provider record was added, removed, or moved to another status:
   *  the picker and the Providers page refetch the merged catalogue. */
  | { type: 'provider/changed'; provider: string }
  /** An install-wide reader promotion changed: the readers settings row
   *  refetches which app serves which extension. */
  | { type: 'reader/changed' }
  /** A surface dialed to pair and is waiting on a fingerprint confirm, or
   *  a pairing was answered: the surfaces UI refetches. */
  | { type: 'surface/pairing' }
  /** The stream's send queue overflowed or the cursor is ahead of the
   *  writer: refetch `/hello`, the catalogs and the visible session, then
   *  resume from the last durable seq. */
  | { type: 'resync' };

// ---------- Sandbox (docs/PLATFORM.md §9) ----------

/** What one fenced run may touch. The host computes this from the app,
 *  the grants and the session; a provider only enforces it, and an app
 *  never authors one. */
export interface SandboxPolicy {
  cwd: string;
  fs: { denyRead: string[]; allowRead: string[]; allowWrite: string[]; denyWrite: string[] };
  net:
    | { mode: 'none' }
    | { mode: 'loopback'; ports: number[] }
    | { mode: 'hosts'; allow: string[]; deny: string[] }
    | { mode: 'all' };
  env: { inherit: 'none' | 'path'; set: Record<string, string> };
  limits: { wallMs?: number };
}

/** What a provider can actually hold, reported honestly: a weaker mode
 *  that looks like a boundary is the fallback rule 10 forbids. */
export interface SandboxCapabilities {
  fsRead: 'enforced' | 'none';
  fsWrite: 'enforced' | 'none';
  net: 'enforced' | 'hosts' | 'none';
  process: 'tree' | 'none';
  /** Shown verbatim in settings and on the card. */
  status: string;
}

// ---------- Connectors (docs/PLATFORM.md §8) ----------

export type ConnectorState =
  'disabled' | 'connecting' | 'connected' | 'needs_auth' | 'needs_client_registration' | 'failed';

/** One configured MCP server, owned by the daemon for the whole install.
 *  `<data>/connectors.json` holds these, keyed by the immutable id; a
 *  rename is a new connector. Secret values are never in the file. */
export interface ConnectorConfig {
  id: string;
  /** `app` is an app-backed connector (§7.11): the providing app's
   *  enablement is its lifecycle, its manifest tools are the tool list,
   *  and calls ride the app-host channel — no MCP process. */
  transport:
    | { kind: 'stdio'; command: string; args?: string[] }
    /** `headers` rides every request to the server. An `Authorization`
     *  key is refused when the connector is written, so OAuth stays the
     *  only credential path. */
    | { kind: 'http'; url: string; headers?: Record<string, string> }
    | { kind: 'app'; app: string };
  enabled: boolean;
  timeouts?: { connectMs?: number; callMs?: number };
  /** Environment variable → keychain reference; the reference must match
   *  `connector:<own id>/…`. */
  envSecrets?: Record<string, string>;
  /** The remote endpoints a stdio server talks to; under sandbox
   *  enforcement its process can reach nothing else. */
  endpoints?: string[];
  /** A pre-registered OAuth client id, when the server issued one. */
  clientId?: string;
  /** The space-separated scope every authorization request for this
   *  connector asks for. It wins over the scope a `WWW-Authenticate`
   *  challenge names, and only a registry entry authors it. */
  scope?: string;
}

/** One tool as the connector's settings page and the bind card list it.
 *  `pinned` means the user accepted this name with this description; an
 *  unpinned tool is pending and reaches no agent. */
export interface ConnectorTool {
  name: string;
  description: string;
  pinned: boolean;
  /** Set while the user has switched this tool off: it is never pinned and
   *  never offered again as new. */
  off: boolean;
  /** The measured prompt cost of this tool's definition, in tokens. A tool
   *  the connector is not listing costs nothing, because nothing carries
   *  its definition into a prompt. */
  tokens: number;
}

/** One connector as `GET /connector` lists it. */
export interface ConnectorInfo {
  config: ConnectorConfig;
  state: ConnectorState;
  error?: string;
  tools: ConnectorTool[];
  /** The measured prompt cost of the pinned tool definitions, in tokens;
   *  the bind card shows it. */
  tokenCost: number;
  /** The slot bindings that name this connector. */
  bindings: ConnectorBinding[];
  /** Set while the catalogue entry this connector was installed from
   *  differs from the configuration on disk. The catalogue never rewrites
   *  what is configured, so the page offers a re-install instead. */
  registryChanged?: boolean;
}

/** One connector attached to one app; the durable record in
 *  `<data>/connector-grants.json`. Which of the connector's tools exist is
 *  the pinned set on the connector itself. */
export interface ConnectorBinding {
  app: string;
  connector: string;
  /** Set while the user has switched the attachment off: it stays and
   *  contributes no tools. Absent means enabled. */
  disabled?: boolean;
}

// ---------- Terminals (docs/launch/06, "The terminal") ----------

/** One terminal as `POST /terminal` answers it and as the stream's first
 *  frame carries it. The id is the client's own: a panel re-attaches by
 *  it and is given the scrollback, so nothing correlates ids anywhere. */
export interface TerminalSnapshot {
  id: string;
  /** The app whose window the terminal was opened in; the grant names it. */
  app: string;
  /** The folder the shell started in. It is where the shell starts, not
   *  where it stays: `cd` leaves it. */
  cwd: string;
  /** The shell's own name: PowerShell, zsh, bash. */
  shell: string;
  status: 'running' | 'exited';
  /** The scrollback, capped at the core's line ring. */
  history: string;
  exitCode: number | null;
}

/** A frame on `GET /terminal/:id/stream`: the snapshot once, then the
 *  bytes as they come, then the exit. This is a byte stream and not the
 *  platform event bus, whose bounded queue answers overflow with a
 *  resync. */
export type TerminalFrame =
  | { type: 'snapshot'; snapshot: TerminalSnapshot }
  | { type: 'output'; data: string }
  | { type: 'exited'; exitCode: number };

// ---------- Marketplace (docs/launch/07 D1) ----------

/** An app or a plugin: one release artifact, and every consent fact the
 *  enable card will ask for. `kind` is computed from the manifest, and
 *  `facts` is `consentedFacts` of it, so the browse card cannot promise
 *  less than the enable card asks. */
interface MarketArtifactEntry {
  kind: 'app' | 'plugin';
  id: string;
  name: string;
  version: string;
  api: number;
  description: string;
  author: string;
  homepage: string;
  license: string;
  url: string;
  sha256: string;
  bytes: number;
  /** An `https:` URL, or a `data:image/svg+xml` or `data:image/png` one.
   *  Absent when the manifest names no icon, and the kind's role mark
   *  stands instead. */
  icon?: string;
  /** Who published it and where the bytes came from. `repo` is written only
   *  for a public repository, and its absence is what the provenance line
   *  prints as "source not public". */
  source: { repo?: string; publisher: string; firstPublished: string };
  facts: string[];
}

/** A connector: no artifact and no repository behind it, so it carries a
 *  `ConnectorConfig` template instead. `enabled` is not on it — the
 *  Install click is the consent, and nothing is written into
 *  `connectors.json` until then. */
interface MarketConnectorEntry {
  kind: 'connector';
  id: string;
  name: string;
  description: string;
  homepage: string;
  config: Omit<ConnectorConfig, 'id' | 'enabled'>;
  /** Hearthscale's own editorial row: there is no repository behind it and
   *  no release to date. */
  source: { publisher: string };
}

/** One row of the catalogue. Ids are global across the three kinds. */
export type MarketEntry = MarketArtifactEntry | MarketConnectorEntry;

/** What `GET /hello` answers. Before authentication only `api` and
 *  `instanceId` — enough to detect a stale discovery file, naming nothing
 *  else about the install. */
export interface PlatformHello {
  api: number;
  /** Fresh per daemon start; a client compares it with the discovery
   *  file before it trusts the port. */
  instanceId: string;
  identity?: Principal;
  node?: string;
  /** The highest allocated global sequence. */
  seq?: number;
  /** Increases on any server-scope change (apps, grants, connectors). */
  catalogSeq?: number;
  /** The disposable index's state while it rebuilds. */
  index?: { state: 'ready' | 'rebuilding'; done: number; total: number };
  /** What the machine's sandbox provider can hold (§9). */
  sandbox?: SandboxCapabilities;
  /** The sessions with a turn running right now, so a surface that opens
   *  or reconnects mid-turn draws the right state at once. */
  running?: string[];
}

// ---------- The account (docs/launch/03 §C) ----------

/** What `GET /account` answers: the local state and nothing else. The
 *  account name is never device state, so it is not here. */
export interface AccountState {
  linked: boolean;
  /** The approval URL while a link is in flight, and null otherwise. */
  linking: string | null;
  /** The account service's origin, and null where the platform names none. */
  origin: string | null;
}

/** One device on the account. `kind` is the identity the machine linked:
 *  its platform key or its inference key. The name comes from another
 *  machine, so a surface renders it as plain text. */
export interface AccountDevice {
  endpointId: string;
  kind: 'platform' | 'inference';
  name: string;
  /** This machine's own row. */
  self: boolean;
}

/** What `GET /account/directory` answers while the api answers. Nothing
 *  caches it: the listing lives for as long as the card is open. */
export interface AccountDirectory {
  account: { name: string };
  devices: AccountDevice[];
}
