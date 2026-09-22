/**
 * `@hearthscale/app` — the app contract's published surface.
 * The one package with a stability promise; the
 * running implementation lives inside the app host, which serves this
 * import so an app bundles nothing of the platform. Everything here is
 * wire-shaped: every method is asynchronous, every value is JSON, handles
 * are ids, and no callable travels between the core and an app host.
 */

export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export type Principal =
  { kind: 'surface'; id: string } | { kind: 'app'; id: string } | { kind: 'core' };

export type Disposer = () => Promise<void> | void;

/** An opaque grant id `ctx.roots.request` returns; never a path. */
export type RootId = string;

/** An opaque attachment handle; the model sees a `file:<8 hex>` token and
 *  `ctx.files.read` resolves it. The core does the file I/O. */
export type FileHandleRef = string;

/** A registered tool, referenced by name; the body stays in the app
 *  process and the core calls it by name. */
export interface ToolRef {
  name: string;
}

export interface ReadResult {
  text: string;
  /** Present when the file could not be read as its format; the calling
   *  app is not the failure's owner. */
  unreadable?: string;
}

export interface SessionSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface SessionSnapshot extends SessionSummary {
  entries: JsonValue[];
}

/** How a turn ended and what the assistant said last. */
export interface TurnResult {
  text: string;
  stop: string;
}

export interface AppEntry {
  kind: string;
  data: JsonValue;
  /** With `context` the loop feeds the entry to the model; without, it is
   *  display and state only. */
  context?: string;
}

export interface AskRequest {
  kind: string;
  facts: Record<string, JsonValue>;
}

export interface AskAnswer {
  allow: boolean;
  choice?: JsonValue;
}

export interface RunResult {
  exitCode: number;
  output: string;
}

/** One trigger the core holds, declared in a manifest or created at
 *  runtime. `ctx.schedule.list` returns only the triggers of the app the
 *  running call belongs to. */
export interface ScheduleEntry {
  id: string;
  app: string;
  title: string;
  /** A cron expression, or a heartbeat's `@every <ms>`; absent on a
   *  one-shot. */
  spec?: string;
  /** The one instant a one-shot fires at, ISO. */
  once?: string;
  timezone: string;
  prompt: string;
  session: 'new' | 'named' | 'here';
  catchUp: 'skip' | 'once';
  notify: 'all' | 'failures' | 'none';
  project?: string;
  model?: string;
  heartbeat?: boolean;
  lastFiredAt?: string;
  /** A declared trigger's rhythm and words are its manifest's; its pause
   *  and its removal are the record's. */
  declared?: boolean;
  enabled?: boolean;
  spent?: boolean;
  nextRunAt?: string;
  /** A fire of it is running now. */
  running?: boolean;
}

/** What `create` takes: a title, the words, one instant or one rhythm,
 *  and where and how each fire lands. */
export interface ScheduleDraft {
  id: string;
  title: string;
  spec?: string;
  once?: string;
  timezone?: string;
  prompt: string;
  session: 'new' | 'named' | 'here';
  catchUp: 'skip' | 'once';
  notify: 'all' | 'failures' | 'none';
  project?: string;
  model?: string;
}

export type SchedulePatch = Partial<Omit<ScheduleDraft, 'id'>> & { enabled?: boolean };

/** One fire of a trigger, as the core recorded it. */
export interface ScheduleRun {
  at: string;
  sessionId?: string;
  outcome: 'ok' | 'failed' | 'stopped' | 'deferred' | 'skipped';
  error?: string;
}

/** One enabled app's public facts, as a page lists apps. */
export interface AppFacts {
  id: string;
  name: string;
  /** The picture served beside the app's page, or one per colour scheme. */
  icon?: string | { light: string; dark: string };
  sessions: 'many' | 'one' | null;
  projects: boolean;
  /** True where the app runs sessions, so something can fire in it. */
  agent: boolean;
}

export interface ToolDecl {
  name: string;
  title: string;
  description: string;
  /** Consented facts: the manifest's values are
   *  believed and registration cannot lower them. */
  mutating: boolean;
  outbound: boolean;
  /** Plain JSON Schema, which the model reads; the body checks what it is
   *  sent. */
  parameters: Record<string, unknown>;
  timeoutMs?: number;
}

export interface PromptContext {
  sessionId: string;
  /** The folder the session's shell runs in; null for an app without a
   *  workspace. */
  workspace: string | null;
  /** The project the session belongs to, with the instructions every
   *  session in it reads. */
  project: { name: string; instructions: string } | null;
}

/** Composes the app's agent. `tools` and `prompt` accept a function of the
 *  session, evaluated at the turn boundary and never mid-stream. */
export interface AgentBuilder {
  prompt: {
    layer(
      name: string,
      text: string | ((c: PromptContext) => string),
      volatility: 'static' | 'session' | 'turn',
    ): void;
  };
  skills: { fromFolder(dir: string): void };
  tools: {
    use(...tools: ToolRef[]): void;
    add(...names: string[]): void;
  };
}

/** Everything an app's backend half reaches; a capability not named in
 *  the manifest's `uses` is absent from this object. */
export interface AppContext {
  readonly app: { id: string; version: string; dataDir: string };
  readonly api: number;
  /** Aborts when the app stops. */
  readonly signal: AbortSignal;
  log(
    level: 'debug' | 'info' | 'warn' | 'error',
    message: string,
    fields?: Record<string, JsonValue>,
  ): Promise<void>;

  agent(build: (a: AgentBuilder) => void): Promise<void>;

  tools: {
    file?(root: RootId): Promise<ToolRef[]>;
    shell?(root: RootId): Promise<ToolRef>;
    image?(): Promise<ToolRef>;
    register(decl: ToolDecl): Promise<void>;
  };
  roots?: {
    request(
      label: string,
      purpose: string,
      want: 'read' | 'write',
      shape: 'folder' | 'file',
    ): Promise<RootId | null>;
    list(): Promise<{ id: RootId; label: string; capability: string }[]>;
  };
  prompt: {
    layer(
      name: string,
      text: string | ((c: PromptContext) => string),
      volatility: 'static' | 'session' | 'turn',
    ): Promise<void>;
    skills(dir: string): Promise<void>;
  };
  sessions?: {
    list(): Promise<SessionSummary[]>;
    open(id: string): Promise<SessionSnapshot>;
    /** A child session of `parent`, in this app or in `app` — which needs
     *  the `sessions.spawn` capability and raises the user's card the
     *  first time. It holds no message; `continue` starts its turn. */
    spawn(o: { parent: string; app?: string; title?: string }): Promise<string>;
    /** Posts a message into a child session and starts its turn. */
    continue(id: string, text: string): Promise<void>;
    /** Waits for a child's running turn and answers its final reply. */
    wait(id: string): Promise<TurnResult>;
    append(id: string, e: AppEntry): Promise<void>;
    onDeleted(fn: (id: string) => void): Disposer;
  };
  store: {
    /** The value, or null for a key never set. */
    get(key: string): Promise<JsonValue | null>;
    set(key: string, value: JsonValue): Promise<void>;
    delete(key: string): Promise<void>;
    sessionGet(sessionId: string, key: string): Promise<JsonValue | null>;
    sessionSet(sessionId: string, key: string, value: JsonValue): Promise<void>;
  };
  connectors: {
    onChange(fn: (connector: string) => void): Disposer;
  };
  ask(a: AskRequest): Promise<AskAnswer>;
  events: {
    emit(e: { session?: string; type: string; data: JsonValue; durable: boolean }): Promise<void>;
  };
  call(
    handler: (name: string, body: JsonValue, caller: Principal) => Promise<JsonValue>,
  ): Promise<Disposer>;
  files: {
    read(h: FileHandleRef, opts?: { page?: number }): Promise<ReadResult>;
    bytes(h: FileHandleRef, r?: { offset: number; length: number }): Promise<Uint8Array>;
  };
  readers?: {
    register(
      id: string,
      read: (h: FileHandleRef, o?: { page?: number }) => Promise<ReadResult>,
    ): Promise<Disposer>;
  };
  sandbox?: {
    exec(argv: string[], o: Record<string, JsonValue>): Promise<{ runId: string }>;
    wait(runId: string): Promise<RunResult>;
    provideProvider(id: string): Promise<void>;
  };
  secrets?: {
    get(name: string): Promise<string | undefined>;
    set(name: string, value: string): Promise<void>;
  };
  schedule?: {
    /** `session: 'here'` runs the trigger in the session this call runs
     *  in; `catchUp` decides one missed window after a sleep; `notify`
     *  says which fires raise a notification. All three are the caller's
     *  to state — none has a default. */
    create(o: ScheduleDraft): Promise<void>;
    set(id: string, patch: SchedulePatch): Promise<void>;
    remove(id: string): Promise<void>;
    list(): Promise<ScheduleEntry[]>;
  };
  /** Every app's schedules, under `scheduler.all`, which the user
   *  consented to at enable: nothing here asks. A schedule made for
   *  another app runs in that app's agent; `session` is `new` or
   *  `named`, never `here`. */
  schedules?: {
    all(): Promise<ScheduleEntry[]>;
    createFor(app: string, draft: ScheduleDraft): Promise<void>;
    setFor(app: string, id: string, patch: SchedulePatch): Promise<void>;
    removeFor(app: string, id: string): Promise<void>;
    /** One trigger's runs, newest first. */
    runs(id: string): Promise<ScheduleRun[]>;
    /** Fires one trigger at once, as a run of its own; answers as it
     *  starts. */
    runNow(id: string): Promise<void>;
    /** Stops the running fire of one trigger. */
    stop(id: string): Promise<void>;
    /** A fire started or ended. */
    onChange(fn: () => void): Disposer;
  };
  /** The blocks other enabled apps address to this app under `extends`;
   *  their shape is this app's to define and to read. */
  extensions(): Promise<{ app: string; data: JsonValue }[]>;
  apps: {
    list(): Promise<AppFacts[]>;
  };
  /** The app's own model operations, each on a slot the manifest
   *  declares under `inference` and the Server has installed. The request
   *  is the Server route's own body for the slot's task, less the model,
   *  which the slot names; the answer is that route's JSON, with audio
   *  as `{ wavBase64 }`. A slot that is not ready refuses with its state. */
  inference: {
    run(slot: string, request: Record<string, JsonValue>): Promise<JsonValue>;
  };
  models: {
    /** The chat cards one app may run on, and the one it runs on by
     *  default. */
    for(app: string): Promise<{
      models: { id: string; name: string; provider: string }[];
      choice:
        { model: string; chosen: boolean } | { model: null; reason: string; candidates: string[] };
    }>;
  };
  projects: {
    list(app: string): Promise<{ id: string; name: string }[]>;
  };
  notify?(n: { title: string; body: string; session?: string }): Promise<void>;
  onReady(fn: () => Promise<void> | void): void;
  onDispose(fn: () => Promise<void> | void): void;
}

/** What `backend.js` default-exports. `activate` registers and returns —
 *  it has a 5 s deadline; I/O belongs in the first tool call or in
 *  `ctx.onReady`. */
export interface AppDefinition {
  activate(ctx: AppContext): Promise<void> | void;
  deactivate?(): Promise<void> | void;
}

/** What `backend.js` default-exports; identity at authoring time — the
 *  host consumes the shape. */
export function defineApp(definition: AppDefinition): AppDefinition {
  return definition;
}

export interface ToolWithBody extends ToolDecl {
  execute(args: never, run: ToolRunContext): Promise<string> | string;
}

/** What a tool body reaches while it runs. */
export interface ToolRunContext {
  sessionId: string;
  callId: string;
  signal: AbortSignal;
  progress(output: string): void;
  file(data: Uint8Array, ext: string): Promise<{ name: string; token: string }>;
  /** Raises one `.html` file as an artifact document and answers the id
   *  `GET /artifact/:id` serves it under. The path is measured against
   *  the roots of the app whose session called the tool, so a published
   *  tool names a path its caller could already read and never one of
   *  its own. */
  artifact(path: string): Promise<string>;
}

/** Pairs a declared tool with its body for `ctx.tools.register`. */
export function tool(declaration: ToolWithBody): ToolWithBody {
  return declaration;
}

/** Schema sugar: plain JSON Schema, nothing else. */
export const p = {
  string: (description?: string) => ({
    type: 'string' as const,
    ...(description && { description }),
  }),
  number: (description?: string) => ({
    type: 'number' as const,
    ...(description && { description }),
  }),
  boolean: (description?: string) => ({
    type: 'boolean' as const,
    ...(description && { description }),
  }),
  array: (items: Record<string, unknown>, description?: string) => ({
    type: 'array' as const,
    items,
    ...(description && { description }),
  }),
  object: (properties: Record<string, unknown>, required?: string[]) => ({
    type: 'object' as const,
    properties,
    ...(required && { required }),
  }),
};

export type { AppClient, PanelSlot, SlotRenderer } from './client.js';
