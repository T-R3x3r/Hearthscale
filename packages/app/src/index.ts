/**
 * `@hearthscale/app`: the types an app's backend and its page import. The
 * running implementation lives in the app host, which serves this import
 * from itself, so an app bundles nothing of the platform. Everything here
 * is wire-shaped: every method is asynchronous, every value is JSON, files
 * are handles inside mounts, and no callable crosses to the core.
 */
import type {
  CallContext,
  CompletionDelta,
  CompletionRequest,
  Content,
  EffectiveModel,
  FetchAnswer,
  FetchParams,
  Job,
  JobInput,
  JobKind,
  ModelKind,
  Mount,
  MountPath,
  RealmAppearance,
  RealmChat,
  RealmChatOptions,
  RealmClient as Client,
  RealmSlot,
  SlotRenderer as Renderer,
  SurfaceOp,
  Structured,
  SurfaceResult,
  ToolAnswer,
} from '@hearthscale/contract';

/** What a surface command answers a body. */
export type SurfaceAnswer = Omit<SurfaceResult, 'id' | 'error'>;

export type {
  CallContext,
  CompletionDelta,
  CompletionRequest,
  Content,
  FetchAnswer,
  FetchParams,
  Job,
  JobInput,
  JobKind,
  Mount,
  MountPath,
  RealmAppearance,
  RealmChat,
  RealmChatOptions,
  RealmSlot,
  Structured,
  SurfaceOp,
  ToolAnswer,
};

/** What `ui.js`'s default export is called with, drawing into DOM elements. */
export type RealmClient = Client<HTMLElement>;
export type SlotRenderer = Renderer<HTMLElement>;

/** A relayed TCP or TLS stream. Bytes have no message boundaries; the
 *  protocol on top is the app's. */
export interface Connection {
  readonly id: string;
  readonly state: 'plain' | 'tls';
  write(bytes: Uint8Array | string): Promise<void>;
  /** Upgrades the same socket to TLS after the app's protocol exchange. */
  startTls(): Promise<void>;
  close(): Promise<void>;
  on(event: 'data', fn: (bytes: Uint8Array) => void): () => void;
  on(event: 'end' | 'closed', fn: () => void): () => void;
  on(event: 'error', fn: (error: { code: string; message: string }) => void): () => void;
}

/** A sandboxed run of one program in the app's environment. */
export interface Run {
  readonly id: string;
  wait(): Promise<{ exitCode: number; output: string }>;
  cancel(): Promise<void>;
  on(event: 'output', fn: (output: string) => void): () => void;
}

/** What a backend reaches. A namespace the manifest's `uses` does not
 *  name is absent from this object. */
export interface AppContext {
  readonly app: { id: string; version: string };
  readonly api: number;
  /** The folders the host reaches, by handle. */
  readonly mounts: Mount[];
  /** Aborts when the host is disposed. */
  readonly signal: AbortSignal;
  log(level: 'debug' | 'info' | 'warn' | 'error', message: string): Promise<void>;
  roots?: {
    list(): Promise<Mount[]>;
    /** Raises the folder card; the person's pick becomes a mount, and the
     *  host restarts with it. */
    request(purpose: string, shape: 'folder' | 'file'): Promise<Mount | null>;
  };
  fs?: {
    read(path: MountPath, options?: { offset?: number; limit?: number }): Promise<string>;
    list(path: MountPath): Promise<{ dirs: string[]; files: string[] }>;
    write(path: MountPath, text: string): Promise<void>;
    edit(path: MountPath, oldText: string, newText: string): Promise<void>;
    /** Copies an asset's bytes to a path inside a read-write mount. */
    export(asset: string, path: MountPath): Promise<void>;
  };
  assets: {
    get(
      id: string,
      range?: { offset: number; length: number },
    ): Promise<{ bytes: Uint8Array; mediaType: string }>;
    put(bytes: Uint8Array | string, mediaType: string, name?: string): Promise<string>;
    /** Copies a file from a mount into the store, in the core. */
    import(path: MountPath, mediaType: string): Promise<string>;
    release(id: string): Promise<void>;
  };
  net?: {
    fetch(params: FetchParams): Promise<FetchAnswer>;
    connect(host: string, port: number, tls: boolean): Promise<Connection>;
  };
  exec?: {
    run(argv: string[], cwd: MountPath, options?: { wall?: number }): Promise<Run>;
  };
  surface?: {
    /** A tab command on the session's executor surface, from inside a
     *  body whose tool is declared outbound; `show` reaches no network and
     *  runs from any body. Rejects with the error the window met. */
    command(op: SurfaceOp, args?: Record<string, unknown>): Promise<SurfaceAnswer>;
  };
  store: {
    get(key: string): Promise<unknown>;
    set(key: string, value: unknown): Promise<void>;
    delete(key: string): Promise<void>;
  };
  secrets?: {
    get(name: string): Promise<string | null>;
    set(name: string, value: string): Promise<void>;
  };
  events: {
    /** A durable entry in one of the app's own sessions, or a transient
     *  event for the app's realms. */
    emit(event: {
      name: string;
      session?: string;
      data: unknown;
      durable: boolean;
      context?: string;
    }): Promise<void>;
  };
  notify?(notice: { title: string; body: string; session?: string }): Promise<void>;
  /** The app's own question to the person from inside a tool body: a
   *  choice, a sign-in, a handoff, of a kind the manifest's
   *  `contributes.asks` declares. Drawn in the conversation at every
   *  level; it widens nothing. */
  ask(question: { kind: string; text: string }): Promise<{ allow: boolean; option?: string }>;
  sessions?: {
    /** This app's sessions and the ones it started in other apps. */
    list(): Promise<
      { id: string; app: string; title: string; createdAt: string; updatedAt: string }[]
    >;
    open(id: string): Promise<{ id: string; title: string; entries: unknown[] }>;
    /** A conversation in this app, or in another app under the
     *  `sessions.create` grant, for a named agent and in a project. */
    create(body: {
      app?: string;
      agent?: string;
      project?: string;
      title?: string;
      message?: string;
      /** A chat card `models.for` lists for the app. */
      model?: string;
    }): Promise<{ id: string }>;
    send(id: string, text: string): Promise<void>;
    /** The session's last turn: how it ended, its last reply, and the
     *  result its agent answered through `finish`. */
    wait(
      id: string,
    ): Promise<{ turn: string; stopReason: string; text: string; result?: Structured }>;
    on(event: 'deleted', fn: (id: string) => void): () => void;
    on(
      event: 'finished',
      fn: (result: { session: string; turn: string; stopReason: string }) => void,
    ): () => void;
  };
  apps: {
    /** The enabled apps. */
    list(): Promise<
      {
        id: string;
        name: string;
        description: string;
        /** The icon's file per colour scheme, served at `/apps/<id>/ui/<file>`, or null. */
        icon: { light: string; dark: string } | null;
        agent: boolean;
        capabilities: string[];
      }[]
    >;
    /** Called when the set of enabled apps changed. */
    on(event: 'changed', fn: () => void): () => void;
  };
  models: {
    /** One streaming completion on the card this app runs chat on, or
     *  the chat role; `format` asks for JSON against a schema. A call
     *  inside a tool body counts against that session's budget. */
    complete(request: CompletionRequest, signal?: AbortSignal): AsyncIterable<CompletionDelta>;
    /** The chat cards an app's sessions may run on: this app's, or
     *  another app's under the `sessions.create` grant. */
    for(app?: string): Promise<{ id: string; name: string; provider: string }[]>;
    /** The card an app runs a kind on, and where the choice came from, or
     *  the reason none can: this app's, or another app's under the
     *  `sessions.create` grant. */
    effective(kind: ModelKind, app?: string): Promise<EffectiveModel>;
  };
  /** With `sessions.create`: the projects of an app this one may start
   *  conversations in. */
  projects?: {
    list(app?: string): Promise<{ id: string; name: string; folder: string }[]>;
  };
  /** With `catalogue`: the bus. A search reads the catalogue, never
   *  asks, and answers the whole definition of each match; a call runs
   *  another app's offered tool or an attached connector's tool, with this
   *  app as the caller. A call made inside a tool body runs under that
   *  call, in its conversation and at its level, and ends with it; the
   *  signal cancels it earlier. A refused or failed call rejects with the
   *  words. */
  capabilities?: {
    search(queries: string | string[], limit?: number): Promise<string>;
    call(
      name: string,
      input?: Record<string, unknown>,
      options?: { signal?: AbortSignal },
    ): Promise<CapabilityAnswer>;
  };
  /** With `readers`: a reader for a format the manifest declares under
   *  `contributes.formats`; the read tool hands it the file's bytes. */
  readers?: {
    register(
      format: string,
      read: (bytes: Uint8Array, name: string) => Promise<string> | string,
    ): () => void;
  };
  jobs: {
    /** One job on the card this app runs that kind on. */
    submit(kind: JobKind, input: JobInput): Promise<Job>;
    get(id: string): Promise<Job>;
    cancel(id: string): Promise<Job>;
    on(event: 'progress', fn: (job: Job) => void): () => void;
  };
}

/** What a tool body runs with. */
export interface ToolRun {
  readonly callId: string;
  readonly context: CallContext;
  readonly signal: AbortSignal;
  /** A snapshot of the output so far, drawn under the tool's row. */
  progress(output: string): void;
}

/** What a capability call answers: its text, its structured object when
 *  the tool answered one, and the files it answered, which this app
 *  holds until it releases them. */
export interface CapabilityAnswer {
  text: string;
  structured?: Structured;
  assets: { id: string; mediaType: string; name?: string }[];
}

/** A tool body: the input the model sent, checked against the tool's
 *  input schema before the body runs, and the answer: text, content,
 *  content with its structured object and a view, or one structured
 *  object alone. A tool that declares `output` answers a structured
 *  object that matches it. */
export type ToolBody = (
  input: unknown,
  run: ToolRun,
) =>
  | Promise<string | Content[] | ToolAnswer | Structured>
  | string
  | Content[]
  | ToolAnswer
  | Structured;

/** What `backend.js` exports. `activate` has five seconds; a body a
 *  manifest tool lacks, or a manifest tool with no body, fails activation
 *  with the name. */
export interface Backend {
  activate?(ctx: AppContext): Promise<void> | void;
  deactivate?(): Promise<void> | void;
  tools?: Record<string, ToolBody>;
  invoke?: Record<string, (params: unknown, ctx: AppContext) => Promise<unknown> | unknown>;
}
