/**
 * The app contract's shared shapes. An app is a
 * folder under `<data>/apps/<id>/` with fixed file names — `app.json`
 * (this schema), an optional CommonJS `backend.js`, an optional ES-module
 * `ui.js` with `ui.css`, `skills/`, `prompt/`, `assets/`, and the
 * `icon.svg`, `icon.png` or `assets/` pictures the manifest's `icon` names.
 * The presence of a file declares the half; there are no configurable
 * entry points.
 *
 * The manifest declares every id a client must draw; code only binds an
 * implementation to a declared id. `mutating` and `outbound` on a tool are
 * consented facts: the user saw them on the enable card, they are believed,
 * and registration cannot lower them.
 */

import type { ModelCard, ModelKind, PlanState } from './control.ts';
import { checkListingFields, type Category, type PaymentKind } from './market.ts';
import type { PermissionLevel } from './platform.ts';

/** Core tool names an app tool may never take. */
export const CORE_TOOL_NAMES = new Set(['read', 'write', 'edit', 'find', 'bash', 'create_image']);

export const APP_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
export const APP_TOOL_NAME_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

/** The transcript's mark roles, the closed list a tool declaration names
 *  one of: the names `packages/app-sdk/app.schema.json` publishes as
 *  `chatIcon` and `packages/ui/src/chat-icons.tsx` draws. */
export const CHAT_ICON_NAMES = [
  'back',
  'brain',
  'camera',
  'check',
  'chevron-down',
  'alert',
  'clock',
  'code',
  'eye',
  'globe',
  'hammer',
  'image',
  'keyboard',
  'click',
  'scroll',
  'search',
  'pen',
  'terminal',
  'wrench',
  'x',
] as const;

export type ChatIconRole = (typeof CHAT_ICON_NAMES)[number];

/** What the enable-time card shows, machine-checked afterwards: `network`
 *  becomes the app realm's `connect-src` and the sandbox network policy; a
 *  root request outside `pathsOutsideDataRoot` is refused before a card is
 *  drawn. */
export interface AppDisclosures {
  network: string[];
  pathsOutsideDataRoot: string[];
}

export interface AppToolDecl {
  name: string;
  title: string;
  description: string;
  mutating: boolean;
  outbound: boolean;
  timeoutMs?: number;
  /** The smallest model the tool is offered on, as the raw parameter
   *  count a catalogue row states. The harness withholds the tool from a
   *  card below it. */
  minParams?: number;
  /** The transcript's mark for this tool, by role name. */
  icon?: ChatIconRole;
  /** Names the argument the core compares against an existing grant. */
  grantable?: { capability: string; subjectFrom: string };
}

export interface AppContributes {
  /** The inner-window view. `core-session` means the client draws the
   *  transcript, composer, tool chips and consent cards from the design
   *  system; `markdown` draws text the backend returns; `immersive`
   *  suppresses the rail and panel chrome (never the caption bar or core
   *  consent cards). */
  main?: {
    title: string;
    kind: 'own' | 'core-session' | 'markdown';
    immersive?: boolean;
  };
  /** Right-panel tab kinds the app owns; `offersTo` names the apps a user
   *  may place this panel into. A `many`-instance panel opens once per
   *  key the app's page names, each instance its own tab. */
  panels?: {
    id: string;
    title: string;
    icon?: string;
    kind?: 'own' | 'markdown';
    instances?: 'one' | 'many';
    offersTo?: '*' | string[];
  }[];
  /** Core panels the app places; host-drawn. */
  corePanels?: ('browser' | 'files' | 'diff' | 'terminal')[];
  statusItems?: { id: string; title: string }[];
  /** Transcript part kinds the app writes and renders. */
  partKinds?: string[];
  /** App-defined asks, declared as data and drawn by the client. */
  askKinds?: { kind: string; title: string; fields?: unknown[]; choices?: unknown[] }[];
  /** Standing rhythms disclosed at enable; the core owns the timer. */
  schedules?: {
    id: string;
    title?: string;
    spec: string;
    timezone?: string;
    prompt: string;
    session?: 'new' | 'named';
    catchUp?: 'skip' | 'once';
  }[];
  /** One recurring prompt per session of this app, idle-only, missed
   *  ticks coalesced. */
  heartbeat?: { every: string; prompt: string };
}

/** The capabilities `uses` may name. `scheduler.all` sees and changes
 *  every app's schedules: the surface that lists and authors them holds
 *  it, and the timers run only while an enabled app holds it. */
export const APP_CAPABILITIES = [
  'sessions',
  'sessions.spawn',
  'memory.session',
  'secrets',
  'scheduler',
  'scheduler.all',
  'heartbeat',
  'notifications',
  'readers',
  'roots',
  'exec',
  'addons',
  'worker',
  'tools.file',
  'tools.image',
] as const;

export type AppCapability = (typeof APP_CAPABILITIES)[number];

/** What an agent needs of a model, stated as capability. An app never
 *  names a model the user must have: the platform picks the best card on
 *  the machine that meets this, and the user may override the pick. */
export interface AgentModelRequirement {
  kind: ModelKind;
  /** Whether the agent needs request-side tool definitions. */
  tools: boolean;
  /** Whether the agent sends images to the model. It admits image parts
   *  into the app's turns and narrows nothing: a card that reads no image
   *  serves the app through the core's description. */
  vision: boolean;
  /** Models the author knows the app runs well on, as the catalogue
   *  spells them, without a provider prefix. A preference in the pick,
   *  never a requirement: a name that matches no card costs nothing. */
  models?: string[];
}

/** The model operations an app may run outside a conversation, each the
 *  Server's own route. */
export const INFERENCE_TASKS = [
  'chat',
  'image',
  'music',
  'speech',
  'transcription',
  'embedding',
  'rerank',
] as const;

export type InferenceTask = (typeof INFERENCE_TASKS)[number];

const INFERENCE_SLOT_PATTERN = /^[a-z][a-z0-9-]*$/;

/** One companion file a slot's repository does not supply itself. */
export interface InferenceCompanion {
  role: string;
  repo: string;
  file: string;
}

/** One exact model an app can run a task on: a Hugging Face repository,
 *  one weights file in it, the companions that file loads beside, and the
 *  build of the file's runtime family it needs. The Server pins the
 *  repository's commit and every file's checksum when it prepares it. */
export interface AppInferenceModel {
  repo: string;
  file: string;
  projector?: string;
  companions?: InferenceCompanion[];
  /** The build the file needs, by the GitHub repository whose release
   *  carries it and its tag: a fork, or an upstream release newer than
   *  the machine's. The plan installs that build with the model and
   *  makes it the family's active build. Absent, the family's active
   *  build runs the file. */
  runtime?: { repo: string; build: string };
}

/** A task an app runs on a model of its own, with the models that can
 *  serve it in the app's order of preference: the first one the app's
 *  Server can install on its host is the one the slot holds. */
export interface AppInferenceSlot {
  task: InferenceTask;
  /** A required slot needs a model the Server can install, or enabling
   *  the app fails; an optional slot the Server cannot serve stays
   *  unplanned. */
  required: boolean;
  models: AppInferenceModel[];
}

/** An app's inference slots as `GET /app/:id/inference` answers them:
 *  the provider record of the Server that holds their plans — this
 *  computer's engine, or a paired machine — and where each slot stands. */
export interface AppInference {
  target: string;
  /** Whether the target is this computer's own engine, whose installs the
   *  local administrator commits, rather than a paired machine, whose own
   *  window decides. */
  local: boolean;
  slots: Record<string, AppInferenceState>;
}

/** Where one slot of an installed app stands: the plan the Server holds
 *  for it, or none, with the reason where the Server refused every model
 *  the slot lists. */
export interface AppInferenceState {
  task: InferenceTask;
  required: boolean;
  state: 'unplanned' | PlanState;
  reason?: string;
  model?: { id: string; name: string; quantization: string };
  runtime?: {
    name: string;
    build: string;
    engine: string;
    repo: string;
    install: boolean;
    select: boolean;
  };
  cost?: { fetchBytes: number; storeBytes: number; reusedBytes: number; freeBytes: number };
  /** The plan an update is installing for the slot while the plan above
   *  keeps serving it; the slot moves to it once it is ready. */
  next?: Omit<AppInferenceState, 'next' | 'task' | 'required'>;
}

/** One app, one agent. The `model` block is required: an invented default
 *  would silently offer a music app a chat model. */
export interface AppAgent {
  name: string;
  description?: string;
  model: AgentModelRequirement;
}

/** Whether one card can serve one agent: the kind it answers, the tool
 *  definitions it takes when the agent needs them, and a window, since a
 *  card that states none is never offered. `vision` is not a term: the
 *  core describes an image for a card that cannot read one, so the flag
 *  never costs the app a model. */
export function meetsModelRequirement(card: ModelCard, block: AgentModelRequirement): boolean {
  return (
    card.kind === block.kind && (!block.tools || card.tools) && card.contextTokens !== undefined
  );
}

/** What the agent needs of a model, in the words a refusal and an enable
 *  card use. */
export function modelRequirementWords(block: AgentModelRequirement): string {
  const noun = `${block.kind === 'chat' ? 'a' : 'an'} ${block.kind} model`;
  return block.tools ? `${noun} that takes tool definitions` : noun;
}

/** One card of an app's introduction. */
export interface AppOnboardingCard {
  title: string;
  /** The line under the title. */
  text?: string;
  /** A picture inside the app's own folder, served the way `icon` is:
   *  `icon.svg`, `icon.png`, or a path under `assets/`. */
  image?: string;
  /** A list under the title, one mark and two lines each. */
  rows?: { icon: ChatIconRole; title: string; text: string }[];
  /** A model this computer's engine can pull, by the id
   *  `GET /inference/device` gives its row. The card draws the download
   *  row and the progress a settings offer draws. */
  download?: string;
}

/** The cards an app shows once after it is first enabled, and again
 *  whenever `version` rises. Re-openable from the app's settings page. */
export interface AppOnboarding {
  version: number;
  cards: AppOnboardingCard[];
}

/** One picture for both colour schemes, or one per scheme. */
export type Schemed = string | { light: string; dark: string };

/** The picture each scheme wears. */
export function perScheme(icon: Schemed): { light: string; dark: string } {
  return typeof icon === 'string' ? { light: icon, dark: icon } : icon;
}

export interface AppManifest {
  /** Immutable; equals the folder name; namespaces every contributed id. */
  id: string;
  name: string;
  /** Semver, shown and never interpreted. */
  version: string;
  /** The one session-API major the app was built against. */
  api: number;
  description?: string;
  author?: string;
  homepage?: string;
  /** The app's mark, a picture inside its own folder: `icon.svg`,
   *  `icon.png`, or a path under `assets/`. A pair names the picture each
   *  colour scheme wears. */
  icon?: Schemed;
  license?: string;
  /** What the app is for, one to three names from `CATEGORIES`; a listing
   *  requires it. */
  categories?: Category[];
  /** What the listing discloses about money; a listing requires it. */
  payment?: PaymentKind;
  disclosures: AppDisclosures;
  /** One app, one agent; present when the app runs sessions. */
  agent?: AppAgent;
  /** The exact models the app's own operations need, by slot name. The
   *  agent's `model` block is a preference the platform matches; a slot
   *  is a dependency the Server installs. */
  inference?: Record<string, AppInferenceSlot>;
  /** A session list, or exactly one session; absent means the app has no
   *  sessions. */
  sessions?: 'many' | 'one';
  /** Projects — folders under the app's workspace that hold sessions;
   *  allowed only with `sessions: 'many'`. */
  projects?: boolean;
  tools?: AppToolDecl[];
  contributes?: AppContributes;
  uses?: AppCapability[];
  /** Connectors this app works with. Enabling it attaches each one that is
   *  installed and switched on; its settings page names the rest. */
  recommends?: string[];
  /** File-format readers the app contributes behind the core `read`. */
  formats?: { id: string; title: string; extensions?: string[]; magic?: string }[];
  /** An app-backed connector this app publishes: its declared
   *  `tools` become the connector's tool list, other apps attach it like any
   *  connector, and its lifecycle is the app's enablement. */
  publishes?: { connector: string };
  /** The app's own introduction, shown once after it is enabled. */
  onboarding?: AppOnboarding;
  /** `'own'` implies `uses: 'exec'` and makes every tool that runs in it
   *  ask. */
  sandbox?: 'core' | 'own';
  /** Data offered to other apps, keyed by the id of the app extended. The
   *  platform stores a block as given and interprets nothing in it; the
   *  extended app defines its shape and reads every block addressed to
   *  it. */
  extends?: Record<string, unknown>;
  /** Read only when dev-linked. */
  dev?: { watch?: string[] };
}

/** State an app left behind after its folder went: the machine still holds
 *  its consent record, its grants and its conversations, and no UI reaches
 *  them until it is removed. */
export interface AppLeftover {
  id: string;
  /** Whether `<data>/apps.json` still holds a consent record. */
  consented: boolean;
  grants: number;
  connectors: number;
  /** Every session of the app, archived ones included. */
  sessions: number;
  bytes: number;
  /** Whether `<data>/app-data/<id>` still exists. */
  data: boolean;
  /** The app's own permission level; `null` when it follows the global
   *  one. */
  level: PermissionLevel | null;
}

/** One app as `GET /app` lists it. */
export interface AppCatalogEntry {
  manifest: AppManifest;
  /** `found` needs an enable card; `needs-review` names manifest additions
   *  awaiting acceptance; `quarantined` follows three crashes in five
   *  minutes and waits for a click. */
  state: 'found' | 'enabled' | 'needs-review' | 'quarantined';
  /** The consented-facts lines a review card shows, one per addition. */
  review?: string[];
  /** The client half, when the folder ships one. */
  ui: { entry: string; styles: boolean; hash: string } | null;
  /** The last failure, verbatim in the settings row and the log. */
  error?: string;
  /** False for a folder Hearthscale itself holds: a bundled app, which
   *  every boot rewrites, and a `hearthscale dev` link, whose folder is
   *  the developer's own. Neither offers a Remove control. */
  removable: boolean;
}

/** Whether a manifest is a plugin rather than an app: it publishes a
 *  connector for other apps to use, but has no agent and no main view, so
 *  the user never opens it directly. A plugin is absent from the sidebar
 *  and lives in its own settings section. An app that publishes a
 *  connector but is also interactive (an agent or a main view) stays an
 *  app. */
export function isPlugin(manifest: AppManifest): boolean {
  return Boolean(manifest.publishes) && !manifest.agent && !manifest.contributes?.main;
}

/** Whether a name is one the platform lets out of the app's folder beside
 *  its page: `icon.svg`, `icon.png` or a path under `assets/`. */
function served(name: unknown): name is string {
  return (
    typeof name === 'string' &&
    (name === 'icon.svg' || name === 'icon.png' || name.startsWith('assets/')) &&
    !name.includes('..')
  );
}

/** Parses and validates a manifest object; throws with a human-readable
 *  reason on the first violation. */
export function parseAppManifest(value: unknown): AppManifest {
  const m = value as Record<string, unknown>;
  if (typeof m !== 'object' || m === null) throw new Error('app.json is not an object');
  for (const field of ['id', 'name', 'version'] as const) {
    if (typeof m[field] !== 'string' || !m[field]) throw new Error(`"${field}" must be a string`);
  }
  if (!APP_ID_PATTERN.test(m.id as string)) {
    throw new Error('"id" must be lowercase kebab-case');
  }
  if (typeof m.api !== 'number' || !Number.isInteger(m.api)) {
    throw new Error('"api" must be an integer');
  }
  checkListingFields(m);
  if (m.icon !== undefined) {
    const icon = m.icon as string | { light?: unknown; dark?: unknown };
    const names = typeof icon === 'string' ? [icon] : [icon?.light, icon?.dark];
    if (!names.every(served)) {
      throw new Error(
        '"icon" names a picture outside the app\'s served files: an icon is "icon.svg", "icon.png" or a path under "assets/", one for both colour schemes or {"light", "dark"} for one each',
      );
    }
  }
  for (const brought of ['models', 'providers'] as const) {
    if (m[brought] !== undefined) {
      throw new Error(
        `"${brought}" is not a manifest field: an app states what it needs of a model in "agent.model" — a kind, "tools", "vision" and an optional list of models it runs well on — and never brings a model of its own`,
      );
    }
  }
  const disclosures = m.disclosures as AppDisclosures | undefined;
  if (
    !disclosures ||
    !Array.isArray(disclosures.network) ||
    !Array.isArray(disclosures.pathsOutsideDataRoot)
  ) {
    throw new Error('"disclosures" must carry "network" and "pathsOutsideDataRoot" arrays');
  }
  if (m.tools !== undefined) {
    if (!Array.isArray(m.tools)) throw new Error('"tools" must be an array');
    const seen = new Set<string>();
    // The core-name guard protects the app's own agent, where registered
    // tools share a namespace with the core kit. A publishing app with no
    // agent has no such namespace, and its consumers always see the
    // slot-prefixed name.
    const guardsCoreNames = m.agent !== undefined || m.publishes === undefined;
    for (const tool of m.tools as AppToolDecl[]) {
      if (typeof tool.name !== 'string' || !APP_TOOL_NAME_PATTERN.test(tool.name)) {
        throw new Error(`tool name "${String(tool.name)}" is invalid`);
      }
      if (guardsCoreNames && CORE_TOOL_NAMES.has(tool.name)) {
        throw new Error(`tool name "${tool.name}" is a core tool name`);
      }
      if (seen.has(tool.name)) throw new Error(`tool name "${tool.name}" is declared twice`);
      seen.add(tool.name);
      if (typeof tool.mutating !== 'boolean' || typeof tool.outbound !== 'boolean') {
        throw new Error(`tool "${tool.name}" must declare "mutating" and "outbound"`);
      }
      if (
        tool.minParams !== undefined &&
        (typeof tool.minParams !== 'number' || tool.minParams <= 0)
      ) {
        throw new Error(`tool "${tool.name}" has a "minParams" that is not a parameter count`);
      }
      // The mark is a name from a closed list, resolved against the table
      // the client ships, so an unknown one is refused here rather than
      // missing at draw time.
      if (tool.icon !== undefined && !CHAT_ICON_NAMES.includes(tool.icon)) {
        throw new Error(`tool "${tool.name}" names an unknown mark "${String(tool.icon)}"`);
      }
    }
  }
  // `here` binds the session the creating call ran in, and a manifest is
  // read at boot with no call and no session to bind.
  const contributes = m.contributes as AppContributes | undefined;
  for (const s of contributes?.schedules ?? []) {
    if (s.session !== undefined && s.session !== 'new' && s.session !== 'named') {
      throw new Error(
        `schedule "${s.id}" declares "session": "${String(s.session)}" — a declared schedule runs in a new or a named session`,
      );
    }
  }
  for (const id of (m.recommends as unknown[] | undefined) ?? []) {
    if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id)) {
      throw new Error(`"recommends" holds an invalid connector id: ${String(id)}`);
    }
  }
  if (m.onboarding !== undefined) {
    const intro = m.onboarding as AppOnboarding;
    if (typeof intro.version !== 'number' || !Number.isInteger(intro.version)) {
      throw new Error('"onboarding.version" must be an integer');
    }
    if (!Array.isArray(intro.cards) || intro.cards.length === 0) {
      throw new Error('"onboarding.cards" must hold at least one card');
    }
    for (const card of intro.cards) {
      if (typeof card.title !== 'string' || !card.title) {
        throw new Error('every "onboarding" card must carry a "title"');
      }
      if (card.image !== undefined && !served(card.image)) {
        throw new Error(
          `onboarding card "${card.title}" names an image outside the app's served files: an image is "icon.svg", "icon.png" or a path under "assets/"`,
        );
      }
      for (const row of card.rows ?? []) {
        if (!CHAT_ICON_NAMES.includes(row.icon)) {
          throw new Error(
            `onboarding card "${card.title}" names an unknown mark "${String(row.icon)}"`,
          );
        }
      }
    }
  }
  if (m.uses !== undefined) {
    if (!Array.isArray(m.uses)) throw new Error('"uses" must be a list');
    const unknown = m.uses.find((u) => !(APP_CAPABILITIES as readonly unknown[]).includes(u));
    if (unknown !== undefined) {
      throw new Error(`"uses" names "${String(unknown)}", which is not a capability`);
    }
  }
  if (m.sandbox !== undefined && m.sandbox !== 'core' && m.sandbox !== 'own') {
    throw new Error(`"sandbox" must be "core" or "own"`);
  }
  if (m.sandbox === 'own' && !(m.uses as string[] | undefined)?.includes('exec')) {
    throw new Error(`"sandbox": "own" requires "uses" to include "exec"`);
  }
  for (const target of Object.keys((m.extends as Record<string, unknown> | undefined) ?? {})) {
    if (!APP_ID_PATTERN.test(target)) {
      throw new Error(`"extends" names "${target}", which is not an app id`);
    }
  }
  if (m.sessions !== undefined && m.sessions !== 'many' && m.sessions !== 'one') {
    throw new Error('"sessions" must be "many" or "one"');
  }
  if (m.projects !== undefined && typeof m.projects !== 'boolean') {
    throw new Error('"projects" must be a boolean');
  }
  if (m.projects === true && m.sessions !== 'many') {
    throw new Error('"projects" requires "sessions": "many"');
  }
  if (m.agent !== undefined) {
    if (m.sessions === undefined) throw new Error('an "agent" requires "sessions"');
    const model = (m.agent as { model?: Record<string, unknown> }).model;
    if (typeof model !== 'object' || model === null) {
      throw new Error('an "agent" must declare "model": what it needs of a model');
    }
    if (model.kind !== 'chat' && model.kind !== 'embedding' && model.kind !== 'image') {
      throw new Error('"agent.model.kind" must be "chat", "embedding" or "image"');
    }
    if (typeof model.tools !== 'boolean' || typeof model.vision !== 'boolean') {
      throw new Error('"agent.model" must declare "tools" and "vision"');
    }
    if (model.models !== undefined) {
      if (!Array.isArray(model.models) || model.models.some((id) => typeof id !== 'string')) {
        throw new Error('"agent.model.models" must be an array of model ids');
      }
    }
    // An agent that carries tools needs a model that takes tool
    // definitions: the requirement is what the resolver matches a card
    // against, so a tool-carrying agent that asks for none would run on a
    // model that can never call one.
    const carries = Array.isArray(m.tools) && m.tools.length > 0 ? 'its own "tools"' : null;
    const uses = (m.uses as string[] | undefined)?.find((u) => u.startsWith('tools.'));
    const carrying = carries ?? (uses ? `"uses": "${uses}"` : null);
    if (carrying && model.tools !== true) {
      throw new Error(`an "agent" that carries ${carrying} requires "agent.model.tools": true`);
    }
  }
  if (m.inference !== undefined) {
    const slots = m.inference as Record<string, Partial<AppInferenceSlot>>;
    if (typeof slots !== 'object' || slots === null || Array.isArray(slots)) {
      throw new Error('"inference" must be an object of slots by name');
    }
    for (const [slot, decl] of Object.entries(slots)) {
      if (!INFERENCE_SLOT_PATTERN.test(slot)) {
        throw new Error(`inference slot "${slot}" must be a lowercase kebab-case name`);
      }
      if (!INFERENCE_TASKS.includes(decl.task as InferenceTask)) {
        throw new Error(`inference slot "${slot}" must name a task: ${INFERENCE_TASKS.join(', ')}`);
      }
      if (typeof decl.required !== 'boolean') {
        throw new Error(`inference slot "${slot}" must declare "required"`);
      }
      if (!Array.isArray(decl.models) || decl.models.length === 0) {
        throw new Error(`inference slot "${slot}" must list at least one model in "models"`);
      }
      for (const model of decl.models as Partial<AppInferenceModel>[]) {
        if (
          typeof model !== 'object' ||
          model === null ||
          typeof model.repo !== 'string' ||
          !/^[\w.-]+\/[\w.-]+$/.test(model.repo) ||
          typeof model.file !== 'string' ||
          !model.file
        ) {
          throw new Error(
            `inference slot "${slot}" must name each model by a Hugging Face "repo" as owner/name and a "file" in it`,
          );
        }
        if (model.projector !== undefined && typeof model.projector !== 'string') {
          throw new Error(`inference slot "${slot}" has a "projector" that is not a file name`);
        }
        const runtime = model.runtime;
        if (
          runtime !== undefined &&
          (typeof runtime !== 'object' ||
            runtime === null ||
            typeof runtime.repo !== 'string' ||
            !/^[\w.-]+\/[\w.-]+$/.test(runtime.repo) ||
            typeof runtime.build !== 'string' ||
            !/^[\w.-]+$/.test(runtime.build))
        ) {
          throw new Error(
            `inference slot "${slot}" has a "runtime" that is not a GitHub "repo" as owner/name with a release "build" tag`,
          );
        }
        if (model.companions !== undefined && !Array.isArray(model.companions)) {
          throw new Error(`inference slot "${slot}" has "companions" that is not a list`);
        }
        for (const companion of model.companions ?? []) {
          if (
            typeof companion.role !== 'string' ||
            typeof companion.repo !== 'string' ||
            typeof companion.file !== 'string'
          ) {
            throw new Error(
              `inference slot "${slot}" has a companion without "role", "repo" and "file"`,
            );
          }
        }
      }
    }
  }
  if (m.publishes !== undefined) {
    const p = m.publishes as { connector?: unknown };
    if (typeof p.connector !== 'string' || !APP_ID_PATTERN.test(p.connector)) {
      throw new Error('"publishes.connector" must be a lowercase kebab-case id');
    }
    if (!Array.isArray(m.tools) || m.tools.length === 0) {
      throw new Error(
        '"publishes" requires declared "tools" — they are the connector\'s tool list',
      );
    }
  }
  return m as unknown as AppManifest;
}

/**
 * The consented facts a changed manifest re-asks about: `uses`,
 * `recommends`, `disclosures`, `formats`, `sandbox`, `publishes`,
 * schedules, the heartbeat, what the agent asks of a model, and each
 * tool's `mutating`, `outbound` and `grantable`. A strict subset applies
 * at once; any addition puts the app in `needs-review`.
 */
export function consentedFacts(manifest: AppManifest): string[] {
  const facts: string[] = [];
  for (const u of manifest.uses ?? []) facts.push(`uses:${u}`);
  // An image goes wherever the turn goes, including a provider that is
  // not this computer, so what the agent asks of a model is consented.
  const model = manifest.agent?.model;
  if (model) {
    facts.push(`model:${model.kind}:${model.tools ? 'tools' : ''}:${model.vision ? 'images' : ''}`);
  }
  for (const id of manifest.recommends ?? []) facts.push(`recommends:${id}`);
  for (const n of manifest.disclosures.network) facts.push(`network:${n}`);
  for (const p of manifest.disclosures.pathsOutsideDataRoot) facts.push(`path:${p}`);
  for (const f of manifest.formats ?? []) {
    facts.push(`format:${f.id}:${(f.extensions ?? []).join(',')}`);
  }
  if (manifest.sandbox === 'own') facts.push('sandbox:own');
  if (manifest.publishes) facts.push(`publishes:${manifest.publishes.connector}`);
  for (const s of manifest.contributes?.schedules ?? []) {
    facts.push(`schedule:${s.id}:${s.spec}`);
  }
  if (manifest.contributes?.heartbeat) {
    facts.push(`heartbeat:${manifest.contributes.heartbeat.every}`);
  }
  for (const target of Object.keys(manifest.extends ?? {})) facts.push(`extends:${target}`);
  // A slot installs runtime code and weights on the inference host, so
  // every file it may choose is consented, and the runtime build with it.
  for (const [slot, decl] of Object.entries(manifest.inference ?? {})) {
    for (const model of decl.models) {
      facts.push(
        `inference:${slot}:${decl.task}:${decl.required ? 'required' : 'optional'}:${model.repo}/${model.file}${
          model.runtime ? `:${model.runtime.repo}@${model.runtime.build}` : ''
        }`,
      );
    }
  }
  for (const t of manifest.tools ?? []) {
    facts.push(
      `tool:${t.name}:${t.mutating ? 'mutating' : ''}:${t.outbound ? 'outbound' : ''}:${
        t.grantable ? `grantable=${t.grantable.capability}` : ''
      }`,
    );
  }
  return facts.sort();
}
