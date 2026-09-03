/**
 * `@hearthscale/app` — the app contract's published surface
 * (`docs/PLATFORM.md` §7). The one package with a stability promise; the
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

export interface AppEntry {
  kind: string;
  data: JsonValue;
  /** With `context` the loop feeds the entry to the model; without, it is
   *  display and state only. */
  context?: string;
}

export interface ModelInfo {
  id: string;
  contextLength: number;
  location?: 'local' | 'cloud';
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

export interface ToolDecl {
  name: string;
  title: string;
  description: string;
  /** Consented facts (`docs/PLATFORM.md` §4.4): the manifest's values are
   *  believed and registration cannot lower them. */
  mutating: boolean;
  outbound: boolean;
  /** Plain JSON Schema; the core validates arguments before the body runs. */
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
    connector(slot: string, narrow?: { include?: string[]; max?: number }): void;
  };
  panels: { default(id: string): void };
  compaction: { keep(fraction: number): void };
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

  agent(build: (a: AgentBuilder) => void): Promise<Disposer>;

  tools: {
    file?(root: RootId): Promise<ToolRef[]>;
    shell?(root: RootId): Promise<ToolRef>;
    image?(): Promise<ToolRef>;
    register(decl: ToolDecl): Promise<Disposer>;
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
    ): Promise<Disposer>;
    skills(dir: string): Promise<Disposer>;
  };
  sessions?: {
    list(): Promise<SessionSummary[]>;
    open(id: string): Promise<SessionSnapshot>;
    spawn(o: { app?: string; text: string; parent?: string }): Promise<string>;
    continue(id: string, text: string): Promise<void>;
    wait(id: string): Promise<{ runId: string }>;
    append(id: string, e: AppEntry): Promise<void>;
    context(id: string): Promise<{ attachments: FileHandleRef[]; entries: AppEntry[] }>;
    onDeleted(fn: (id: string) => void): Disposer;
    onRewound(fn: (id: string) => void): Disposer;
    onForked(fn: (source: string, fork: string) => void): Disposer;
  };
  store: {
    get(key: string): Promise<JsonValue | undefined>;
    set(key: string, value: JsonValue): Promise<void>;
    delete(key: string): Promise<void>;
    sessionGet(sessionId: string, key: string): Promise<JsonValue | undefined>;
    sessionSet(sessionId: string, key: string, value: JsonValue): Promise<void>;
  };
  connectors: {
    tools(slot: string): Promise<ToolRef[]>;
    request(slot: string, purpose: string): Promise<'granted' | 'refused' | 'unavailable'>;
    onChange(fn: (slot: string) => void): Disposer;
  };
  ask(a: AskRequest): Promise<AskAnswer>;
  events: {
    emit(e: { session?: string; type: string; data: JsonValue; durable: boolean }): Promise<void>;
  };
  call(
    handler: (name: string, body: JsonValue, caller: Principal) => Promise<JsonValue>,
  ): Promise<Disposer>;
  models: {
    complete(req: Record<string, JsonValue>): Promise<{ requestId: string }>;
    cancel(requestId: string): Promise<void>;
    list(): Promise<ModelInfo[]>;
  };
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
    provideProvider(id: string): Promise<Disposer>;
  };
  secrets?: {
    get(name: string): Promise<string | undefined>;
    set(name: string, value: string): Promise<void>;
  };
  schedule?: {
    create(o: {
      id: string;
      spec: string;
      timezone?: string;
      prompt: string;
      session?: 'new' | 'named';
    }): Promise<void>;
    set(id: string, patch: { spec?: string; prompt?: string; enabled?: boolean }): Promise<void>;
    remove(id: string): Promise<void>;
  };
  notify?(n: { title: string; body: string; session?: string }): Promise<void>;
  commands: {
    on(id: string, run: (args?: JsonValue) => Promise<void> | void): Promise<Disposer>;
  };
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
