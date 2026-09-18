/**
 * The app contract's shared shapes (`docs/PLATFORM.md` §7). An app is a
 * folder under `<data>/apps/<id>/` with fixed file names — `app.json`
 * (this schema), an optional CommonJS `backend.js`, an optional ES-module
 * `ui.js` with `ui.css`, `skills/`, `prompt/`, `assets/`, and the
 * `icon.svg` or `icon.png` the manifest's `icon` names.
 * The presence of a file declares the half; there are no configurable
 * entry points.
 *
 * The manifest declares every id a client must draw; code only binds an
 * implementation to a declared id. `mutating` and `outbound` on a tool are
 * consented facts: the user saw them on the enable card, they are believed
 * (rule 7), and registration cannot lower them.
 */
import type { ModelCard, ModelKind } from './control.ts';
import { type Category, type PaymentKind } from './market.ts';
import type { PermissionLevel } from './platform.ts';
/** Core tool names an app tool may never take. */
export declare const CORE_TOOL_NAMES: Set<string>;
export declare const APP_ID_PATTERN: RegExp;
export declare const APP_TOOL_NAME_PATTERN: RegExp;
/** The transcript's mark roles, the closed list a tool declaration names
 *  one of: the names `packages/app-sdk/app.schema.json` publishes as
 *  `chatIcon` and `packages/ui/src/chat-icons.tsx` draws. */
export declare const CHAT_ICON_NAMES: readonly ["back", "brain", "camera", "check", "chevron-down", "alert", "clock", "code", "eye", "globe", "hammer", "image", "keyboard", "click", "scroll", "search", "pen", "terminal", "wrench", "x"];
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
    grantable?: {
        capability: string;
        subjectFrom: string;
    };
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
    statusItems?: {
        id: string;
        title: string;
    }[];
    settings?: {
        title: string;
        fields?: unknown[];
    };
    /** Transcript part kinds the app writes and renders. */
    partKinds?: string[];
    /** App-defined asks, declared as data and drawn by the client. */
    askKinds?: {
        kind: string;
        title: string;
        fields?: unknown[];
        choices?: unknown[];
    }[];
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
    heartbeat?: {
        every: string;
        prompt: string;
    };
}
export type AppCapability = 'sessions' | 'sessions.spawn' | 'memory.session' | 'secrets' | 'scheduler'
/** Sees and changes every app's schedules: the surface that lists and
 *  authors them holds this, and the timers run only while an enabled
 *  app holds it. */
 | 'scheduler.all' | 'heartbeat' | 'notifications' | 'readers' | 'roots' | 'exec' | 'addons' | 'worker' | 'tools.file' | 'tools.shell' | 'tools.image';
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
export declare function meetsModelRequirement(card: ModelCard, block: AgentModelRequirement): boolean;
/** What the agent needs of a model, in the words a refusal and an enable
 *  card use. */
export declare function modelRequirementWords(block: AgentModelRequirement): string;
/** One card of an app's introduction. */
export interface AppOnboardingCard {
    title: string;
    /** The line under the title. */
    text?: string;
    /** A picture inside the app's own folder, served the way `icon` is:
     *  `icon.svg`, `icon.png`, or a path under `assets/`. */
    image?: string;
    /** A list under the title, one mark and two lines each. */
    rows?: {
        icon: ChatIconRole;
        title: string;
        text: string;
    }[];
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
    /** What the app is for, one to three names from `CATEGORIES`; a listing
     *  requires it. */
    categories?: Category[];
    /** What the listing discloses about money; a listing requires it. */
    payment?: PaymentKind;
    disclosures: AppDisclosures;
    /** One app, one agent; present when the app runs sessions. */
    agent?: AppAgent;
    /** A session list, or exactly one session; absent means the app has no
     *  sessions. */
    sessions?: 'many' | 'one';
    /** Projects — folders under the app's workspace that hold sessions;
     *  allowed only with `sessions: 'many'`. */
    projects?: boolean;
    tools?: AppToolDecl[];
    contributes?: AppContributes;
    uses?: AppCapability[];
    /** Connectors worth attaching to this app, offered on its settings page.
     *  A hint only: what the app actually gets is what the user attached. */
    recommends?: string[];
    /** File-format readers the app contributes behind the core `read`. */
    formats?: {
        id: string;
        title: string;
        extensions?: string[];
        magic?: string;
    }[];
    /** An app-backed connector this app publishes (§7.11): its declared
     *  `tools` become the connector's tool list, other apps attach it like any
     *  connector, and its lifecycle is the app's enablement. */
    publishes?: {
        connector: string;
    };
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
    dev?: {
        watch?: string[];
    };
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
    ui: {
        entry: string;
        styles: boolean;
        hash: string;
    } | null;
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
export declare function isPlugin(manifest: AppManifest): boolean;
/** Parses and validates a manifest object; throws with a human-readable
 *  reason on the first violation. */
export declare function parseAppManifest(value: unknown): AppManifest;
/**
 * The consented facts a changed manifest re-asks about: `uses`,
 * `recommends`, `disclosures`, `formats`, `sandbox`, `publishes`,
 * schedules, the heartbeat, what the agent asks of a model, and each
 * tool's `mutating`, `outbound` and `grantable`. A strict subset applies
 * at once; any addition puts the app in `needs-review`.
 */
export declare function consentedFacts(manifest: AppManifest): string[];
//# sourceMappingURL=app.d.ts.map