/**
 * The app contract's shared shapes (`docs/PLATFORM.md` §7). An app is a
 * folder under `<data>/apps/<id>/` with fixed file names — `app.json`
 * (this schema), an optional CommonJS `backend.js`, an optional ES-module
 * `ui.js` with `ui.css`, `skills/`, `prompt/`, `assets/`, `icon.svg`.
 * The presence of a file declares the half; there are no configurable
 * entry points.
 *
 * The manifest declares every id a client must draw; code only binds an
 * implementation to a declared id. `mutating` and `outbound` on a tool are
 * consented facts: the user saw them on the enable card, they are believed
 * (rule 7), and registration cannot lower them.
 */

/** Core tool names an app tool may never take. */
export const CORE_TOOL_NAMES = new Set(['read', 'write', 'edit', 'find', 'bash', 'create_image']);

export const APP_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
export const APP_TOOL_NAME_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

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
    icon?: string;
    kind: 'own' | 'core-session' | 'markdown';
    immersive?: boolean;
  };
  /** Right-panel tab kinds the app owns; `offersTo` names the apps a user
   *  may place this panel into. */
  panels?: {
    id: string;
    title: string;
    icon?: string;
    kind?: 'own' | 'markdown';
    offersTo?: '*' | string[];
  }[];
  /** Core panels the app places; host-drawn. */
  corePanels?: ('browser' | 'files' | 'preview')[];
  statusItems?: { id: string; title: string }[];
  settings?: { title: string; fields?: unknown[] };
  /** Display only; `tool` is an own tool name or `slot:<slot>/<glob>`. */
  toolViews?: { tool: string; kind?: 'chip' | 'card' }[];
  /** Transcript part kinds the app writes and renders. */
  partKinds?: string[];
  /** App-defined asks, declared as data and drawn by the client. */
  askKinds?: { kind: string; title: string; fields?: unknown[]; choices?: unknown[] }[];
  commands?: { id: string; title: string; when?: 'session' | 'always' }[];
  /** Standing rhythms disclosed at enable; the core owns the timer. */
  schedules?: {
    id: string;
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

export type AppCapability =
  | 'sessions'
  | 'sessions.spawn'
  | 'memory.session'
  | 'secrets'
  | 'scheduler'
  | 'heartbeat'
  | 'notifications'
  | 'readers'
  | 'roots'
  | 'exec'
  | 'addons'
  | 'worker'
  | 'tools.file'
  | 'tools.shell'
  | 'tools.image';

/** A model the app needs the inference client to download and serve.
 *  Served namespaced as `app:<appId>/<id>`; never a router target. */
export interface AppModel {
  id: string;
  url: string;
  sha256: string;
  bytes: number;
  engine: string;
  contextLength: number;
  vramBytes: number;
  name?: string;
  toolCallFormat?: 'native' | 'generic' | 'none';
}

/** An OpenAI-compatible cloud upstream the app declares. The key is never
 *  in the manifest: the user enters it and it lives in the inference
 *  machine's keychain under `keyRef`. */
export interface AppProvider {
  id: string;
  baseUrl: string;
  keyRef: string;
  models: string[];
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
  icon?: string;
  license?: string;
  disclosures: AppDisclosures;
  /** One app, one agent; present when the app runs sessions. */
  agent?: { name: string; description?: string };
  /** A session list, or exactly one session; absent means the app has no
   *  sessions. */
  sessions?: 'many' | 'one';
  /** Projects — folders under the app's workspace that hold sessions;
   *  allowed only with `sessions: 'many'`. */
  projects?: boolean;
  tools?: AppToolDecl[];
  contributes?: AppContributes;
  uses?: AppCapability[];
  /** Connector needs by app-chosen slot; the app never names a connector
   *  id. `slot` matches `^[a-z][a-z0-9]*$` so it cannot collide with an
   *  app tool name. */
  /** Connectors worth attaching to this app, offered on its settings page.
   *  A hint only: what the app actually gets is what the user attached. */
  recommends?: string[];
  /** File-format readers the app contributes behind the core `read`. */
  formats?: { id: string; title: string; extensions?: string[]; magic?: string }[];
  /** An app-backed connector this app publishes (§7.11): its declared
   *  `tools` become the connector's tool list, other apps attach it like any
   *  connector, and its lifecycle is the app's enablement. */
  publishes?: { connector: string };
  /** `'own'` implies `uses: 'exec'` and makes every tool that runs in it
   *  ask. */
  sandbox?: 'core' | 'own';
  models?: AppModel[];
  providers?: AppProvider[];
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
  /** Whether the app is named in the skip-approvals list. */
  trusted: boolean;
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
    }
  }
  for (const id of (m.recommends as unknown[] | undefined) ?? []) {
    if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id)) {
      throw new Error(`"recommends" holds an invalid connector id: ${String(id)}`);
    }
  }
  if (m.sandbox !== undefined && m.sandbox !== 'core' && m.sandbox !== 'own') {
    throw new Error(`"sandbox" must be "core" or "own"`);
  }
  if (m.sandbox === 'own' && !(m.uses as string[] | undefined)?.includes('exec')) {
    throw new Error(`"sandbox": "own" requires "uses" to include "exec"`);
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
  if (m.agent !== undefined && m.sessions === undefined) {
    throw new Error('an "agent" requires "sessions"');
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
 * `connectors`, `disclosures`, `formats`, `sandbox`, `publishes`,
 * schedules, the heartbeat, and each tool's `mutating`, `outbound` and
 * `grantable`. A
 * strict subset applies at once; any addition puts the app in
 * `needs-review`.
 */
export function consentedFacts(manifest: AppManifest): string[] {
  const facts: string[] = [];
  for (const u of manifest.uses ?? []) facts.push(`uses:${u}`);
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
  for (const t of manifest.tools ?? []) {
    facts.push(
      `tool:${t.name}:${t.mutating ? 'mutating' : ''}:${t.outbound ? 'outbound' : ''}:${
        t.grantable ? `grantable=${t.grantable.capability}` : ''
      }`,
    );
  }
  return facts.sort();
}
