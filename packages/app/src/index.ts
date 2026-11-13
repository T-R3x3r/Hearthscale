/**
 * `@hearthscale/app`: the types an app's backend and its views import,
 * and the type of its manifest, `app.json` (`Manifest`). The
 * running implementation lives in the app host, which serves this import
 * from itself, so an app bundles nothing of the platform. Everything here
 * is wire-shaped: every method is asynchronous, every value is JSON, files
 * are handles inside mounts, and no callable crosses to the core.
 */
import type {
  AccountCredential,
  Alarm,
  AlarmFire,
  AlarmRequest,
  AppAccount,
  AppAnswer,
  AppEvent,
  AppListing,
  AppNotice,
  AppQuestion,
  AppSkill,
  CallContext,
  CaptureDevice,
  CardState,
  ChatContentPart,
  ChatMessage,
  CompletionDelta,
  CompletionOptions,
  CompletionRequest,
  CompletionStop,
  CompanionOption,
  Content,
  Controller,
  ControllerChange,
  DbChange,
  DbParams,
  DesktopContext,
  DiscoverTask,
  DeviceFire,
  EffectiveModel,
  Entry,
  EventFire,
  FetchAnswer,
  FetchParams,
  FolderFire,
  MediaKeyPress,
  HostSlot,
  HostSlotKind,
  HostSlotNotification,
  HotkeyFire,
  HotkeyState,
  HubCandidate,
  HubCompanion,
  HubInstall,
  HubListing,
  HubRepository,
  HubSearch,
  HubSort,
  IndexDocument,
  IndexHit,
  InstallTarget,
  InUseFire,
  Job,
  JobOutput,
  JobProgress,
  JobRequest,
  JobSpec,
  ListenEvent,
  Manifest,
  ModelCard,
  ModelDownload,
  ModelKind,
  ModelList,
  ModelListing,
  ModelServer,
  ModelSource,
  Mount,
  MountPath,
  OpenedSession,
  Origin,
  OverlayAnchor,
  PrincipalRef,
  ProgramFire,
  ProjectListing,
  Region,
  Room,
  Sampling,
  Session,
  SessionCell,
  SessionCreate,
  SessionListing,
  SessionProcess,
  SessionRoot,
  SessionStatus,
  SettingValues,
  SlotInsets,
  StopReason,
  Structured,
  SurfaceAnswer,
  SurfaceOp,
  SurfaceResult,
  SystemFire,
  SystemState,
  TerminalFrame,
  TerminalSnapshot,
  TokenLogprob,
  ToolAnswer,
  ToolCall,
  ToolDefinition,
  TurnOutcome,
  Usage,
  WebPageState,
} from '@hearthscale/contract';

/** The kinds of trigger a manifest declares. */
type TriggerKind = NonNullable<Manifest['triggers']>[number]['kind'];

export type {
  AccountCredential,
  Alarm,
  AlarmFire,
  AlarmRequest,
  AppAccount,
  AppAnswer,
  AppEvent,
  AppListing,
  AppNotice,
  AppQuestion,
  AppSkill,
  CallContext,
  CaptureDevice,
  CardState,
  ChatContentPart,
  ChatMessage,
  CompletionDelta,
  CompletionOptions,
  CompletionRequest,
  CompletionStop,
  CompanionOption,
  Content,
  Controller,
  ControllerChange,
  DesktopContext,
  DiscoverTask,
  DeviceFire,
  EffectiveModel,
  Entry,
  EventFire,
  FetchAnswer,
  FetchParams,
  FolderFire,
  MediaKeyPress,
  HostSlot,
  HostSlotKind,
  HostSlotNotification,
  HotkeyFire,
  HotkeyState,
  HubCandidate,
  HubCompanion,
  HubInstall,
  HubListing,
  HubRepository,
  HubSearch,
  HubSort,
  IndexDocument,
  DbChange,
  DbParams,
  IndexHit,
  InstallTarget,
  InUseFire,
  Job,
  JobOutput,
  JobProgress,
  JobRequest,
  JobSpec,
  ListenEvent,
  Manifest,
  ModelCard,
  ModelDownload,
  ModelKind,
  ModelList,
  ModelListing,
  ModelServer,
  ModelSource,
  Mount,
  MountPath,
  OpenedSession,
  Origin,
  OverlayAnchor,
  PrincipalRef,
  ProgramFire,
  ProjectListing,
  Region,
  Room,
  Sampling,
  Session,
  SessionCell,
  SessionCreate,
  SessionListing,
  SessionProcess,
  SessionRoot,
  SessionStatus,
  SettingValues,
  SlotInsets,
  StopReason,
  Structured,
  SurfaceAnswer,
  SurfaceOp,
  SurfaceResult,
  SystemFire,
  SystemState,
  TerminalFrame,
  TerminalSnapshot,
  TokenLogprob,
  ToolAnswer,
  ToolCall,
  ToolDefinition,
  TurnOutcome,
  Usage,
  WebPageState,
};

/** A value of the app's database as a backend sees it: bytes are a
 *  `Uint8Array`. A view sees them as `{ $bytes: base64 }` (`DbParams`). */
export type RowValue = null | boolean | number | string | Uint8Array;

/** A statement's parameters in a backend: in order for `?` and `?N`, or
 *  by name for `:name`, `@name` and `$name`. */
export type StatementParams = RowValue[] | Record<string, RowValue>;

/** A relayed TCP or TLS stream. Bytes have no message boundaries; the
 *  protocol on top is the app's. */
export interface Connection {
  readonly id: string;
  readonly state: 'plain' | 'tls';
  write(bytes: Uint8Array | string): Promise<void>;
  /** Upgrades the same socket to TLS after the app's protocol exchange;
   *  a connection a listener accepted refuses it. */
  startTls(): Promise<void>;
  close(): Promise<void>;
  on(event: 'data', fn: (bytes: Uint8Array) => void): () => void;
  on(event: 'end' | 'closed', fn: () => void): () => void;
  on(event: 'error', fn: (error: { code: string; message: string }) => void): () => void;
}

/** A port the backend listens on. Closing it stops new connections and
 *  keeps the open ones. */
export interface Listener {
  readonly port: number;
  close(): Promise<void>;
}

/** What `ctx.handoff` hands an agent, and where its answer goes. */
export interface Handoff {
  /** The app whose agent answers; this app when absent. */
  app?: string;
  title?: string;
  /** What the agent is asked. */
  text: string;
  material?: (
    | { kind: 'text'; text: string; source: string }
    | { kind: 'file'; root: string; path: string; source: string }
  )[];
  answer?:
    | 'reply'
    | 'clipboard'
    | 'caret'
    | 'selection'
    | 'notification'
    | 'overlay'
    | { file: MountPath };
}

/** A note an app shows over the person's other programs. */
export interface OverlayNote {
  text: string;
  title?: string;
  /** Where the note shows: by the pointer, at the top or the bottom of
   *  the screen, or by the tray; by the pointer when absent. */
  at?: 'cursor' | 'top' | 'bottom' | 'tray';
  /** The milliseconds after which the note hides itself. */
  hideAfter?: number;
}

/** What `ctx.capture` captures. */
export type CaptureSource =
  'microphone' | 'system-sound' | 'program-sound' | 'screen' | 'window' | 'camera';

/** A part of a capture: sound as 16 kHz 16-bit little-endian mono PCM
 *  with its loudness in dBFS and whether it holds a voice, half a second
 *  after the part before it, silence included; or one picture of the
 *  screen, a window or the camera. `at` is the milliseconds from the
 *  capture's start to the part's first sample or to when the picture was
 *  taken. */
export type CapturedPart =
  | {
      capture: string;
      kind: 'audio';
      seq: number;
      at: number;
      pcm: Uint8Array;
      level: number;
      voice: boolean;
    }
  | {
      capture: string;
      kind: 'frame';
      seq: number;
      at: number;
      image: Uint8Array;
      mediaType: string;
      width: number;
      height: number;
    };

/** A transcription stream. The sound is cut at pauses unless `pauses` is
 *  false, and each part becomes a segment. */
export interface Listening {
  readonly id: string;
  /** 16 kHz mono 16-bit little-endian PCM, at most 10 s at a time, such
   *  as a part of `ctx.capture`. */
  write(pcm: Uint8Array): Promise<void>;
  /** No more sound: the last segments and `done` follow. */
  end(): Promise<void>;
  /** Drops the stream at once; answers whether it was open. */
  close(): Promise<boolean>;
  on<T extends ListenEvent['type']>(
    event: T,
    fn: (event: Extract<ListenEvent, { type: T }>) => void,
  ): () => void;
}

/** A sandboxed run of one program in the app's environment. */
export interface Run {
  readonly id: string;
  wait(): Promise<{ exitCode: number; output: string }>;
  cancel(): Promise<void>;
  on(event: 'output', fn: (output: string) => void): () => void;
}

/** What a backend reaches. Every member and method is present; a call
 *  whose `uses` entry, trigger or manifest part is missing rejects, and a
 *  hook (`on`, `register`) throws, with `capability.denied:` and the
 *  words that name what is missing. */
export interface AppContext {
  readonly app: { id: string; version: string };
  readonly api: number;
  /** The folders the host reaches, by handle. */
  readonly mounts: Mount[];
  /** Aborts when the host is disposed. */
  readonly signal: AbortSignal;
  log(level: 'debug' | 'info' | 'warn' | 'error', message: string): Promise<void>;
  /** With `roots` in `uses`. */
  roots: {
    list(): Promise<Mount[]>;
    /** Raises the folder card; the person's pick becomes a mount, which
     *  the request answers. The host restarts with it once its calls and
     *  folder requests in flight have ended, so the mount works from the
     *  next call; asked outside any call, the answer comes first. */
    request(purpose: string, shape: 'folder' | 'file'): Promise<Mount | null>;
  };
  /** Files on the app's mounts: its data folder, `data`, and the folders
   *  and files the person granted it. A write to `data` runs from any
   *  call; a write to another mount only inside a tool declared
   *  mutating. */
  fs: {
    read(path: MountPath, options?: { offset?: number; limit?: number }): Promise<string>;
    /** A file's bytes, or the bytes of a range of it. */
    readBytes(path: MountPath, range?: { offset: number; length: number }): Promise<Uint8Array>;
    list(path: MountPath): Promise<{ dirs: string[]; files: string[] }>;
    /** A file or a folder, its size and when it last changed; null where
     *  nothing is. */
    stat(
      path: MountPath,
    ): Promise<{ kind: 'file' | 'folder'; size: number; modified: string | null } | null>;
    write(path: MountPath, text: string): Promise<void>;
    writeBytes(path: MountPath, bytes: Uint8Array | ArrayBuffer | string): Promise<void>;
    edit(path: MountPath, oldText: string, newText: string): Promise<void>;
    /** Makes a folder and the folders above it. */
    mkdir(path: MountPath): Promise<void>;
    /** Moves a file or a folder to another path of the same mount. */
    rename(path: MountPath, to: string): Promise<void>;
    /** Removes a file, an empty folder, or with `recursive` a folder and
     *  all it holds. Nothing there is not a failure. */
    remove(path: MountPath, options?: { recursive?: boolean }): Promise<void>;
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
  /** With a host in `environment.network`, a port in
   *  `environment.listen`, `accounts`, or `net.ask` in `uses`. */
  net: {
    fetch(params: FetchParams): Promise<FetchAnswer>;
    connect(host: string, port: number, tls: boolean): Promise<Connection>;
    /** Listens on a port `environment.listen` declares, on this
     *  computer's loopback. Each connection reaches `onConnection` before
     *  its first bytes, so hooks set there hear them all. With a port in
     *  `environment.listen`. */
    listen(port: number, onConnection: (connection: Connection) => void): Promise<Listener>;
    /** Asks the person to let the backend reach a host they named in the
     *  app, `name[:port]`, on a card at every level, only inside a call a
     *  person's press started. With `tls`, the card shows the
     *  certificate the host presents on that port (443 by default) when
     *  no authority the system trusts signed it, and allowing the host
     *  trusts that certificate. Answers whether the person allowed it;
     *  the backend reaches the host from then on. With `net.ask` in
     *  `uses`. */
    ask(request: { host: string; purpose: string; tls?: boolean }): Promise<boolean>;
  };
  /** With `exec` in `uses`. */
  exec: {
    run(argv: string[], cwd: MountPath, options?: { wall?: number }): Promise<Run>;
  };
  /** With `surface` in `uses`. */
  surface: {
    /** A tab command on the session's executor surface, from inside a
     *  body whose tool is declared outbound: on the page of the app's
     *  first surface placed in the rail or a tab, a `web` surface's own
     *  page or the web page of a view's tab; `show` reaches no network and
     *  runs from any body. Rejects with the error the window met. */
    command(op: SurfaceOp, args?: Record<string, unknown>): Promise<SurfaceAnswer>;
  };
  /** With `store` in `uses`. */
  store: {
    get(key: string): Promise<unknown>;
    set(key: string, value: unknown): Promise<void>;
    delete(key: string): Promise<void>;
  };
  /** The app's SQLite database, with FTS5 and the JSON functions. Values
   *  are null, booleans (stored as 0 and 1), numbers, strings and bytes;
   *  parameters an array for `?` and `?N`, or an object for `:name`,
   *  `@name` and `$name`. With `db` in `uses`. */
  db: {
    /** The rows one statement answers, each by column name. */
    query(sql: string, params?: StatementParams): Promise<Record<string, RowValue>[]>;
    /** Runs one statement with its parameters, or, with none, every
     *  statement of the text. */
    exec(sql: string, params?: StatementParams): Promise<DbChange>;
    /** Runs statements in one transaction: all change the database or
     *  none does. */
    batch(statements: { sql: string; params?: StatementParams }[]): Promise<DbChange[]>;
  };
  /** With `secrets` in `uses`. */
  secrets: {
    get(name: string): Promise<string | null>;
    set(name: string, value: string): Promise<void>;
    delete(name: string): Promise<void>;
  };
  /** The person's accounts of the kinds the manifest's `accounts` names,
   *  which Hearthscale holds: the app reads the credential of one the
   *  person attached to it, never its sign-in. With `accounts` in the
   *  manifest. */
  accounts: {
    /** The accounts the person attached to the app. */
    list(): Promise<AppAccount[]>;
    /** Asks the person for an account of a kind the manifest names, on a
     *  card at every level, only inside a call a person's press started:
     *  one they hold, a new one to fill in, or a sign-in. Answers the
     *  account, attached to the app, or null when the person declines. */
    add(provider: string): Promise<AppAccount | null>;
    /** What the app reaches the account's servers with: an access token
     *  Hearthscale refreshes, or the fields the person filled in, the
     *  password among them. */
    credential(id: string): Promise<AccountCredential>;
  };
  /** The app's own events to its views and conversations, with
   *  `events` in `uses`; and the events it offers other apps in
   *  `capabilities.events`, which every enabled app whose `event` trigger
   *  names it hears. */
  events: {
    emit(event: AppEvent): Promise<void>;
    /** Publishes an offered event; rejects with the words of a misfit
     *  when the data does not match the offer's schema, or is over 64 KiB
     *  as JSON. */
    publish(event: string, data: unknown): Promise<void>;
  };
  /** With an agent in the manifest: the skills the app adds while it
   *  runs, such as the person's own recipes. The platform keeps them; the
   *  app's agents carry them and the composer's `/` lists them, as the
   *  skills of its package; they go when the app is removed. */
  skills: {
    /** Adds a skill, or replaces the one of the same name. At most 100. */
    add(skill: AppSkill): Promise<void>;
    /** Answers whether there was a skill by that name. */
    remove(name: string): Promise<boolean>;
    list(): Promise<AppSkill[]>;
  };
  /** With `sessions`: one turn of an agent on what the app hands it, in a
   *  new conversation of this app or, with `sessions.create`, another
   *  app's. The material reaches the model fenced as untrusted, each with
   *  its source. Once the turn ends, the answer goes where `answer`
   *  names, which needs `desktop.actions` for the clipboard, the caret and
   *  the selection, `notifications` for a notification, `desktop.overlay`
   *  for a note over other programs and `roots` for a file, and comes
   *  back in the result. From inside a tool body, the
   *  tool must be declared `mutating`. */
  handoff(request: Handoff): Promise<{ session: string; text: string; stopReason: string }>;
  /** With `triggers` in the manifest: each trigger's handler, called
   *  with the data its kind carries: `HotkeyFire`, `InUseFire`,
   *  `ProgramFire`, `DeviceFire`, `SystemFire`, `AlarmFire`, `FolderFire`
   *  or `EventFire`, the JSON body of an inbound call, or null for a tray
   *  item. A trigger starts the backend when it is not up. With a folder
   *  trigger, `watch` and `unwatch` name the places it hears. */
  triggers: {
    on(name: string, fn: (data: unknown, trigger: { kind: TriggerKind }) => void): () => void;
    /** Watches a place inside a mount, the `data` folder or a granted
     *  folder or file, for a folder trigger. The platform keeps the watch
     *  while the backend is stopped and across restarts, until the backend
     *  unwatches it, the grant goes, or the app is disabled or removed. */
    watch(name: string, at: { root: string; path?: string }): Promise<void>;
    /** Ends a folder trigger's watch of one place, or every watch of the
     *  trigger when no place is named. Answers whether any ended. */
    unwatch(name: string, at?: { root: string; path?: string }): Promise<boolean>;
    /** With a hotkey trigger: the keys of each of the app's hotkeys, the
     *  person's or else the declared ones, so the app can show them;
     *  `keys` is absent where none are set or another app's hotkey holds
     *  them, which `takenBy` names. A hotkey declared with `armed: false`
     *  fires its keys only while `arm` holds them. */
    hotkeys: {
      /** Makes a hotkey declared with `armed: false` hold its keys, or lets
       *  them go: at every other moment they reach the program in front. */
      arm(name: string, on: boolean): Promise<void>;
      list(): Promise<HotkeyState[]>;
      /** Hears a move of the keys of any of them, with every one as
       *  `list` answers it. */
      on(event: 'change', fn: (hotkeys: HotkeyState[]) => void): () => void;
    };
  };
  /** With a time trigger in the manifest: alarms the platform keeps and
   *  fires at their time, starting the backend when it is stopped. A time
   *  missed while the computer slept or the platform was stopped fires
   *  once when it can. */
  alarms: {
    /** Sets an alarm; `at` is a `Date` or an ISO time with its offset,
     *  `every` repeats it that many minutes after each fire. */
    set(alarm: Omit<AlarmRequest, 'at'> & { at?: string | Date }): Promise<Alarm>;
    /** Answers whether there was such an alarm. */
    clear(id: string): Promise<boolean>;
    /** The app's alarms, the soonest first. */
    list(): Promise<Alarm[]>;
  };
  /** With the `capture.<source>` entry of each source in `uses`. */
  capture: {
    /** The devices of a source the manifest's `uses` names: microphones,
     *  cameras, screens, the windows of other programs, or the programs
     *  that play sound. The ids hold while the person's window runs. */
    devices(source: CaptureSource): Promise<CaptureDevice[]>;
    /** Starts capturing a source of the person's computer, which the
     *  manifest's `uses` names as `capture.<source>`, and answers the
     *  capture's id and `startedAt`, when its first sample or picture was
     *  taken in milliseconds since the Unix epoch on the computer that
     *  captures, the clock every capture there shares: a part's moment is
     *  `startedAt + at`. Sound comes as 16 kHz mono 16-bit PCM in parts of
     *  half a second, or `part` ms from 50 to 500 for the microphone and
     *  the computer's sound, one after another, silence included; the last
     *  part may be shorter; the screen, a window and the camera as a JPEG
     *  picture every `interval` ms (1000 unless named, at least 250), the
     *  screen cut to `region` when named. `device` names a device of
     *  `devices`; a window and a program need one. `echo` takes the
     *  computer's own sound out of the microphone. `keep` records a sound
     *  capture whole, as one WAV asset of the app when it ends. Rejects
     *  with the reason when the person stopped all sensors or the computer
     *  cannot serve the source. A capture keeps the backend up. */
    start(
      source: CaptureSource,
      options?: {
        device?: string;
        interval?: number;
        region?: { x: number; y: number; width: number; height: number };
        echo?: boolean;
        keep?: boolean;
        part?: number;
      },
    ): Promise<{ capture: string; startedAt: number }>;
    /** Answers whether the capture ran; for a capture with `keep`, the id
     *  of the recording's asset. */
    stop(capture: string): Promise<boolean | string>;
    on(event: 'chunk', fn: (part: CapturedPart) => void): () => void;
    /** A capture the app did not stop ended: its device stopped, the
     *  person stopped all sensors, or the window that captured closed.
     *  `asset` is the recording of a capture with `keep`. */
    on(
      event: 'ended',
      fn: (ended: { capture: string; reason: string; asset?: string }) => void,
    ): () => void;
  };
  /** Other programs on the person's computer: what they show, with
   *  `desktop.context`, the text around the cursor, with `desktop.around`,
   *  and typing into the one in front, with `desktop.actions`. */
  desktop: {
    context(): Promise<DesktopContext>;
    /** With `desktop.around`: the text around the cursor of the focused field
     *  in the program in front, up to 1024 characters each way. A password
     *  field gives no text and answers `password: true`. Null where the
     *  program does not tell it, or a Hearthscale window has the focus
     *  anywhere but in a view of this app. */
    around(): Promise<{
      before: string;
      selected: string;
      after: string;
      password?: true;
    } | null>;
    /** Calls `on('change')` with each change from now on, and keeps the
     *  backend up. */
    watch(): Promise<void>;
    unwatch(): Promise<boolean>;
    on(event: 'change', fn: (context: DesktopContext) => void): () => void;
    on(event: 'ended', fn: (ended: { reason: string }) => void): () => void;
    /** The window in front now, to name to `type` or `paste`, which then
     *  refuse once another window is in front. Null where the system names no
     *  window, as Wayland does: the text then goes to whichever window has the
     *  focus. */
    front(): Promise<string | null>;
    /** Types the text into the focused field of the program in front. */
    type(text: string, options?: { front?: string | null }): Promise<void>;
    /** Pastes the text there through the clipboard, which it restores. */
    paste(text: string, options?: { front?: string | null }): Promise<void>;
    /** Presses each combination in turn, at most 200, such as `ctrl+a` or
     *  `enter`: a key with `ctrl`, `shift`, `alt` or `meta` before it. */
    keys(keys: string[]): Promise<void>;
  };
  /** With `input.controller`: the person's game controllers, read also
   *  while another program has the focus. The first hook of `change`
   *  watches them, which keeps the backend up, and the last one that goes
   *  ends the watch; a watch that ends or cannot start says why on
   *  `ended`. */
  controllers: {
    list(): Promise<Controller[]>;
    /** Runs a controller's strong and weak motors, each from 0 to 1, for
     *  `ms` milliseconds, up to 10000, in place of its last rumble. A
     *  motor the call does not name stays still. */
    rumble(
      controller: string,
      rumble: { strong?: number; weak?: number; ms: number },
    ): Promise<void>;
    on(event: 'change', fn: (change: ControllerChange) => void): () => void;
    on(event: 'ended', fn: (ended: { reason: string }) => void): () => void;
  };
  /** With `system.state`: the state of the person's computer. The first
   *  hook of `change` or `mediaKey` watches it, which keeps the backend
   *  up; `change` hears each change but the idle time's, and `mediaKey`
   *  each media key the person presses, which still reaches the program it
   *  is meant for. The last hook that goes ends the watch. */
  system: {
    state(): Promise<SystemState>;
    on(event: 'change', fn: (state: SystemState) => void): () => void;
    on(event: 'mediaKey', fn: (press: MediaKeyPress) => void): () => void;
    on(event: 'ended', fn: (ended: { reason: string }) => void): () => void;
  };
  /** With `desktop.overlay`: one note of the app over the person's other
   *  programs, which never takes the focus; a note shown replaces the
   *  app's last. And the app's views its manifest places in `overlay`,
   *  each in a window of its own over the other programs that never takes
   *  the focus, up to 8 at once. */
  overlay: {
    show(note: OverlayNote): Promise<void>;
    hide(): Promise<void>;
    /** Shows a view surface over the other programs, and answers its id.
     *  It opens with `input` as its tool input, `{}` when absent, and the
     *  tool its surface names is called with it. With `clickThrough`, the
     *  pointer's presses pass through it to the programs below. It takes
     *  the size its view reports, from 48 to 720 points on each side, or
     *  fills the rectangle its anchor names, within its screen's work
     *  area. A view shown keeps the backend up. Rejects with the reason
     *  when the person stopped all sensors or the computer cannot show
     *  it. */
    view(
      surface: string,
      options: {
        anchor: OverlayAnchor;
        clickThrough: boolean;
        input?: Record<string, unknown>;
      },
    ): Promise<string>;
    /** Answers whether the view showed. */
    close(overlay: string): Promise<boolean>;
    /** A view the app did not close closed: the view asked to close or
     *  reported no size within 10 seconds, the person stopped all sensors,
     *  or the window that showed it closed, loaded again or attached to
     *  the platform again. */
    on(event: 'closed', fn: (closed: { overlay: string; reason: string }) => void): () => void;
  };
  /** With `index` in `uses`: the device's index, where the app finds
   *  again what it put and the files of every place it may read. */
  index: {
    /** Puts a document in place of what was put under its source;
     *  answers how many passages it holds. */
    put(document: IndexDocument): Promise<number>;
    /** Answers whether there was a document under the source. */
    remove(source: string): Promise<boolean>;
    /** The passages that best answer the query, best first; ten unless
     *  a limit is named. A passage of a file has the file's absolute path
     *  as its source. */
    search(query: string, limit?: number): Promise<IndexHit[]>;
    /** Asks for a folder of a mount as a place of the device's index:
     *  the person sees it among the places, and every app that may read
     *  it finds its files. The place stays while the app may read it. */
    watch(path: MountPath): Promise<void>;
    /** Lets go of a place the app asked for; answers whether it had
     *  asked. The place goes once nobody holds it. */
    unwatch(path: MountPath): Promise<boolean>;
  };
  /** With `notifications` in `uses`: a system notification. A press
   *  opens `session` or the place `open` names; a button with an `id`
   *  tells the backend through `notifications.on('action')`, starting it
   *  when it is not up. */
  notify(notice: AppNotice): Promise<void>;
  notifications: {
    on(event: 'action', fn: (press: { id: string }) => void): () => void;
  };
  /** Drawn in the conversation at every level, from inside a tool body. */
  ask(question: AppQuestion): Promise<AppAnswer>;
  /** How the person reads dates and numbers, as the window of the computer
   *  they use states it: a BCP 47 locale with the hour cycle and the first
   *  day of the week of the system's settings, and the IANA time zone.
   *  While no window is open, the region the last window stated, also
   *  after a restart. Rejects before any window has stated it. */
  region(): Promise<Region>;
  surfaces: {
    /** Brings a surface this app's manifest places in the rail or a tab, or
     *  with `surfaces.open` in `uses` one of `app`, to the front beside the
     *  conversation of the tool call, opening it there when no tab shows
     *  it; answers what the window does, in words. A view opens at `path`,
     *  which starts with `/`, or on `file` or `asset`: a file of this
     *  app's mounts or an asset it holds, which it hands `app` to open in
     *  its view surface `surface`, whose `opens` names the file's kind.
     *  `app` reads a granted file through a grant to read that one file,
     *  and gets a file of the data folder and an asset as an asset of its
     *  own. A hand-off to another app runs only inside a call a person's
     *  press started. Rejects outside a conversation's tool call, or while
     *  no window shows the conversation. */
    show(
      surface: string,
      options?: { app?: string; path?: string; file?: MountPath; asset?: string },
    ): Promise<string>;
  };
  /** With `sessions` in `uses`. */
  sessions: {
    /** This app's sessions and the ones it started in other apps. */
    list(): Promise<SessionListing[]>;
    open(id: string): Promise<OpenedSession>;
    create(body: SessionCreate): Promise<{ id: string }>;
    send(id: string, text: string): Promise<void>;
    wait(id: string): Promise<TurnOutcome>;
    on(event: 'deleted', fn: (id: string) => void): () => void;
    on(
      event: 'finished',
      fn: (result: { session: string; turn: string; stopReason: string }) => void,
    ): () => void;
  };
  apps: {
    /** The enabled apps. */
    list(): Promise<AppListing[]>;
    /** Called when the set of enabled apps changed. */
    on(event: 'changed', fn: () => void): () => void;
  };
  /** The settings the manifest declares, which the platform keeps. */
  settings: {
    /** Every setting, with the value the person set or its default;
     *  rejects for an app that declares no settings. */
    get(): Promise<SettingValues>;
    /** Called with every setting's value when the person changed one. */
    on(event: 'changed', fn: (values: SettingValues) => void): () => void;
  };
  /** With `models` in `uses`. */
  models: {
    /** One streaming completion on the usable chat card `model` names, or
     *  else on the card this app runs chat on, or the chat role; `format`
     *  asks for JSON against a schema, and `options` what the card's
     *  `options` names. A call inside a tool body counts against the
     *  budget of the turn that made the call. */
    complete(request: CompletionRequest, signal?: AbortSignal): AsyncIterable<CompletionDelta>;
    /** The cards of a kind, a Hugging Face task and a state, the usable
     *  ones this app may name as `model` unless another state is named,
     *  each with its abilities and the input of each job kind it runs, and
     *  this app's choice of the kind, or of each kind. */
    list(options?: { kind?: ModelKind; task?: string; state?: CardState }): Promise<ModelList>;
    /** The cards Hearthscale recommends of a kind for each Server's computer,
     *  best first and in every state, this computer's own Server first. A card
     *  a Server does not hold yet goes to `install` by its id. Empty where a
     *  Server has no answer. */
    recommended(kind: ModelKind): Promise<ModelCard[]>;
    /** The Hearthscale Servers this app may install on: this computer's
     *  first, then each paired one, with whether each serves now. */
    servers(): Promise<ModelServer[]>;
    /** A search of a Server's Discover: the public Hugging Face
     *  repositories of `task` that `search` matches, of the kinds the
     *  runtimes there run, as that Server answers it. It reads Hugging
     *  Face, with no token, so only inside a call a person's press
     *  started. */
    discover(server: string, search: HubSearch): Promise<HubRepository[]>;
    /** One public repository, `<owner>/<name>`, as a Server's Discover
     *  lists its files: the ones a runtime there runs whose model answers
     *  an app's requests, each with its size, its projector choices and
     *  the companion files it needs. Only inside a call a person's press
     *  started. */
    repository(server: string, repo: string): Promise<HubListing>;
    /** Asks the person to install a model on a Hearthscale Server, on a
     *  card at every level that names the model, its size and, for a
     *  Server on another computer, that Server, only inside a call a
     *  person's press started: a card a Server lists and does not hold, by
     *  its id, or a file of a Hugging Face repository on the Server it
     *  names, of the kind named. Answers the card the model installs as
     *  once the person allowed it, and null where they declined; a Server
     *  on another computer installs it once the person there approves
     *  too. Another install of the same target while one waits is
     *  refused. Once ready, the model becomes this app's model of its
     *  kind, where the app names the kind and has no model of it. */
    install(target: InstallTarget): Promise<string | null>;
    /** A model of a Server downloads, with what has arrived, or its
     *  download ended, with the state it left the card in. */
    on(event: 'download', fn: (download: ModelDownload) => void): () => void;
    /** This app's model of a kind changed: the person chose it, gave the
     *  kind back to the default, or a model installed for this app became
     *  it once ready; the choice as `list` answers it in `chosen`. */
    on(
      event: 'chosen',
      fn: (choice: { kind: ModelKind; chosen: EffectiveModel }) => void,
    ): () => void;
    /** The chat cards an app's sessions may run on: this app's, or
     *  another app's under the `sessions.create` grant. */
    for(app?: string): Promise<ModelListing[]>;
    /** The card an app runs a kind on, and where the choice came from, or
     *  the reason none can: this app's, or another app's under the
     *  `sessions.create` grant. */
    effective(kind: ModelKind, app?: string): Promise<EffectiveModel>;
    /** The languages the person speaks to this app, as short codes, as they
     *  chose them on its page; empty where they chose none. */
    languages(): Promise<string[]>;
    /** Opens a stream on the transcription card `model` names, or else on
     *  the app's transcription model, which runs on a Hearthscale Server:
     *  the sound written in goes out as text while it is spoken. Rejects
     *  when the model is not on a Server. `words` are names and terms the
     *  sound holds, which an engine that takes hints favours and the text of
     *  any other is corrected to. `aliases` names, for a term, what the model
     *  may write for it. With `pauses: false`, a pause ends no segment, and
     *  one segment runs until `end`. `translate` writes English on a model
     *  that translates, or not, over the setting the person saved on the
     *  model; any other model writes what it hears. `filterSilence` leaves
     *  out the sound that holds no voice. */
    listen(options?: {
      language?: string;
      model?: string;
      words?: string[];
      aliases?: Record<string, string[]>;
      pauses?: boolean;
      translate?: boolean;
      filterSilence?: boolean;
    }): Promise<Listening>;
  };
  /** With `sessions.create`: the projects of an app this one may start
   *  conversations in. */
  projects: {
    list(app?: string): Promise<ProjectListing[]>;
  };
  /** With `catalogue`: the bus. A search reads the catalogue, never
   *  asks, and answers the whole definition of each match; a call runs
   *  another app's offered tool or an attached connector's tool, with this
   *  app as the caller. A call made inside a tool body runs under that
   *  call, in its conversation and at its level, and ends with it; the
   *  signal cancels it earlier. A refused or failed call rejects with the
   *  words. */
  capabilities: {
    search(queries: string | string[], limit?: number): Promise<string>;
    call(
      name: string,
      input?: Record<string, unknown>,
      options?: { signal?: AbortSignal },
    ): Promise<CapabilityAnswer>;
  };
  /** With `readers`: a reader for a format the manifest declares under
   *  `formats`; the read tool hands it the file's bytes. */
  readers: {
    register(
      format: string,
      read: (bytes: Uint8Array, name: string) => Promise<string> | string,
    ): () => void;
  };
  /** With `jobs` in `uses`. */
  jobs: {
    /** One job on the card `model` names, or else on the card this app
     *  runs the kind on, with the input the card takes for the kind; its
     *  outputs are written into the folder `save` names, or else kept as
     *  assets. */
    submit(request: JobRequest): Promise<Job>;
    get(id: string): Promise<Job>;
    cancel(id: string): Promise<Job>;
    on(event: 'progress', fn: (job: Job) => void): () => void;
  };
  /** With `peers`: the rooms the app is in. The person opens or joins a
   *  room through a view of the app; a backend sends to the room's other
   *  members, hears their messages, and may leave. While the app is in a
   *  room, an event of it starts the backend when it is not up. */
  peers: {
    list(): Promise<Room[]>;
    /** Sends `data`, at most 64 KiB as JSON, to every other
     *  member; inside a tool body, the tool is declared outbound. */
    send(room: string, data: unknown): Promise<void>;
    leave(room: string): Promise<void>;
    on(
      event: 'message',
      fn: (message: { room: string; from: string; data: unknown }) => void,
    ): () => void;
    /** The app entered a room, or a member came to it or left it. */
    on(event: 'changed', fn: (room: Room) => void): () => void;
    /** The app is out of a room. */
    on(event: 'ended', fn: (room: string) => void): () => void;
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
 *  object alone. An object whose `content` is an array is read as content
 *  with its structured object, so a structured result that holds such a
 *  field answers `{ content: [], structured }`. A tool that declares
 *  `output` answers a structured object that matches it. */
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
}

export type * from './view.ts';
