/**
 * The session API's wire vocabulary: what the platform daemon serves to
 * every surface and the shapes that cross it. Versioned by one integer
 * major, answered by `GET /hello` before any token; a peer on another
 * major is told so and fails visibly.
 *
 * This file is surface-facing protocol and stays free of Node imports:
 * browser renderers import it directly.
 */
import type { ModelIdentity } from './control.ts';
import type {
  AgentDefinition,
  ChatIconRole,
  Manifest,
  ModelKind,
  SettingValues,
} from './manifest.ts';
import type { OpenedFile } from './view.ts';

/** The session API major. */
export const PLATFORM_API = 3;

/** The bound on a daemon's close, from `POST /shutdown` or a signal to the
 *  end of its process: the running turns drain, then the teardown runs,
 *  inside it. A client that asked for the close ends the daemon's process
 *  tree once the bound has passed. */
export const SHUTDOWN_MS = 30_000;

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

/** Where a message or a call came from: the person, the person while a
 *  turn ran, an app's backend, an agent, a view, or a window's own act
 *  outside any conversation. */
export type Origin = 'user' | 'steer' | 'app' | 'agent' | 'view' | 'surface';

/** What every tool call, session write and job carries: who acts, where
 *  the words came from, and the chain of principals the call crossed,
 *  outermost first. */
export interface CallContext {
  principal: PrincipalRef;
  origin: Origin;
  chain: PrincipalRef[];
  session?: string;
  turn?: string;
  call?: string;
  authoritySession?: string;
}

// ---------- Authority: levels, grants, asks ----------

/** `manual` is Supervised, `auto` is Auto, `skip` is Full access and
 *  `bypass` is Bypass all permissions, which only an app's own level
 *  holds. */
export type PermissionLevel = 'manual' | 'auto' | 'skip' | 'bypass';

/** The name of each level as every surface shows it; the authority line
 *  of a change carries the name the person read. */
export const PERMISSION_LEVEL_LABELS: Record<PermissionLevel, string> = {
  manual: 'Supervised',
  auto: 'Auto',
  skip: 'Full access',
  bypass: 'Bypass all permissions',
};

/** A model loading into memory, in the chat's and the CLI's words, with
 *  the share done where the Server reports it. */
export function loadingWords(label: string, load: number | null): string {
  return `Loading ${label} into memory${load === null ? '' : `, ${Math.round(load * 100)} %`}`;
}

/** A model reading a turn's prompt before its first words, in the chat's
 *  words. */
export function readingWords(processed: number, total: number): string {
  return `Reading the conversation, ${Math.floor((processed / total) * 100)} %`;
}

/** The warning a person reads before an app goes to Bypass all
 *  permissions, in the window's dialog and in the CLI. */
export function bypassWarning(app: string): { title: string; body: string } {
  return {
    title: `Bypass all permissions for ${app}?`,
    body: `${app}'s agent runs every command with no sandbox and no checks. It can read, change and delete any of your files, your browser profiles and saved passwords, and Hearthscale's own settings and permissions. A web page, a file or a message it reads can tell it to do harm, and nothing stops it. Use this only with an app and a model you trust.`,
  };
}

/** The levels: a global level, the apps that set their own, and why Auto
 *  cannot be chosen now, absent while it can. */
export interface LevelState {
  global: PermissionLevel;
  apps: Record<string, PermissionLevel>;
  autoUnavailable?: string;
}

/** The rights a grant may hold; a closed list. */
export const RIGHTS = [
  'fs.read',
  'fs.write',
  'net.host',
  'connector',
  'capability',
  'sessions.create',
  'terminal',
  'reader',
] as const;

export type Right = (typeof RIGHTS)[number];

/** One durable allowance. `fs.write` implies `fs.read`. A grant with
 *  `session` belongs to that session and its helpers, and ends with it.
 *  `pin` is the hash of a tool's name, description, schemas and flags. */
export interface Grant {
  principal: PrincipalRef;
  right: Right;
  subject: string;
  label: string;
  createdAt: string;
  pin?: string;
  session?: string;
}

/** What a card asks about. One `tool` kind covers a core tool, an app's
 *  own tool, a connector tool and another app's capability; an app's own
 *  question is `app:<id>/<kind>`. */
export type AskKind =
  | 'tool'
  | 'root'
  | 'connector.tools'
  | 'connector.login'
  | 'app.login'
  | 'terminal'
  | 'app.dev'
  | 'sandbox.violation'
  /** The agent's own question to the person, which grants nothing. */
  | 'question'
  /** A form an app's MCP server asks the person to fill, which grants
   *  nothing. */
  | 'elicitation'
  | `app:${string}`;

/** One answer a card offers, with the grant the core computed for it. */
export interface AskOption {
  id: string;
  label: string;
  /** The option is a pick: the person chooses a folder or a file, and the
   *  answer carries its path. */
  pick?: 'folder' | 'file';
  grant?: {
    principal: PrincipalRef;
    right: Right;
    subject: string;
    scope: 'session' | 'always';
    pin?: string;
  };
}

/** The facts a card draws, as the core established them. */
export interface AskFacts {
  /** The tool's name; `source` names where it comes from when it is not
   *  a core tool, and `sourceName` is that app's or connector's name. */
  tool?: string;
  source?: string;
  sourceName?: string;
  /** The names of the apps a call made inside other calls went through,
   *  after the conversation's app and before the tool's source. */
  via?: string[];
  /** The words the card names the act by: a tool's manifest title, or an
   *  app question's title from its manifest. */
  title?: string;
  /** The agent's question, on a `question` card; its options are the
   *  choices it offers. */
  question?: string;
  /** The label of the control the person pressed in a view, as the view
   *  reported it. */
  label?: string;
  arguments?: string;
  /** The absolute path a file call would touch. */
  path?: string;
  command?: string;
  /** No fence holds the command. */
  unfenced?: true;
  /** A fenced run tripped over these; `stderr` holds the lines that said
   *  so. */
  paths?: string[];
  hosts?: string[];
  stderr?: string;
  /** What a backend wants a folder for, on a `root` card it raised. */
  purpose?: string;
  /** On a `root` card: whether it is about a folder or one file. */
  shape?: 'folder' | 'file';
  /** An app's own question, or an elicitation's message: the app's words. */
  text?: string;
  /** On an elicitation card: the form, as the JSON Schema object the
   *  server sent. */
  schema?: Record<string, unknown>;
  /** A connector card: the connector, and the tools waiting on a bulk
   *  card, or the sign-in's issuer, or the device code the person types
   *  at the verification address. An app's sign-in card carries the
   *  issuer, the scopes, and the code or the sign-in a window starts
   *  with the authorization endpoint its browser opens. */
  connector?: string;
  tools?: { name: string; description: string }[];
  issuer?: string;
  userCode?: string;
  verificationUri?: string;
  scopes?: string[];
  login?: string;
  authorizationEndpoint?: string;
}

export interface Ask {
  id: string;
  kind: AskKind;
  principal: PrincipalRef;
  /** The principals the call crossed, outermost first. */
  chain: PrincipalRef[];
  session?: string;
  /** The root of the session's tree of helpers: where a helper's card is
   *  drawn, and the scope a session answer covers. */
  authoritySession?: string;
  turn?: string;
  callId?: string;
  facts: AskFacts;
  options: AskOption[];
  openedAt: string;
  /** Absolute; absent on a parked ask, which waits for a window. */
  deadline?: string;
}

export interface AskAnswer {
  allow: boolean;
  option?: string;
  /** What the person picked for a pick option. */
  path?: string;
  /** The person's own words, answering a `question` card. */
  text?: string;
  /** The form's values, answering an `elicitation` card. */
  content?: Record<string, unknown>;
}

/** What the fence proved, once per boot: a fenced run tried to read the
 *  platform keychain and to reach the daemon's port, and the fence is
 *  enforced only when both were blocked. The third try runs the Node
 *  binary inside the fence, which is what an app host needs. */
export interface SandboxReport {
  enforced: boolean;
  status: string;
  tries: {
    keychain: 'blocked' | 'reachable' | 'untested';
    port: 'blocked' | 'reachable' | 'untested';
    node: 'ran' | 'failed' | 'untested';
  };
}

// ---------- Environments ----------

export type EnvironmentKind = 'process' | 'vm';

/** What an environment kind enforces on this machine, computed once per
 *  boot. An app is available only when every enforcement its manifest
 *  relies on is true. */
export interface Enforcement {
  files: boolean;
  network: boolean;
  listen: boolean;
  children: boolean;
  reason?: string;
}

/** One folder an app's host reaches, by the handle its channel names. */
export interface Mount {
  handle: string;
  path: string;
  mode: 'read' | 'read-write';
}

/** `GET /apps/:id/environment`: the kind, what it enforces, the mounts
 *  and the hosts the relay may reach, and the running host when one is. */
export interface AppEnvironment {
  kind: EnvironmentKind;
  enforces: Enforcement;
  mounts: Mount[];
  network: string[];
  host?: { pid: number; since: string };
}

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
  commands: boolean;
}

/** The tab commands a tool body may send to the session's executor
 *  surface; a desktop window executes the set for any app. A command
 *  drives the page of the app's first surface, in the manifest's order,
 *  placed in the rail or a tab: a `web` surface's own page, or the web
 *  page of a view's tab, which reaches only the hosts the app declares; an
 *  app with no such surface is refused. `navigate` loads an address in
 *  the session's tab, opening it when the session has none, hidden for a
 *  view's tab; `evaluate` runs a script and answers its value;
 *  `screenshot` answers the page as an asset; `show` puts the tab in
 *  front of the person; `close` ends it. */
export const SURFACE_OPS = ['navigate', 'evaluate', 'screenshot', 'show', 'close'] as const;

export type SurfaceOp = (typeof SURFACE_OPS)[number];

/** One command, sent to the session's executor only. `id` is the
 *  command's own id; `callId` the tool call that issued it. */
export interface SurfaceCommand {
  id: string;
  session: string;
  app: string;
  callId: string;
  op: SurfaceOp;
  args: Record<string, unknown>;
}

/** The executor's answer: the page's address and title, a script's
 *  value, a screenshot's asset, or the error the command met. */
export interface SurfaceResult {
  id: string;
  /** The page's address and title after the command. */
  url?: string;
  title?: string;
  result?: unknown;
  asset?: string;
  /** Whether the tab is in the conversation's panel, where the person
   *  sees it with the conversation; false while it is hidden until
   *  `show`. Every answer but `close`'s carries it. */
  shown?: boolean;
  error?: string;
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
  sandbox: SandboxReport;
  /** Every environment kind this daemon runs, with what it enforces. */
  environments: { kind: EnvironmentKind; enforces: Enforcement }[];
}

// ---------- The authority log ----------

/** One act that created, moved or removed authority. */
export type AuthorityAct =
  | { type: 'surface.registered'; id: string; commands: boolean }
  | { type: 'surface.detached'; id: string; reason: 'closed' | 'detached' | 'restart' }
  | { type: 'token.minted'; kind: 'bootstrap' | 'view'; app?: string }
  | { type: 'app.enabled'; app: string }
  | { type: 'app.disabled'; app: string }
  | { type: 'app.revoked'; app: string }
  | { type: 'app.removed'; app: string }
  | { type: 'app.dev-linked'; app: string; path: string }
  | { type: 'grant.added'; grant: Grant }
  | { type: 'grant.revoked'; grant: Grant }
  | { type: 'level.set'; app?: string; level: PermissionLevel | null; label: string }
  | { type: 'ask.answered'; ask: string; kind: AskKind; option: string; allow: boolean }
  /** A line an app page typed into a shell it opened, and whether it
   *  reached the shell. */
  | { type: 'terminal.line'; app: string; terminal: string; line: string; allowed: boolean }
  | { type: 'root.attached'; session: string; path: string }
  | { type: 'memory.switched'; enabled: boolean }
  | { type: 'memory.userWide'; app: string; on: boolean }
  | { type: 'connector.installed'; connector: string }
  | { type: 'connector.removed'; connector: string }
  | { type: 'plugin.attached'; plugin: string; app: string }
  | { type: 'plugin.detached'; plugin: string; app: string }
  | { type: 'connector.attached'; connector: string; app: string }
  | { type: 'connector.detached'; connector: string; app: string }
  | { type: 'connector.tools'; connector: string; app: string; accepted: string[] }
  | { type: 'connector.tool-off'; connector: string; tool: string }
  | { type: 'connector.login'; connector: string; issuer: string }
  | { type: 'connector.logout'; connector: string }
  | { type: 'app.login'; app: string; issuer: string }
  | { type: 'app.logout'; app: string; issuer: string }
  | { type: 'account.linked'; api: string; endpointId: string; label: string }
  | { type: 'account.unlinked'; api: string };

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
  /** The facts an update added that the person has not accepted. */
  review?: string[];
  state: AppState;
  /** Whether this machine can run the app as its manifest needs. */
  available: boolean;
  reason?: string;
  /** The definition a session pins: the version for an installed app,
   *  `<version>+<n>` for a dev-link, where `n` counts its changes. */
  revision: string;
  /** Whether the folder is a developer's dev-link, and where it is. */
  dev: boolean;
  devPath?: string;
  /** For a headless app, the other enabled apps with an agent it is
   *  attached to, whose agents get its tools and skills. Empty for an app
   *  with a surface and for a connector. */
  attachedTo: string[];
}

/** An id the machine still holds state for with no folder to run. */
export interface AppLeftover {
  id: string;
  consent: boolean;
  appData: boolean;
  grants: number;
  level: boolean;
  /** The app's secrets and sign-ins the keychain still holds. */
  secrets: number;
}

/** A service an app is signed in to, `GET /apps/:id/logins`. */
export interface AppSignIn {
  issuer: string;
  scopes: string[];
  since: string;
}

// ---------- Connectors ----------

/** One connector as `<data>/connectors.json` records it: written from the
 *  one MCP server of a connector's `app.json`, or by the person. */
export interface ConnectorConfig {
  id: string;
  /** The name people see: the one its `app.json` declares, or the one the
   *  person gave it. */
  name: string;
  transport:
    /** A JavaScript entry inside `<data>/connectors/<id>/`, run by the
     *  platform's own Node inside its own environment. */
    | { kind: 'stdio'; entry: string }
    /** `headers` rides every request to the server. An `Authorization`
     *  key is refused when the connector is written, so OAuth stays the
     *  only credential path. */
    | { kind: 'http'; url: string; headers?: Record<string, string> };
  enabled: boolean;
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
   *  challenge names. */
  scope?: string;
}

export type ConnectorState =
  | 'disabled'
  | 'connecting'
  | 'connected'
  | 'needs_auth'
  | 'needs_client_registration'
  | 'failed'
  | 'unavailable';

/** One tool as the connector's page and the bulk card list it. `pinned`
 *  means the person accepted this name with this description; an
 *  unpinned tool is pending and reaches no agent. */
export interface ConnectorTool {
  name: string;
  description: string;
  pinned: boolean;
  /** Set while the person has switched this tool off: it is never pinned
   *  and never offered again as new. */
  off: boolean;
  /** Only the server's own read-only declaration lowers this. */
  mutating: boolean;
}

/** One connector attached to one app, the person's act. */
export interface ConnectorBinding {
  app: string;
  connector: string;
  /** Switched off for the app: it gets none of the connector's tools, and
   *  the attachment and its grant stay. */
  disabled?: true;
}

/** One connector as `GET /connectors` lists it. */
export interface ConnectorInfo {
  config: ConnectorConfig;
  state: ConnectorState;
  error?: string;
  tools: ConnectorTool[];
  /** The apps the connector is attached to. */
  bindings: ConnectorBinding[];
  /** Set while the catalogue lists another version of the package this
   *  connector was installed from; the page offers a re-install. */
  registryChanged?: boolean;
  /** The icon its `app.json` declares, as a data URL per scheme. */
  icon?: { light: string; dark: string };
}

/** What a started sign-in answers: an address the surface opens after the
 *  loopback grant's card, whose callback it posts back under `loginId`, or
 *  a code the person types after the device grant's card, which the daemon
 *  completes on its own. */
export type ConnectorLogin =
  | { kind: 'loopback'; loginId: string; authorizationUrl: string }
  | { kind: 'device'; userCode: string; verificationUri: string };

// ---------- The capability catalogue ----------

/** One entry of the catalogue, seen from the calling app: a tool
 *  another app offers, a connector's tool, a view or a skills folder,
 *  or a tool a Marketplace listing promises. */
export interface CapabilityEntry {
  /** `app:<id>/<name>`, also for a tool one of the app's MCP servers
   *  serves, or `connector:<id>/<tool>`. */
  id: string;
  /** The name the model uses: `<source>_<name>`, with an MCP tool name
   *  made one a model API takes. */
  name: string;
  kind: 'tool' | 'view' | 'skills';
  source: string;
  sourceName: string;
  title: string;
  /** The transcript mark an app's manifest names for the tool. */
  icon?: ChatIconRole;
  description: string;
  /** Absent for a listing and for an app whose enable card is unanswered. */
  parameters?: Record<string, unknown>;
  /** The object schema of the tool's structured result, when it declares one. */
  output?: Record<string, unknown>;
  pin?: string;
  mutating: boolean;
  outbound: boolean;
  state: 'available' | 'unavailable' | 'unenabled' | 'pending' | 'listed';
  reason?: string;
  /** Whether the calling app may call it: always for an app's tool, the
   *  person's attachment for a connector's. */
  attached: boolean;
  /** Who may call the tool, as its server's `_meta.ui.visibility` or its
   *  manifest's `visibility` names them: `model`, an agent; `app`, the
   *  source's own screens. Absent, both. The catalogue an agent reads
   *  holds only tools with `model`. */
  visibility?: ('model' | 'app')[];
}

// ---------- Projects, memory, skills, readers ----------

/** One project: a folder under its app's workspace that files sessions
 *  and carries instructions their prompts read. */
export interface ProjectRecord {
  id: string;
  app: string;
  name: string;
  instructions: string;
  rank: number;
  createdAt: string;
  folder: string;
}

/** One file of a memory store, as the Memory page lists it. */
export interface MemoryFile {
  /** The path inside the store. */
  name: string;
  bytes: number;
  updatedAt: string;
  /** Whether a previous version is kept, so the last change can be undone. */
  previous: boolean;
}

/** One memory store: an app's notes for one project, or its user-wide
 *  notes outside any project. */
export interface MemoryStore {
  app: string;
  /** `project-<id>` or `user`. */
  scope: string;
  project: string | null;
  path: string;
  files: MemoryFile[];
}

export interface MemoryState {
  /** The Memory switch: off, no agent gets a memory root. */
  enabled: boolean;
  /** The apps the person gave their user-wide store, read-only. */
  userWide: string[];
  stores: MemoryStore[];
}

/** One skill folder the index carries. */
export interface SkillRow {
  name: string;
  /** The name in words: "summarise-notes" is "Summarise notes". */
  title: string;
  description: string;
  /** The folder that holds SKILL.md. */
  path: string;
  source: 'user' | 'app';
  app?: string;
  /** False once the person switched the skill off: no agent carries it
   *  and no composer offers it. */
  enabled: boolean;
}

/** One skill with the whole text of its `SKILL.md`. */
export interface SkillDetail {
  skill: SkillRow;
  text: string;
}

/** One name declared twice: which owner's copy the index carries. An
 *  owner is an app id, or `user` for the person's own folder. */
export interface SkillCollision {
  name: string;
  kept: string;
  dropped: string[];
}

export interface SkillIndex {
  skills: SkillRow[];
  collisions: SkillCollision[];
}

/** One extension an installed app's reader claims. */
export interface ReaderClaim {
  app: string;
  format: string;
  extension: string;
  /** Whether the reader serves every app, through a `reader` grant. */
  promoted: boolean;
  /** Whether the app's host has registered the reader right now. */
  live: boolean;
}

// ---------- Models ----------

export type ProviderKind = 'hearthd' | 'ollama' | 'lmstudio' | 'openai-compatible';

/** One model card: `<provider>/<model>`, what it answers on and the
 *  window one request gets, as its provider publishes them. A card with
 *  no window is listed and cannot run. */
export interface ModelCard {
  id: string;
  kind: ModelKind;
  provider: string;
  label: string;
  contextTokens?: number;
  params?: number;
  vision?: boolean;
  tools?: boolean;
  location: 'local' | 'lan' | 'cloud';
  state: 'ready' | 'absent' | 'unavailable';
  /** The model's publisher as a Server resolves it; cards of other
   *  providers have none. */
  identity?: ModelIdentity;
}

/** The card each kind runs on, and the utility card the core's own work
 *  (folds, titles, reviews) runs on. */
export type Roles = Partial<Record<ModelKind | 'utility', string>>;

/** The card one app runs each kind on, where a person chose one for it. */
export type AppCards = Partial<Record<ModelKind, string>>;

/** Where a chosen card comes from: the session's own model, the card the
 *  person gave the app, the role of its kind, or the daemon's rule. */
export type ModelSource = 'session' | 'app' | 'role' | 'automatic';

/** The card a request runs on, or the reason in words that none can. */
export type EffectiveModel = { card: string; source: ModelSource } | { card: null; reason: string };

/** One app's choice of a kind: the card a request runs on or the reason,
 *  the card the rule picks while neither a session nor the app names one
 *  (null when none fits), and the ids of every card of the kind that meets
 *  the app's need, in any state, in catalogue order. */
export type AppEffectiveModel = EffectiveModel & { candidates: string[]; automatic: string | null };

/** One provider as `GET /providers` and `GET /models` list it: its
 *  status, and the fields a person may edit on it. A key is never among
 *  them; `hasKey` says whether the keychain holds one. */
export interface ProviderSummary {
  id: string;
  kind: ProviderKind;
  label: string;
  location: ModelCard['location'];
  /** `stopped`: a runtime installed on this computer whose server does
   *  not run, which serves no models until it does. */
  status: 'ready' | 'unreachable' | 'unauthenticated' | 'error' | 'stopped';
  /** The upstream's own words, rendered as quoted untrusted text. */
  message?: string;
  checkedAt: number;
  hasKey: boolean;
  baseUrl?: string;
  /** The window every card of this provider takes when the provider
   *  publishes none, as the person entered it. */
  contextTokens?: number;
  /** What an endpoint that only lists its models cannot say, so the
   *  person does: whether its models take tool definitions and images. */
  tools?: boolean;
  vision?: boolean;
  /** A paired Server: the endpoint id dialled over iroh, and the machine
   *  name the person was shown when they added it. */
  remote?: { endpointId: string; name: string };
  /** This machine's own Server reports its iroh endpoint id. */
  endpointId?: string;
}

/** The fields a person may write on a provider record. */
export interface ProviderPatch {
  label?: string;
  baseUrl?: string;
  contextTokens?: number;
  tools?: boolean;
  vision?: boolean;
  /** Written to the keychain; empty deletes the stored key. */
  key?: string;
}

/** The body of `POST /providers`: an OpenAI-compatible endpoint, or a
 *  paired Server named by its endpoint id from the account's directory. */
export interface NewProvider extends ProviderPatch {
  kind: 'openai-compatible' | 'hearthd';
  label: string;
  remote?: { endpointId: string; name: string };
}

/** `GET /models`. */
export interface ModelsAnswer {
  providers: ProviderSummary[];
  cards: ModelCard[];
  roles: Roles;
  /** The cards apps were given by hand, by app id. */
  apps: Record<string, AppCards>;
  /** The card each kind and the utility role run on outside any app. */
  effective: Record<ModelKind | 'utility', EffectiveModel>;
  /** The choice of each kind for each enabled app, by app id; the kind of
   *  an app's agent is chosen for the agent's need. */
  appEffective: Record<string, Record<ModelKind, AppEffectiveModel>>;
}

/** The kinds a job runs on: every kind but chat. */
export type JobKind = Exclude<ModelKind, 'chat'>;

/** What one job of each kind takes. Audio and images cross as assets. */
export interface JobInputs {
  image: { prompt: string; size?: string };
  music: { prompt: string; seconds: number; lyrics?: string };
  speech: { text: string; voice?: string };
  transcription: { audio: string; language?: string };
  embedding: { texts: string[] };
}

export type JobInput = JobInputs[JobKind];

/** One job as `POST /jobs` answers it and `job.progress` frames it. The
 *  result is one asset per output: a picture, a WAV, a text or a JSON
 *  document, owned by the session the job ran for or else by the app. */
export interface Job {
  id: string;
  kind: JobKind;
  app: string;
  session?: string;
  /** The tool call that submitted it, for a job a tool started. */
  callId?: string;
  card: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  /** Why the job has not started on the machine that runs it, such as
   *  busy models holding the memory it needs. */
  waiting?: string;
  progress?: { fraction?: number };
  result?: string[];
  error?: string;
  submittedAt: string;
  finishedAt?: string;
}

/** Why an image has no description in place of one. */
export type DescriptionFailure = 'over_budget' | 'vision_model_absent' | 'engine_failed';

// ---------- The account ----------

/** `GET /account`: local state only, answered offline. */
export interface AccountState {
  linked: boolean;
  /** The approval URL while a link is in flight, and null otherwise. */
  linking: string | null;
  /** The account service's origin. */
  origin: string;
}

/** One device on the account. `kind` is the identity the machine linked:
 *  its platform key or its inference key. The name comes from another
 *  machine, so a surface renders it as plain text. */
export interface AccountDevice {
  endpointId: string;
  kind: 'platform' | 'inference';
  name: string;
}

/** `GET /account/directory`. */
export interface AccountDirectory {
  account: { name: string };
  devices: AccountDevice[];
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
  /** JSON against this schema, sent to the runtime as its structured
   *  output request; a runtime without the feature refuses with its own
   *  reason. */
  format?: { name?: string; schema: Record<string, unknown> };
  sampling?: Sampling;
  reasoning?: AgentDefinition['model']['reasoning'];
}

/** Token counts as the runtime reported them, or as the shared estimator
 *  counted them with `estimated: true`. */
export interface Usage {
  input: number;
  output: number;
  estimated?: true;
}

export type CompletionStop = 'end_turn' | 'tool_calls' | 'length' | 'cancelled' | 'error';

/** One frame of a streamed completion. */
export type CompletionDelta =
  | { text: string; reasoning?: boolean }
  | { done: true; toolCalls?: ToolCall[]; usage?: Usage; stop: CompletionStop; error?: string };

// ---------- Files, repositories and terminals ----------

/** One folder as `GET /fs/list` answers it. */
export interface FsListing {
  path: string;
  /** The drive or volume the path sits on, where walking up ends. */
  root: string;
  dirs: string[];
  files: string[];
}

/** The head of one file as `GET /fs/read` answers it. */
export interface FsRead {
  path: string;
  size: number;
  binary: boolean;
  text?: string;
}

/** What one repository answers about itself. */
export interface VcsRepo {
  root: string;
  /** The checked-out branch, empty where HEAD is detached. */
  branch: string;
}

export interface VcsRefs {
  current: string;
  branches: string[];
}

export interface VcsDiffQuery {
  root: string;
  scope: 'working' | 'staged' | 'branch';
  /** The ref a `branch` scope compares the current branch against. */
  base?: string;
  /** Root-relative pathspecs the patch is narrowed to. */
  paths?: string[];
}

export interface VcsDiff {
  patch: string;
  /** The cap cut the patch; what came back is whole files up to the cut. */
  truncated: boolean;
  /** How many changed files the patch leaves out because they lie in the
   *  deny-read set: folders that hold credentials or another program's
   *  secrets. None at Bypass all permissions. */
  hidden: number;
}

/** `GET /vcs/file`: one file whole, as a scope's new side holds it, which
 *  the diff panel's unmodified runs are read from: the working tree's copy
 *  for `working`, the index's for `staged` and `HEAD`'s for `branch`. */
export interface VcsFileQuery {
  root: string;
  scope: VcsDiffQuery['scope'];
  /** Relative to the repository's top, as the patch names it. */
  path: string;
}

export interface VcsFile {
  text: string;
}

/** One terminal as `POST /terminals` answers it and as its stream's first
 *  frame carries it. The id is the client's own: a panel re-attaches by
 *  it and is given the scrollback. */
export interface TerminalSnapshot {
  id: string;
  /** The app whose window the terminal was opened in; the grant names it. */
  app: string;
  /** The folder the shell started in; `cd` leaves it. */
  cwd: string;
  /** The shell's own name: PowerShell, zsh, bash. */
  shell: string;
  status: 'running' | 'exited';
  /** The scrollback, capped at the core's line ring. */
  history: string;
  exitCode: number | null;
}

/** A frame on `GET /terminals/:id/stream`: the snapshot once, then the
 *  bytes as they come, then the exit. */
export type TerminalFrame =
  | { type: 'snapshot'; snapshot: TerminalSnapshot }
  | { type: 'output'; data: string }
  | { type: 'exited'; exitCode: number };

// ---------- Assets ----------

export interface AssetOwner {
  kind: 'app' | 'session';
  id: string;
}

/** One content-addressed file in `<data>/assets`, with the references
 *  that keep it. */
export interface Asset {
  id: string;
  bytes: number;
  mediaType: string;
  references: { owner: AssetOwner; name?: string }[];
}

// ---------- Sessions ----------

export type SessionStatus = 'idle' | 'running' | 'requires_action' | 'terminated';

/** One folder a session's tools reach, by the handle the model names. */
export type SessionRoot = Mount & {
  kind: 'home' | 'workspace' | 'project' | 'memory' | 'skill' | 'folder' | 'file';
};

export type StopReason =
  | 'end_turn'
  | 'length'
  | 'budget'
  | 'cancelled'
  | 'error'
  | 'refused'
  | 'app_disabled'
  | 'app_update'
  | 'interrupted'
  /** A session asked for a result ended its turn twice without one. */
  | 'no_result';

export type AgentStop =
  'end_turn' | 'tool_calls' | 'length' | 'cancelled' | 'error' | 'refused' | 'interrupted';

/** The limits of one turn and the work of its helpers, as the manifest
 *  declares them; a field that is absent is no cap. */
export type Budget = NonNullable<AgentDefinition['budget']>;

/** One session as `GET /sessions` lists it. */
export interface Session {
  id: string;
  app: string;
  appVersion: string;
  agent: string;
  /** The agent's display name: its own name, else the app's. */
  agentName: string;
  project?: string;
  startedBy?: PrincipalRef;
  title: string;
  preview: string;
  /** The card the next turn uses, when a person chose one. */
  model?: string;
  /** The card the next turn runs on, by the daemon's rule. */
  effective: EffectiveModel;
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
  /** On a helper: the parent's `spawn_agent` call that started it. */
  spawnedByCall?: string;
  authoritySession: string;
  /** What the conversation's requests have spent, by the log. */
  spent: { tokens: number; rounds: number };
  roots: SessionRoot[];
  lastTurn?: { id: string; stopReason: StopReason };
  /** The programs running now, each with the `exec` call that started
   *  it. */
  cells: SessionCell[];
  /** The commands running in the background now, each with the `bash`
   *  call that started it. */
  processes: SessionProcess[];
}

/** A command of a session that runs in the background now. */
export interface SessionProcess {
  process: number;
  callId: string;
}

/** How a background command ended: it exited, it was stopped, or it was
 *  lost with a daemon that did not stop cleanly. */
export type ProcessOutcome = 'exited' | 'stopped' | 'lost';

/** A program of a session that runs now. */
export interface SessionCell {
  cell: number;
  callId: string;
}

/** How a program ended: at its end, with an error or a limit, stopped, or
 *  lost with a daemon that did not stop cleanly. */
export type CellOutcome = 'finished' | 'failed' | 'stopped' | 'lost';

/** A part of a user message. */
export type UserPart =
  | MentionPart
  | { kind: 'text'; text: string }
  | { kind: 'asset'; asset: string; name: string; mediaType: string }
  /** A file or a folder the person named, by a root the session reaches and
   *  the path inside it; a one-file root names the file by its base name. */
  | { kind: 'file'; root: string; path: string }
  /** A skill the person named for the turn. */
  | { kind: 'skill'; name: string }
  | ContextPart;

/** A part a message carries for one context chip the person kept: one
 *  block a view of `app` pushed with `ui/update-model-context`, labelled
 *  by its `openai/title`. The model reads it fenced as text from that
 *  app, and a picture as a picture. The daemon adds these parts to the
 *  message a window sends, from the chips that window holds; a posted
 *  message never carries one. */
export interface ContextPart {
  kind: 'context';
  app: string;
  title?: string;
  content: Content;
}

/** A part a message carries for one item the person picked from the
 *  composer's `@` list. The model reads the app, the name and the address,
 *  and reaches the item through the app's tools. */
export interface MentionPart {
  kind: 'mention';
  app: string;
  item: MentionItem;
}

/** One item of the composer's `@` list, as an MCP resource link: the
 *  address the app resolves it by, its name, and the words the list shows
 *  in place of the name. */
export interface MentionItem {
  uri: string;
  name: string;
  title?: string;
  mimeType?: string;
}

/** The input of an app's mention tool: the words typed after `@`, empty
 *  for none. */
export interface MentionSearch {
  query: string;
}

/** The structured result of an app's mention tool. */
export interface MentionResult {
  items: MentionItem[];
}

/** `GET /mentions?q=` answers one group per enabled app that declares
 *  `mentions`, with the items its tool answered. */
export interface MentionGroup {
  app: string;
  items: MentionItem[];
}

/** The body of `PATCH /apps/:id/settings`: the settings to change, by
 *  name. It answers every setting's value, as `GET /apps/:id/settings`
 *  does. */
export interface SettingsPatch {
  set: SettingValues;
}

/** What a call the shell makes of an app's own tool answers a window: a
 *  quick action of its rail button, `POST /apps/:id/quick-actions/:index`,
 *  or a button of its settings, `POST /apps/:id/settings/tools/:tool`.
 *  `view` names the view that renders the result. A failed call is
 *  refused with its words. */
export interface AppCallResult {
  content: Content[];
  structured?: Structured;
  view?: { app: string; id: string };
}

/** The body of `POST /asks/:id/previews`: one resource a field of an open
 *  form offers, by the field's name and the resource's address. It
 *  answers, as `AppCallResult`, what the preview the form's server names
 *  for that resource shows: a call of one of the server's tools, with its
 *  result and the view that renders it, or the text of one of its
 *  resources. */
export interface AskPreviewRequest {
  field: string;
  uri: string;
}

/** The body of `POST /opens`: a file by its absolute path on the
 *  platform's machine, and the app to open it in when several enabled
 *  apps open its extension. */
export interface FileOpenRequest {
  path: string;
  app?: string;
}

/** What `POST /opens` answers: the view surface that opens the file, in a
 *  tab, and the file as that view receives it in `FileInput`; or no app,
 *  when no enabled app opens the file's extension, and the window opens
 *  the file in the system's own app. */
export type FileOpen = { app: string; surface: string; file: OpenedFile } | { app: null };

/** The body of `POST /opens/picked`: files the person picked in the
 *  system's dialog for an app, by their absolute paths on the platform's
 *  machine. It answers each as an `OpenedFile` of that app. */
export interface PickedFiles {
  app: string;
  paths: string[];
}

/** What `POST /opens/link` answers for a link
 *  `hearthscale://open?app=<id>&surface=<id>&path=<address>`: the surface
 *  the window opens in its focused tile, and the app-relative address it
 *  opens on, which the view reads as `openai/deepLink`. */
export interface LinkOpen {
  app: string;
  surface: string;
  path?: string;
}

/** Where the composer's menus look: a session, or before a conversation's
 *  first message, the app and the project it will be created in. */
export type ComposerTarget = { session: string } | { app: string; project?: string };

/** What `/fs/find` answers: paths inside one root of the target, by its
 *  handle, best match first. */
export interface FoundFiles {
  root: string;
  entries: { path: string; dir: boolean }[];
  truncated: boolean;
}

/** A part of an agent message. */
export type AgentPart = { kind: 'text'; text: string } | { kind: 'reasoning'; text: string };

/** What a tool result carries: a closed union, never a bare string. A
 *  result's one structured value travels beside its content. */
export type Content =
  | { kind: 'text'; text: string }
  | { kind: 'asset'; asset: string; mediaType: string; name?: string }
  | { kind: 'resource_link'; uri: string; name?: string };

/** A tool's structured value: the object its declared output schema
 *  describes. */
export type Structured = Record<string, unknown>;

export type ToolOutcome = 'completed' | 'failed' | 'cancelled' | 'skipped' | 'unknown';

/** Who or what let a call run, or refused it. */
export type DecisionBy =
  'level' | 'silent' | 'grant' | 'fence' | 'judge' | 'review' | 'person' | 'floor';

export interface ReviewRecord {
  risk: 'low' | 'high' | 'too_destructive';
  authorisation: 'explicitly_no' | 'neutral' | 'explicitly_yes';
  reason: string;
  model: string;
  /** The `user` and `steer` entries the reviewer read as authorisation. */
  authorisedBy: string[];
}

/** How the transcript shows a call of a tool an app or a connector
 *  declares, as the tool was when the call was prepared. */
export interface CallLabel {
  title: string;
  icon?: ChatIconRole;
  /** The app or the connector that declares the tool, and the name the
   *  person knows it by. */
  source: { kind: 'app' | 'connector'; id: string; name: string };
}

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
        spawnedBy?: { session: string; callId: string };
        startedBy?: PrincipalRef;
      }
    | { type: 'session.title'; title: string }
    /** The result an agent answered through `finish` in a turn; a later
     *  one replaces it. */
    | { type: 'session.result'; turn: string; result: Structured }
    /** A helper its parent closed: it takes no more messages from it. */
    | { type: 'session.closed' }
    | {
        type: 'session.filing';
        project: string | null;
        pinned: boolean;
        archived: boolean;
        rank: number;
      }
    | { type: 'session.settings'; model?: string | null }
    | { type: 'session.leaf'; to: string | null }
    | { type: 'session.roots'; attached: SessionRoot[] }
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
    | {
        type: 'call.prepared';
        callId: string;
        turn: string;
        /** The call this one runs under; absent for a call of the turn. */
        under?: string;
        name: string;
        /** JSON-encoded, as the model emitted them. */
        arguments: string;
        context: CallContext;
        pin?: string;
        /** Absent for a core tool, and for a name that named no tool. */
        label?: CallLabel;
      }
    | {
        type: 'call.dispatched';
        callId: string;
        turn: string;
        under?: string;
        executor: { principal: PrincipalRef; instance: string };
      }
    | {
        type: 'tool.result';
        /** The tree parent; a call under another call has none and stays
         *  out of the tree. */
        parent?: string | null;
        turn: string;
        callId: string;
        under?: string;
        content: Content[];
        structured?: Structured;
        /** Values for the view that renders the result; they never reach a
         *  model. */
        meta?: Record<string, unknown>;
        isError: boolean;
        outcome: ToolOutcome;
        /** The provider's view that renders the result, as its manifest
         *  declares it for the tool: the provider and the view's id. */
        view?: { app: string; id: string };
        /** The paths the call changed, and the ones it read. */
        wrote?: string[];
        read?: string[];
        /** The model tokens the body spent through `models.complete`. */
        usage?: Usage;
      }
    | {
        type: 'consent.decision';
        turn: string;
        callId: string;
        decision: 'run' | 'refused';
        decidedBy: DecisionBy;
        review?: ReviewRecord;
        ask?: string;
        grant?: Grant;
        reason?: string;
      }
    | {
        /** A program ran past its `exec` call's answer and keeps running. */
        type: 'cell.started';
        cell: number;
        callId: string;
        turn: string;
      }
    | {
        type: 'cell.ended';
        cell: number;
        callId: string;
        outcome: CellOutcome;
        /** Why a program failed, in words. */
        error?: string;
        /** The tail of the program's output. */
        output: string;
      }
    | {
        /** A command ran past its `bash` call's answer and runs on in the
         *  background; `pid` and `startedAt` name its operating-system
         *  process, so a later boot can end it. */
        type: 'process.started';
        process: number;
        callId: string;
        turn: string;
        command: string;
        pid: number;
        startedAt: string;
      }
    | {
        type: 'process.ended';
        process: number;
        callId: string;
        outcome: ProcessOutcome;
        /** The exit code of a command that exited. */
        code?: number;
        /** Why a command was stopped, in words. */
        reason?: string;
        /** The tail of the command's output. */
        output: string;
      }
    | { type: 'ask.opened'; ask: Ask }
    | {
        type: 'ask.closed';
        ask: string;
        outcome: 'answered' | 'expired' | 'closed' | 'covered';
        answeredBy?: PrincipalRef;
        option?: string;
        allow?: boolean;
        grant?: Grant;
        /** The person's own words, answering a question. */
        text?: string;
      }
    | {
        type: 'app.entry';
        parent: string | null;
        app: string;
        kind: string;
        data: unknown;
        /** Text the model sees for the entry; absent, it is display only. */
        context?: string;
      }
    | {
        /** What a chat model read in place of a picture: the vision
         *  model's words, or the reason there are none. The newest entry
         *  for an asset is the one the next turn carries. */
        type: 'asset.described';
        asset: string;
        model: string | null;
        /** The name the model that read the picture shows under. */
        label?: string;
        text?: string;
        reason?: DescriptionFailure;
        usage?: Usage;
      }
    | {
        /** Tier 1 of compaction: from this entry on, tool results outside
         *  the newest `rounds` rounds and longer than the clearing floor
         *  are shown to the model as a one-line placeholder. */
        type: 'compaction.cleared';
        watermark: string;
        rounds: number;
      }
    | {
        /** Tier 2: the entries before `tailStart` that are not `kept`
         *  verbatim are replaced by the summary in the model's view. */
        type: 'compaction.folded';
        tailStart: string;
        summary: string;
        sections: Record<string, string>;
        kept: string[];
        tokensBefore: number;
        tokensAfter: number;
        model: string;
        provider: string;
        location: ModelCard['location'];
        usage?: Usage;
      }
    | { type: 'compaction.failed'; reason: string; model: string }
    | { type: 'budget.reached'; parent: string | null; turn: string; what: 'tokens' | 'rounds' }
    | { type: 'repair.interrupted'; parent: string | null; turn: string; calls: string[] }
  );

/** What a fold did: it folded, or why not: `nothing-to-fold` while the
 *  newest round holds the whole history, else the failure in words. */
export type CompactResult = { folded: true } | { folded: false; reason: string };

/** The prompt as the next turn will send it, for the harness view. */
export interface HarnessView {
  model: string;
  contextTokens: number;
  layers: { name: string; text: string; tokens: number; cut: boolean }[];
  tools: { name: string; tokens: number }[];
  /** The block the next turn will fence on its newest message. */
  turnBlock: string;
  prefixHash: string;
  /** The estimator's count of what the next request sends, the reply it
   *  reserves, and where the fold starts. */
  estimate: { prompt: number; history: number; reserve: number; fold: number };
  /** What the conversation's requests have spent, by the log. */
  spent: { tokens: number; rounds: number };
  roots: SessionRoot[];
  /** The deferred tools the session's searches found. */
  deferred: { found: string[] };
}

/** Whether an entry is a node of the branch tree. */
export function isTreeEntry(entry: Entry): entry is Entry & { parent: string | null } {
  return 'parent' in entry;
}

/** The body of a `user.message` posted to `/sessions/:id/events`. */
export interface UserMessageEvent {
  type: 'user.message';
  parts: UserPart[];
  /** The leaf the client believes is current; a mismatch answers
   *  `stale-leaf` with the real one. */
  expectedLeaf?: string | null;
}

/** Stops the running turn and every program of the session. */
export interface UserInterruptEvent {
  type: 'user.interrupt';
}

export type SessionEvent = UserMessageEvent | UserInterruptEvent;
