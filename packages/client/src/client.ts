/**
 * The typed client of the session API: one method per route, and an event
 * iterator with the resync rule built in. A client is one attachment's
 * view of the daemon; registering the attachment is `register`, which the
 * desktop's main process calls with the bootstrap token.
 */
import type {
  AccountListing,
  AccountDirectory,
  AccountState,
  AppCallResult,
  AppCards,
  AppEnvironment,
  AppLeftover,
  AppRecord,
  AppServerInfo,
  AppSignIn,
  Ask,
  AskAnswer,
  AskPreviewRequest,
  Asset,
  AssetOpen,
  AttachedHello,
  AuthorityEntry,
  CapabilityEntry,
  CaptureChunk,
  CardState,
  CodingTool,
  CompactResult,
  CompletionDelta,
  CompletionRequest,
  ComposerTarget,
  ComputerReport,
  ConnectorConfig,
  ConnectorInfo,
  ConnectorLogin,
  Content,
  ContextChip,
  ConversationImport,
  IndexPlace,
  IndexPlaceAdd,
  IndexSearch,
  IndexSearchRequest,
  IndexStatus,
  IndexUnread,
  DbChange,
  DbParams,
  ControllerChange,
  DesktopContext,
  DevicePick,
  DevicePicked,
  MediaKeyPress,
  DeviceFire,
  DictationOpened,
  Entry,
  FileOpen,
  FileOpened,
  FileOpenRequest,
  FoundFiles,
  HandRequest,
  FsListing,
  FsRead,
  Grant,
  HarnessView,
  Hello,
  HostedView,
  HotkeyFire,
  HotkeyKeys,
  HubListing,
  HubRepository,
  HubSearch,
  InstallTarget,
  InUseFire,
  Job,
  JobRequest,
  LevelState,
  LinkOpen,
  ListenEvent,
  MarketListing,
  MarketRefresh,
  MemoryState,
  MentionGroup,
  ModelCatalog,
  ModelContextState,
  ModelInstalled,
  ModelKind,
  ModelCard,
  ModelApiLaunch,
  ModelApiState,
  ModelList,
  ModelServer,
  ModelSettings,
  ModelSettingsDocument,
  ModelsAnswer,
  NewDictation,
  NewProvider,
  OpenedFile,
  OverlayClosed,
  OverlayShown,
  PairedInstall,
  AppLanguages,
  PermissionLevel,
  PickedFiles,
  PlatformEvent,
  PrincipalRef,
  Priority,
  ProgramFire,
  ProjectRecord,
  ProviderPatch,
  ProviderSummary,
  ReaderClaim,
  Reasoning,
  RemoteServer,
  RemoteState,
  ReplyDraft,
  ResourceWrite,
  ResourceWriteResult,
  Right,
  Roles,
  Room,
  SecretSlot,
  SensorAnswer,
  SensorLogEntry,
  SensorsState,
  Session,
  SessionEvent,
  SystemState,
  SessionRoot,
  SettingValues,
  SettingsPatch,
  SkillDetail,
  SkillIndex,
  SkillRow,
  Structured,
  SurfaceAttachment,
  SurfaceResult,
  SystemFire,
  SystemOpen,
  TelemetryState,
  TerminalFrame,
  TerminalSnapshot,
  TriggerState,
  UserPart,
  VcsDiff,
  VcsDiffQuery,
  VcsFile,
  VcsFileQuery,
  VcsLog,
  VcsRefs,
  VcsRepo,
  ViewPolicy,
  ViewResourceRead,
  WarmRequest,
  WorkspaceReport,
} from '@hearthscale/contract';
import { mediaTypeOf } from '@hearthscale/contract/file-kinds';
import { checkAnswer, httpTransport, sseFrames, type Transport } from './transport.ts';

/** How long a dropped stream waits before it dials again, at most. */
const RECONNECT_MAX_MS = 30_000;

/** The data a window fires a trigger with, of the trigger's kind. */
type TriggerFireData = HotkeyFire | InUseFire | ProgramFire | DeviceFire | SystemFire;

export interface SessionPatch {
  title?: string;
  model?: string | null;
  reasoning?: Reasoning | null;
  /** The id of the index's place the agent's file_search reads in; null for
   *  every place the app may read. */
  place?: string | null;
  project?: string | null;
  pinned?: boolean;
  archived?: boolean;
  rank?: number;
}

export interface Client {
  hello(): Promise<AttachedHello>;
  detach(id: string): Promise<void>;
  /** The executor's answer to a surface command it was sent. */
  answerCommand(id: string, result: Omit<SurfaceResult, 'id'>): Promise<void>;
  authority(after?: number): Promise<AuthorityEntry[]>;
  shutdown(): Promise<void>;
  sessions: {
    create(body: {
      app: string;
      /** One of the app's named agents; the default when absent. */
      agent?: string;
      /** The project the session is filed in from the start. */
      project?: string;
      title?: string;
      message?: { parts: UserPart[] };
    }): Promise<Session>;
    /** A conversation another AI app kept, as a conversation of an app. */
    import(body: ConversationImport): Promise<Session>;
    list(options?: {
      app?: string;
      archived?: boolean;
      spawnedBy?: string | null;
    }): Promise<Session[]>;
    get(id: string): Promise<Session>;
    entries(id: string, options?: { path?: 'leaf' }): Promise<Entry[]>;
    /** The words of the reply the session's turn is writing, as far as the
     *  platform kept them; null while no reply is being written. */
    reply(id: string): Promise<ReplyDraft | null>;
    post(
      id: string,
      event: SessionEvent,
    ): Promise<{ started?: true; queued?: true; interrupted?: true }>;
    leaf(
      id: string,
      body: { to: string | null; expectedLeaf?: string | null },
    ): Promise<{ leaf: string | null }>;
    patch(id: string, body: SessionPatch): Promise<Session>;
    /** Stops one running program of the session. */
    stopCell(id: string, cell: number): Promise<void>;
    /** Stops one command of the session that runs in the background. */
    stopProcess(id: string, process: number): Promise<void>;
    delete(id: string): Promise<void>;
    deleteAll(app: string): Promise<number>;
    /** The prompt as the next turn will send it. */
    harness(id: string): Promise<HarnessView>;
    /** Attaches a folder the person picked to the session's roots. */
    attachRoot(id: string, path: string, mode: SessionRoot['mode']): Promise<Session>;
    /** The part a message names a file the person chose by: inside a
     *  read-write root of the session, that root and the path in it; else
     *  a root of its own for that one file, read and write. */
    attachFile(id: string, path: string): Promise<Extract<UserPart, { kind: 'file' }>>;
    /** Folds the history now; the fold or its failure arrives as an entry. */
    compact(id: string, focus?: string): Promise<CompactResult>;
    /** A new session that starts with a copy of the path to `leaf`, or
     *  to the current leaf. */
    fork(id: string, leaf?: string): Promise<Session>;
  };
  projects: {
    list(app?: string): Promise<ProjectRecord[]>;
    create(app: string, name: string): Promise<ProjectRecord>;
    patch(
      id: string,
      body: { name?: string; instructions?: string; rank?: number },
    ): Promise<ProjectRecord>;
    delete(id: string): Promise<void>;
  };
  memory: {
    get(): Promise<MemoryState>;
    setEnabled(enabled: boolean): Promise<void>;
    setUserWide(app: string, on: boolean): Promise<void>;
    read(app: string, scope: string, name: string): Promise<string>;
    write(app: string, scope: string, name: string, text: string): Promise<void>;
    delete(app: string, scope: string, name: string): Promise<void>;
    undo(app: string, scope: string, name: string): Promise<void>;
  };
  skills: {
    list(): Promise<SkillIndex>;
    /** Exactly the skills the target's agent carries. */
    of(target: ComposerTarget): Promise<SkillRow[]>;
    /** One skill with its whole text; `owner` is an app id or `user`. */
    get(owner: string, name: string): Promise<SkillDetail>;
    /** Switches one skill on or off. */
    setEnabled(owner: string, name: string, enabled: boolean): Promise<void>;
  };
  readers: {
    list(): Promise<ReaderClaim[]>;
    promote(app: string, extension: string): Promise<void>;
    demote(app: string, extension: string): Promise<void>;
  };
  accounts: {
    list(): Promise<AccountListing[]>;
    /** Attaches the account to an app; an OAuth account answers once the
     *  person has signed in for the app on a card. */
    attach(id: string, app: string): Promise<void>;
    /** Takes the account off an app; the answer is the words when the
     *  service did not confirm the revocation and may still hold the
     *  access, or null. */
    detach(id: string, app: string): Promise<string | null>;
    /** Removes the account from every app and forgets it, as `detach`
     *  answers. */
    remove(id: string): Promise<string | null>;
  };
  connectors: {
    list(): Promise<ConnectorInfo[]>;
    /** An http connector by configuration. */
    add(config: ConnectorConfig): Promise<ConnectorInfo>;
    /** A connector from a folder that holds its `app.json`. */
    addFolder(path: string): Promise<ConnectorInfo>;
    /** The secrets the connector's server names in `env`, each with
     *  whether this computer's keychain holds it. */
    secrets(id: string): Promise<SecretSlot[]>;
    /** Keeps values for secrets the server names, keyed by those names;
     *  the connector connects again with them. */
    setSecrets(id: string, values: Record<string, string>): Promise<SecretSlot[]>;
    /** Removes the connector and signs it out as `logout` does; the
     *  answer is the same words, or null. */
    remove(id: string): Promise<string | null>;
    attach(id: string, app: string): Promise<void>;
    detach(id: string, app: string): Promise<void>;
    /** Switches the connector off for an app it is attached to, or on
     *  again; the attachment stays either way. */
    setDisabled(id: string, app: string, disabled: boolean): Promise<void>;
    /** Puts the connector's tools in every request of the app's agent as
     *  its own, or leaves them to the tool search. */
    setLoaded(id: string, app: string, loaded: boolean): Promise<void>;
    setToolOn(id: string, name: string, on: boolean): Promise<void>;
    reconnect(id: string): Promise<void>;
    /** Raises the card over the tools the server added; the answer names them. */
    review(id: string): Promise<string[]>;
    disconnect(id: string): Promise<void>;
    /** Forgets the connector's token, revoked at the server where its
     *  issuer offers that; the answer is the words when the server did
     *  not confirm the revocation and may still hold the access. */
    logout(id: string): Promise<string | null>;
    /** Starts a sign-in. With a loopback redirect address the answer is
     *  the address to open; a server with the device grant answers a code
     *  and finishes on its own. */
    login(id: string, redirectUri?: string): Promise<ConnectorLogin>;
    /** The browser came back to the loopback listener with these query
     *  fields; the daemon redeems them. */
    finishLogin(
      loginId: string,
      callback: { code?: string; state?: string; iss?: string; error?: string },
    ): Promise<void>;
  };
  capabilities: {
    /** The catalogue as one app sees it. */
    list(app: string): Promise<CapabilityEntry[]>;
    /** A call outside any turn, with the app as the caller. */
    call(
      app: string,
      name: string,
      input: Record<string, unknown>,
    ): Promise<{ content: Content[]; structured?: Structured }>;
  };
  market: {
    list(): Promise<MarketListing>;
    refresh(): Promise<MarketRefresh>;
    /** Installs a listing, and the recommended ids the person ticked.
     *  `enable: false` lands a package on its enable card instead of
     *  enabling it: the accept of an agent's suggestion. */
    install(id: string, recommends?: string[], enable?: boolean): Promise<void>;
  };
  asks: {
    list(): Promise<Ask[]>;
    answer(id: string, answer: AskAnswer): Promise<void>;
    /** What the preview an open form names for one of its resources shows. */
    preview(id: string, request: AskPreviewRequest): Promise<AppCallResult>;
  };
  grants: {
    list(): Promise<Grant[]>;
    add(body: {
      principal: PrincipalRef;
      right: Right;
      subject: string;
      label?: string;
    }): Promise<Grant>;
    revoke(grant: Pick<Grant, 'principal' | 'right' | 'subject' | 'session'>): Promise<void>;
  };
  levels: {
    get(): Promise<LevelState>;
    set(app: string | undefined, level: PermissionLevel | null): Promise<LevelState>;
  };
  /** The triggers of the enabled apps: the ones a window registers,
   *  with each hotkey's keys in force, and the inbound addresses. */
  triggers: {
    list(): Promise<TriggerState[]>;
    /** A trigger the window registered, fired with the data of its kind;
     *  a tray item carries none. */
    fire(app: string, name: string, data?: TriggerFireData): Promise<void>;
    /** Sets the keys of a hotkey, or with null goes back to its declared
     *  keys. */
    setKeys(app: string, name: string, keys: string | null): Promise<void>;
  };
  notices: {
    /** A press of a notice's button that calls its app. */
    press(notice: string, button: number): Promise<void>;
  };
  /** The sensors and actions of the person's computers. */
  sensors: {
    get(): Promise<SensorsState>;
    log(): Promise<SensorLogEntry[]>;
    /** The one switch: on, every capture and watch ends and nothing new
     *  starts. */
    setStopped(stopped: boolean): Promise<SensorsState>;
    /** Reports this window's computer, which serves from now on. */
    report(computer: ComputerReport): Promise<SensorsState>;
    answer(request: string, answer: SensorAnswer): Promise<void>;
    chunk(capture: string, chunk: CaptureChunk): Promise<void>;
    /** A view over other programs this window showed closed, and why. */
    overlayClosed(overlay: string, closed: OverlayClosed): Promise<void>;
    /** A view over other programs this window holds came to show or went
     *  empty. */
    overlayShown(overlay: string, shown: OverlayShown): Promise<void>;
    context(context: DesktopContext): Promise<void>;
    controllers(change: ControllerChange): Promise<void>;
    system(state: SystemState): Promise<void>;
    mediaKey(press: MediaKeyPress): Promise<void>;
  };
  assets: {
    /** Uploads bytes into a session; the answer is the asset. */
    upload(session: string, name: string, mediaType: string, bytes: Uint8Array): Promise<Asset>;
    /** The bytes of an asset a reference keeps. */
    bytes(id: string, signal: AbortSignal): Promise<Uint8Array>;
    /** The vision model reads a picture of a session again. */
    describe(id: string, session: string): Promise<void>;
  };
  fs: {
    /** A folder's listing, for the window of an app. */
    list(path: string, app: string): Promise<FsListing>;
    /** The head of a file, for the window of an app. */
    read(path: string, app: string): Promise<FsRead>;
    /** A whole file's bytes, for a view of an app. */
    raw(path: string, app: string, signal: AbortSignal): Promise<Uint8Array>;
    /** Paths inside every folder the target reaches, and inside the
     *  folders that wait to be attached with its first message, best
     *  match first. */
    find(
      target: ComposerTarget,
      q: string,
      limit?: number,
      folders?: string[],
    ): Promise<FoundFiles>;
  };
  vcs: {
    repo(path: string, app: string): Promise<VcsRepo | null>;
    refs(root: string, app: string): Promise<VcsRefs>;
    /** The commits of the current branch that `base` does not hold. */
    log(root: string, base: string, app: string): Promise<VcsLog>;
    diff(query: VcsDiffQuery, app: string): Promise<VcsDiff>;
    file(query: VcsFileQuery, app: string): Promise<VcsFile>;
  };
  terminals: {
    /** A terminal for an app's window, or with no app one the window
     *  opens for the person itself. */
    open(body: {
      id: string;
      app?: string;
      cwd: string;
      cols: number;
      rows: number;
    }): Promise<TerminalSnapshot>;
    /** The snapshot, then the output, then the exit; ends when the signal aborts. */
    stream(id: string, signal: AbortSignal): AsyncIterable<TerminalFrame>;
    write(id: string, data: string): Promise<void>;
    resize(id: string, cols: number, rows: number): Promise<void>;
    close(id: string): Promise<void>;
  };
  models: {
    list(): Promise<ModelsAnswer>;
    /** The cards of a kind, a Hugging Face task and a state an app may run
     *  a request on or install, the usable ones unless another state is
     *  named, and the app's choice of the kind, or of each kind; a view's
     *  own app whatever it names. */
    cards(options: {
      app: string;
      kind?: ModelKind;
      task?: string;
      state?: CardState;
    }): Promise<ModelList>;
    /** This device's library as its Server holds it, every row in every state. */
    device(): Promise<ModelCatalog>;
    /** The cards Hearthscale recommends of a kind, best first, in every state. */
    recommended(kind: ModelKind): Promise<ModelCard[]>;
    /** This device's Server's usage data: its Share usage data switch, its
     *  id, its events not sent yet and the last ones sent, the daily
     *  report it sends next and every one it sent. */
    telemetry(): Promise<TelemetryState>;
    shareTelemetry(on: boolean): Promise<TelemetryState>;
    /** Tells this device's Server the installation id of this client,
     *  which its usage events then carry. */
    tellInstallation(installationId: string): Promise<void>;
    setRole(kind: ModelKind | 'utility', card: string | null): Promise<Roles>;
    setAppCard(
      app: string,
      kind: ModelKind,
      card: string | null,
    ): Promise<Record<string, AppCards>>;
    /** The languages the person speaks to an app. */
    appLanguages(app: string): Promise<AppLanguages>;
    setAppLanguages(app: string, languages: string[]): Promise<AppLanguages>;
    /** Starts a download on this device's Server; progress arrives on
     *  `model.residency` frames. */
    pull(card: string): Promise<void>;
    /** One model's settings on this device's Server. */
    deviceSettings(model: string): Promise<ModelSettingsDocument>;
    setDeviceSettings(model: string, settings: ModelSettings): Promise<ModelSettingsDocument>;
    /** The models this computer asked its paired Servers to install, as
     *  their plans stand; `installs.changed` frames say when one moves. */
    installs(): Promise<PairedInstall[]>;
    /** The Hearthscale Servers this computer names: its own first, then
     *  each paired one, with whether each serves now. */
    servers(): Promise<ModelServer[]>;
    managed(): Promise<ModelServer[]>;
    /** A search of a Server's Discover, as that Server answers it. */
    discover(server: string, search: HubSearch): Promise<HubRepository[]>;
    /** One repository, `<owner>/<name>`, as a Server's Discover lists its
     *  files. */
    repository(server: string, repo: string): Promise<HubListing>;
    /** Starts loading the model a composer's next turn runs on, with the
     *  context that turn asks for; the load arrives on `model.residency`
     *  frames. */
    warm(request: WarmRequest): Promise<void>;
    /** One completion: on the usable chat card named, else on the app's
     *  chat card, else on the chat role. */
    complete(
      request: CompletionRequest & { app?: string; priority?: Priority },
      signal: AbortSignal,
    ): AsyncIterable<CompletionDelta>;
  };
  dictations: {
    /** Opens a dictation on the app's transcription model. */
    open(body: NewDictation): Promise<DictationOpened>;
    /** A part of the sound: 16 kHz mono 16-bit PCM. */
    audio(id: string, pcm: Uint8Array): Promise<void>;
    /** Ends the sound; the last words and `done` follow on the events. */
    end(id: string): Promise<void>;
    /** What the dictation hears, until `done` or the signal aborts. */
    events(id: string, signal: AbortSignal): AsyncIterable<ListenEvent>;
    close(id: string): Promise<void>;
  };
  providers: {
    list(): Promise<ProviderSummary[]>;
    nearby(): Promise<RemoteServer[]>;
    create(body: NewProvider): Promise<ProviderSummary>;
    update(id: string, patch: ProviderPatch): Promise<ProviderSummary>;
    remove(id: string): Promise<void>;
    check(id: string): Promise<ProviderSummary>;
    /** Asks a Server that has not let this computer in to show its request
     *  again. */
    ask(id: string): Promise<void>;
  };
  jobs: {
    /** One job of an app on the card it names, else on the card the app
     *  runs the kind on; its outputs are assets, of the conversation it
     *  runs for where it names one. */
    submit(
      body: Omit<JobRequest, 'save'> & { app: string; session?: string; priority?: Priority },
    ): Promise<Job>;
    get(id: string): Promise<Job>;
    cancel(id: string): Promise<Job>;
  };
  /** The device's index of the places the person keeps. */
  index: {
    places(): Promise<IndexPlace[]>;
    /** Adds a folder by its absolute path, or the device. */
    add(place: IndexPlaceAdd): Promise<IndexPlace>;
    remove(id: string): Promise<void>;
    status(): Promise<IndexStatus>;
    /** The files of a place the index could not read, or read in part. */
    unread(id: string): Promise<IndexUnread[]>;
    /** Has the vision model read the pages with no text of a place, also
     *  those it tried before. */
    readPages(id: string): Promise<void>;
    search(request: IndexSearchRequest): Promise<IndexSearch>;
  };
  account: {
    state(): Promise<AccountState>;
    link(): Promise<{ linking: string }>;
    cancelLink(): Promise<void>;
    unlink(): Promise<void>;
    directory(): Promise<AccountDirectory>;
  };
  remote: {
    state(): Promise<RemoteState>;
    /** Turns on or off what lets paired computers control this one. */
    setOn(on: boolean): Promise<RemoteState>;
    unpair(endpointId: string): Promise<void>;
  };
  modelApi: {
    state(): Promise<ModelApiState>;
    /** Turns the model API on or off. */
    setOn(on: boolean): Promise<ModelApiState>;
    /** Replaces the token every request carries. */
    newToken(): Promise<ModelApiState>;
    /** The program and the arguments that start a coding tool on a model
     *  the model API serves. */
    launch(tool: CodingTool, model: string): Promise<ModelApiLaunch>;
  };
  apps: {
    list(): Promise<AppRecord[]>;
    get(id: string): Promise<AppRecord>;
    /** Enables an app with the consent facts its record offered, which its
     *  card showed; the platform refuses when the folder holds others. */
    enable(app: Pick<AppRecord, 'id' | 'offered'>): Promise<AppRecord>;
    disable(id: string): Promise<AppRecord>;
    /** Attaches a headless app to an app with an agent, or detaches it:
     *  its tools and its skills follow. */
    attach(id: string, app: string, attached: boolean): Promise<AppRecord>;
    /** Drops every grant of the app; it stays enabled. */
    revoke(id: string): Promise<void>;
    remove(id: string): Promise<void>;
    leftovers(): Promise<AppLeftover[]>;
    /** Deletes what an absent app left, its sign-ins revoked first as
     *  `logout` does; the answer is the words for each service that did
     *  not confirm it, or null. */
    removeLeftover(id: string): Promise<string | null>;
    /** Dev-links a built folder; the first link of a path raises a card. */
    dev(path: string): Promise<AppRecord>;
    environment(id: string): Promise<AppEnvironment>;
    /** The services the app is signed in to. */
    logins(id: string): Promise<AppSignIn[]>;
    /** The MCP servers the app's manifest names, with their states and
     *  the tools the app waits to take. */
    servers(id: string): Promise<AppServerInfo[]>;
    /** Signs the app in at each remote server that waits for a sign-in;
     *  answers once each card closed, whether every one signed in. */
    signInServers(id: string): Promise<boolean>;
    /** The app decides again on the tools its servers changed. */
    reviewServers(id: string): Promise<void>;
    /** The secrets the app's bundled MCP servers name in `env`, each with
     *  whether this computer's keychain holds it. */
    secrets(id: string): Promise<SecretSlot[]>;
    /** Keeps values for secrets the servers name, keyed by those names;
     *  the servers start again with them. */
    setSecrets(id: string, values: Record<string, string>): Promise<SecretSlot[]>;
    /** Forgets the app's tokens for one service, revoked there where its
     *  metadata names a revocation endpoint; the answer is the words when
     *  the service did not confirm the revocation and may still hold the
     *  access. */
    logout(id: string, issuer: string): Promise<string | null>;
    /** Starts an app's sign-in whose card this window drew: the card is
     *  answered, and the answer is the address the browser opens. */
    startLogin(loginId: string, redirectUri: string): Promise<string>;
    /** What the browser brought back to the loopback listener. */
    finishLogin(
      loginId: string,
      callback: { code?: string; state?: string; iss?: string; error?: string },
    ): Promise<void>;
    /** A file of the app's own package, such as a picture its manifest
     *  names, with its type by its extension. */
    file(id: string, name: string): Promise<{ bytes: Uint8Array; mediaType: string }>;
    /** Every setting's value: the person's where they set one, else the
     *  manifest's default. */
    settings(id: string): Promise<SettingValues>;
    /** Changes some settings, each checked against its schema, and tells
     *  the app; the answer is every value. One refused value refuses the
     *  whole change. */
    setSettings(id: string, set: SettingValues): Promise<SettingValues>;
    /** Runs the tool a button of the app's settings names. */
    settingsTool(id: string, tool: string): Promise<AppCallResult>;
    /** Asks the app's tool for the values a setting's picker offers, with no
     *  press. */
    settingOptions(id: string, setting: string): Promise<AppCallResult>;
    /** Asks the app's tool which of a search's models it recommends for a kind,
     *  with no press. */
    recommendedModels(
      id: string,
      kind: string,
      search: { languages: string[]; models: { repo: string; speech: unknown }[] },
    ): Promise<AppCallResult>;
    /** Runs the quick action at this place on the app's rail surface. */
    quickAction(id: string, index: number): Promise<AppCallResult>;
    /** The person's pick of a device for a request of the app's view, on
     *  a card at every level; answers once they pick or refuse. */
    pickDevice(id: string, pick: DevicePick): Promise<DevicePicked>;
    /** A model a view of the app asks to install after a press inside it,
     *  on a card at every level; answers the card the model installs as,
     *  or null once the person declines. */
    installModel(id: string, target: InstallTarget): Promise<ModelInstalled>;
  };
  views: {
    /** The view's document, for the host that frames it. */
    resource(app: string, view: string): Promise<string>;
    /** Registers a view this window hosts for one tool result of one
     *  session, or a view outside any conversation, named by its id, with
     *  the tool input it opens with; the answer is the instance the window names it by, the
     *  placements the view declares, its title, what it may reach, its
     *  app's settings when the app declares any, and whether a `ui://`
     *  view's server asks for the host's border. */
    instance(
      body:
        | { app: string; view: string; input?: Record<string, unknown> }
        | { app: string; view: string; session: string; call: string },
    ): Promise<HostedView>;
    /** Lets go of a view this window hosted, once its frame is gone; its
     *  chips stay. */
    release(instance: string): Promise<void>;
    /** What a view may reach, for the host that frames it. */
    policy(app: string, view: string): Promise<ViewPolicy>;
    /** One of the view's app's offered tools, for a hosted instance;
     *  `activation` is set when a click inside the view started it, with
     *  the label of the control the view reported. */
    call(
      instance: string,
      name: string,
      input: Record<string, unknown>,
      activation: { label?: string } | null,
    ): Promise<{ content: Content[]; structured?: Structured; isError: boolean }>;
    /** A resource a hosted view reads: an asset the owning session
     *  references, by `VIEW_ASSET_SCHEME`, or an address its source
     *  serves, with the request's `_meta`. */
    read(instance: string, uri: string, meta?: Record<string, unknown>): Promise<ViewResourceRead>;
    /** A hosted view's `openai/resources/write` of a file opened in its
     *  app. */
    write(instance: string, write: ResourceWrite): Promise<ResourceWriteResult>;
    /** A hosted view watches a file opened in its app, or stops; each
     *  change is `view.resource.updated`. */
    subscribe(instance: string, uri: string): Promise<void>;
    unsubscribe(instance: string, uri: string): Promise<void>;
    /** A hosted view's `ui/update-model-context`: its blocks become chips
     *  of this window, in place of the ones it pushed before, aimed at the
     *  view's `slot` when it names one; `activation` is whether a click
     *  inside the view started it. */
    context(
      instance: string,
      update: {
        content: object[];
        structuredContent?: Record<string, unknown>;
        slot?: string;
        activation: boolean;
      },
    ): Promise<{ updateId: string; state: ModelContextState | null }>;
    /** The chips this window holds, oldest first. */
    chips(): Promise<ContextChip[]>;
    /** The person removes one chip of this window. */
    removeChip(id: string): Promise<void>;
    /** A hosted view's `ui/message`: sent, the conversation it went to;
     *  not sent, the text for the composer. */
    message(
      instance: string,
      message: {
        content: object[];
        target?: 'active' | 'new';
        send?: boolean;
        /** Whether a click inside the view started it. */
        activation: boolean;
        /** For a view that fills a tab: the conversation of its app the
         *  message goes to, which the window shows in the view's slot. */
        session?: string;
        /** The id of that slot, whose aimed chips the message carries. */
        slot?: string;
      },
    ): Promise<{ session: string } | { draft: string }>;
    /** A hosted view's `hearthscale/ui/upload-file`: the asset its bytes
     *  became. */
    upload(
      instance: string,
      file: { name: string; mediaType: string; blob: Blob },
    ): Promise<{ asset: string }>;
  };
  mentions: {
    /** The composer's `@` list: the items of every app that offers a
     *  search, for the words typed after `@`, one group per app. */
    search(query: string): Promise<MentionGroup[]>;
  };
  workspace: {
    /** What this attachment's window shows in its tiles, whole; the
     *  platform keeps the last report until the attachment ends. */
    report(report: WorkspaceReport): Promise<void>;
  };
  /** The key-value store an app's backend shares, for a caller that acts
   *  as the app; a key that holds nothing reads as null. */
  store: {
    get(app: string, key: string): Promise<unknown>;
    set(app: string, key: string, value: unknown): Promise<void>;
    delete(app: string, key: string): Promise<void>;
  };
  /** The SQLite database an app's backend shares, for a caller that acts
   *  as the app: values as JSON, bytes as `{ $bytes: base64 }`. */
  db: {
    query(app: string, sql: string, params?: DbParams): Promise<Record<string, unknown>[]>;
    exec(app: string, sql: string, params?: DbParams): Promise<DbChange>;
    batch(app: string, statements: { sql: string; params?: DbParams }[]): Promise<DbChange[]>;
  };
  /** An app's rooms, for a caller that acts as the app or a window. */
  peers: {
    rooms(app: string): Promise<Room[]>;
    /** A new room of the app. */
    open(app: string): Promise<Room>;
    /** The room a ticket the person gave opens. */
    join(app: string, ticket: string): Promise<Room>;
    send(app: string, room: string, data: unknown): Promise<void>;
    leave(app: string, room: string): Promise<void>;
  };
  opens: {
    /** The view surface that opens a file by its absolute path on the
     *  platform's machine, with the file as that view receives it; or no
     *  app. */
    open(request: FileOpenRequest): Promise<FileOpen>;
    /** The surface a `hearthscale://open` link opens, and the address it
     *  opens it on. */
    link(url: string): Promise<LinkOpen>;
    /** The files the person picked for an app, as files opened in it. */
    picked(body: PickedFiles): Promise<OpenedFile[]>;
    /** Checks a file or a folder the window opens in the system's own
     *  program; refused in words for a path in the deny-read set. */
    system(body: SystemOpen): Promise<void>;
    /** What a view's hand-off would open, with nothing handed yet. */
    check(request: HandRequest): Promise<FileOpened>;
    /** A view hands another app a file or an asset its own app holds: the
     *  view surface that opens it, and the file as that view receives it. */
    hand(request: HandRequest): Promise<FileOpened>;
    /** The person opens an asset, under the name the window shows it by, in
     *  an app whose view opens its kind. */
    asset(body: AssetOpen): Promise<FileOpened>;
  };
  /**
   * The event stream from `after`, following the daemon across drops. A
   * `resync` frame is yielded and the stream reopened from the cursor, so
   * the consumer re-reads state on it; a durable entry moves the cursor.
   * The iterator ends only when the signal aborts.
   */
  events(after: number, signal: AbortSignal): AsyncIterable<PlatformEvent>;
}

/** Every byte of a streamed answer. */
async function readAll(body: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  return new Uint8Array(await new Response(body).arrayBuffer());
}

/** A client over one transport. */
export function connect(
  connection: { url: string; token: string } | { transport: Transport },
): Client {
  const transport =
    'transport' in connection
      ? connection.transport
      : httpTransport(connection.url, connection.token);
  const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const answer = await transport.request(method, path, body);
    checkAnswer(answer, path);
    return answer.body as T;
  };
  /** A call whose answer carries nothing the caller reads. */
  const act = async (method: string, path: string, body?: unknown): Promise<void> => {
    await call(method, path, body);
  };
  const query = (params: Record<string, string | boolean | number | null | undefined>): string => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined) continue;
      search.set(key, value === null ? '' : String(value));
    }
    const text = search.toString();
    return text ? `?${text}` : '';
  };
  return {
    hello: () => call('GET', '/hello'),
    detach: (id) => act('DELETE', `/surfaces/${id}`),
    answerCommand: (id, result) => act('POST', `/surfaces/commands/${id}`, result),
    authority: (after = 0) => call('GET', `/authority?after=${after}`),
    shutdown: () => act('POST', '/shutdown'),
    sessions: {
      create: (body) => call('POST', '/sessions', body),
      import: (body) => call('POST', '/sessions/import', body),
      list: (options = {}) =>
        call(
          'GET',
          `/sessions${query({ app: options.app, archived: options.archived, spawnedBy: options.spawnedBy })}`,
        ),
      get: (id) => call('GET', `/sessions/${id}`),
      entries: async (id, options = {}) => {
        const path = `/sessions/${id}/entries${query({ path: options.path })}`;
        const answer = await transport.request('GET', path);
        checkAnswer(answer, path);
        return answer.text
          .split('\n')
          .filter((line) => line.trim())
          .map((line) => JSON.parse(line) as Entry);
      },
      reply: (id) => call('GET', `/sessions/${id}/reply`),
      post: (id, event) => call('POST', `/sessions/${id}/events`, event),
      leaf: (id, body) => call('POST', `/sessions/${id}/leaf`, body),
      patch: (id, body) => call('PATCH', `/sessions/${id}`, body),
      stopCell: (id, cell) => act('POST', `/sessions/${id}/cells/${cell}/stop`),
      stopProcess: (id, process) => act('POST', `/sessions/${id}/processes/${process}/stop`),
      delete: (id) => act('DELETE', `/sessions/${id}`),
      deleteAll: async (app) =>
        (await call<{ deleted: number }>('DELETE', `/sessions?app=${encodeURIComponent(app)}`))
          .deleted,
      harness: (id) => call('GET', `/sessions/${id}/harness`),
      attachRoot: (id, path, mode) => call('POST', `/sessions/${id}/roots`, { path, mode }),
      attachFile: (id, path) => call('POST', `/sessions/${id}/files`, { path }),
      compact: (id, focus) => call('POST', `/sessions/${id}/compact`, focus ? { focus } : {}),
      fork: (id, leaf) => call('POST', `/sessions/${id}/fork`, leaf ? { leaf } : {}),
    },
    projects: {
      list: (app) => call('GET', `/projects${query({ app })}`),
      create: (app, name) => call('POST', '/projects', { app, name }),
      patch: (id, body) => call('PATCH', `/projects/${id}`, body),
      delete: (id) => act('DELETE', `/projects/${id}`),
    },
    memory: {
      get: () => call('GET', '/memory'),
      setEnabled: (enabled) => act('PUT', '/memory', { enabled }),
      setUserWide: (app, on) => act('PUT', '/memory', { userWide: { app, on } }),
      read: async (app, scope, name) =>
        (await call<{ text: string }>('GET', `/memory/${app}/${scope}/file${query({ name })}`))
          .text,
      write: (app, scope, name, text) => act('PUT', `/memory/${app}/${scope}/file`, { name, text }),
      delete: (app, scope, name) => act('DELETE', `/memory/${app}/${scope}/file${query({ name })}`),
      undo: (app, scope, name) => act('POST', `/memory/${app}/${scope}/undo`, { name }),
    },
    skills: {
      list: () => call('GET', '/skills'),
      of: (target) => call('GET', `/skills${query(target)}`),
      get: (owner, name) =>
        call('GET', `/skills/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`),
      setEnabled: (owner, name, enabled) =>
        act('PATCH', `/skills/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`, {
          enabled,
        }),
    },
    readers: {
      list: () => call('GET', '/readers'),
      promote: (app, extension) => act('POST', '/readers/promote', { app, extension }),
      demote: (app, extension) => act('POST', '/readers/demote', { app, extension }),
    },
    accounts: {
      list: () => call('GET', '/accounts'),
      attach: (id, app) => act('POST', `/accounts/${id}/attach`, { app }),
      detach: async (id, app) =>
        (await call<{ unrevoked?: string }>('POST', `/accounts/${id}/detach`, { app })).unrevoked ??
        null,
      remove: async (id) =>
        (await call<{ unrevoked?: string }>('DELETE', `/accounts/${id}`)).unrevoked ?? null,
    },
    connectors: {
      list: () => call('GET', '/connectors'),
      add: (config) => call('POST', '/connectors', { config }),
      addFolder: (path) => call('POST', '/connectors/folder', { path }),
      secrets: (id) => call('GET', `/connectors/${id}/secrets`),
      setSecrets: (id, values) => call('PUT', `/connectors/${id}/secrets`, { secrets: values }),
      remove: async (id) =>
        (await call<{ unrevoked?: string }>('DELETE', `/connectors/${id}`)).unrevoked ?? null,
      attach: (id, app) => act('POST', `/connectors/${id}/attach`, { app }),
      detach: (id, app) => act('POST', `/connectors/${id}/detach`, { app }),
      setDisabled: (id, app, disabled) =>
        act('PATCH', `/connectors/${id}/attach`, { app, disabled }),
      setLoaded: (id, app, loaded) => act('PATCH', `/connectors/${id}/attach`, { app, loaded }),
      setToolOn: (id, name, on) =>
        act('POST', `/connectors/${id}/tools/${encodeURIComponent(name)}`, { on }),
      reconnect: (id) => act('POST', `/connectors/${id}/reconnect`),
      review: async (id) =>
        (await call<{ pending: string[] }>('POST', `/connectors/${id}/review`)).pending,
      disconnect: (id) => act('POST', `/connectors/${id}/disconnect`),
      logout: async (id) =>
        (await call<{ unrevoked?: string }>('POST', `/connectors/${id}/logout`)).unrevoked ?? null,
      login: (id, redirectUri) =>
        call('POST', `/connectors/${id}/login`, redirectUri ? { redirectUri } : {}),
      finishLogin: (loginId, callback) =>
        act('POST', `/connectors/login/${loginId}/callback`, callback),
    },
    capabilities: {
      list: (app) => call('GET', `/capabilities${query({ app })}`),
      call: (app, name, input) =>
        call('POST', `/capabilities/${encodeURIComponent(app)}/${encodeURIComponent(name)}/call`, {
          input,
        }),
    },
    market: {
      list: () => call('GET', '/market'),
      refresh: () => call('POST', '/market/refresh'),
      install: (id, recommends, enable) =>
        act('POST', `/market/install/${id}`, {
          ...(recommends && { recommends }),
          ...(enable === false && { enable }),
        }),
    },
    asks: {
      list: () => call('GET', '/asks'),
      answer: (id, answer) => act('POST', `/asks/${id}`, answer),
      preview: (id, request) => call('POST', `/asks/${id}/previews`, request),
    },
    grants: {
      list: () => call('GET', '/grants'),
      add: (body) => call('POST', '/grants', body),
      revoke: (grant) => act('POST', '/grants/revoke', grant),
    },
    levels: {
      get: () => call('GET', '/levels'),
      set: (app, level) => call('PUT', '/levels', { ...(app && { app }), level }),
    },
    triggers: {
      list: () => call('GET', '/triggers'),
      fire: (app, name, data) => act('POST', `/triggers/${app}/${name}`, data),
      setKeys: (app, name, keys) =>
        act('PUT', `/triggers/${app}/${name}/keys`, { keys } satisfies HotkeyKeys),
    },
    notices: {
      press: (notice, button) => act('POST', `/notices/${notice}/buttons/${button}`),
    },
    sensors: {
      get: () => call('GET', '/sensors'),
      log: () => call('GET', '/sensors/log'),
      setStopped: (stopped) => call('PUT', '/sensors/stopped', { stopped }),
      report: (computer) => call('PUT', '/sensors/computer', computer),
      answer: (request, answer) => act('POST', `/sensors/requests/${request}`, answer),
      chunk: (capture, chunk) => act('POST', `/sensors/captures/${capture}`, chunk),
      overlayClosed: (overlay, closed) =>
        act('POST', `/sensors/overlays/${overlay}/closed`, closed),
      overlayShown: (overlay, shown) => act('POST', `/sensors/overlays/${overlay}/shown`, shown),
      context: (context) => act('POST', '/sensors/context', context),
      controllers: (change) => act('POST', '/sensors/controllers', change),
      system: (state) => act('POST', '/sensors/system', state),
      mediaKey: (press) => act('POST', '/sensors/media-keys', press),
    },
    assets: {
      upload: async (session, name, mediaType, bytes) => {
        const path = `/assets${query({ session, name })}`;
        const answer = await transport.upload(
          path,
          new Blob([bytes as Uint8Array<ArrayBuffer>]),
          mediaType,
        );
        checkAnswer(answer, path);
        return answer.body as Asset;
      },
      bytes: async (id, signal) =>
        readAll(await transport.stream('GET', `/assets/${id}`, undefined, signal)),
      describe: (id, session) => act('POST', `/assets/${id}/describe`, { session }),
    },
    fs: {
      list: (path, app) => call('GET', `/fs/list${query({ path, app })}`),
      read: (path, app) => call('GET', `/fs/read${query({ path, app })}`),
      raw: async (path, app, signal) =>
        readAll(await transport.stream('GET', `/fs/raw${query({ path, app })}`, undefined, signal)),
      find: (target, q, limit, folders = []) => {
        const search = new URLSearchParams(query({ ...target, q, limit }).slice(1));
        for (const folder of folders) search.append('folder', folder);
        return call('GET', `/fs/find?${search.toString()}`);
      },
    },
    vcs: {
      repo: (path, app) => call('GET', `/vcs/repo${query({ path, app })}`),
      refs: (root, app) => call('GET', `/vcs/refs${query({ root, app })}`),
      log: (root, base, app) => call('GET', `/vcs/log${query({ root, base, app })}`),
      diff: (q, app) => {
        const search = new URLSearchParams({ root: q.root, scope: q.scope, app });
        if (q.base) search.set('base', q.base);
        if (q.commit) search.set('commit', q.commit);
        for (const path of q.paths ?? []) search.append('paths', path);
        return call('GET', `/vcs/diff?${search.toString()}`);
      },
      file: (q, app) =>
        call(
          'GET',
          `/vcs/file${query({ root: q.root, scope: q.scope, commit: q.commit, path: q.path, app })}`,
        ),
    },
    terminals: {
      open: (body) => call('POST', '/terminals', body),
      stream: async function* (id, signal) {
        const body = await transport.stream('GET', `/terminals/${id}/stream`, undefined, signal);
        yield* sseFrames<TerminalFrame>(body, signal);
      },
      write: (id, data) => act('POST', `/terminals/${id}/write`, { data }),
      resize: (id, cols, rows) => act('POST', `/terminals/${id}/resize`, { cols, rows }),
      close: (id) => act('DELETE', `/terminals/${id}`),
    },
    models: {
      list: () => call('GET', '/models'),
      cards: (options) => call('GET', `/models/cards${query(options)}`),
      device: () => call('GET', '/models/device'),
      telemetry: () => call('GET', '/models/telemetry'),
      shareTelemetry: (on) => call('PUT', '/models/telemetry/sharing', { on }),
      tellInstallation: (installationId) =>
        act('PUT', '/models/telemetry/installation', { installationId }),
      setRole: (kind, card) => call('PUT', `/models/roles/${kind}`, { card }),
      setAppCard: (app, kind, card) => call('PUT', `/models/apps/${app}/${kind}`, { card }),
      appLanguages: (app) => call('GET', `/models/apps/${app}/languages`),
      setAppLanguages: (app, languages) =>
        call('PUT', `/models/apps/${app}/languages`, { languages }),
      pull: (card) => act('POST', '/models/pull', { card }),
      deviceSettings: (model) => call('GET', `/models/device/${model}/settings`),
      setDeviceSettings: (model, settings) =>
        call('PUT', `/models/device/${model}/settings`, settings),
      installs: () => call('GET', '/models/installs'),
      recommended: (kind) => call('GET', `/models/recommended/${encodeURIComponent(kind)}`),
      servers: () => call('GET', '/models/servers'),
      managed: () => call('GET', '/models/servers/managed'),
      discover: (server, search) =>
        call(
          'GET',
          `/models/servers/${encodeURIComponent(server)}/discover${query({
            task: search.task,
            search: search.search,
            sort: search.sort,
            language: search.language,
          })}`,
        ),
      repository: (server, repo) =>
        call(
          'GET',
          `/models/servers/${encodeURIComponent(server)}/discover/${repo
            .split('/')
            .map(encodeURIComponent)
            .join('/')}`,
        ),
      warm: (request) => act('POST', '/models/warm', request),
      complete: async function* (request, signal) {
        const body = await transport.stream('POST', '/models/complete', request, signal);
        yield* sseFrames<CompletionDelta>(body, signal);
      },
    },
    dictations: {
      open: (body) => call('POST', '/models/dictations', body),
      audio: async (id, pcm) => {
        const path = `/models/dictations/${id}/audio`;
        const sound = new Blob([pcm as Uint8Array<ArrayBuffer>]);
        checkAnswer(await transport.upload(path, sound, 'application/octet-stream'), path);
      },
      end: (id) => act('POST', `/models/dictations/${id}/end`),
      events: async function* (id, signal) {
        const body = await transport.stream(
          'GET',
          `/models/dictations/${id}/events`,
          undefined,
          signal,
        );
        yield* sseFrames<ListenEvent>(body, signal);
      },
      close: (id) => act('DELETE', `/models/dictations/${id}`),
    },
    providers: {
      list: () => call('GET', '/models/providers'),
      nearby: () => call('GET', '/models/providers/nearby'),
      create: (body) => call('POST', '/models/providers', body),
      update: (id, patch) => call('PATCH', `/models/providers/${id}`, patch),
      remove: (id) => act('DELETE', `/models/providers/${id}`),
      check: (id) => call('POST', `/models/providers/${id}/check`),
      ask: (id) => act('POST', `/models/providers/${id}/ask`),
    },
    jobs: {
      submit: (body) => call('POST', '/models/jobs', body),
      get: (id) => call('GET', `/models/jobs/${id}`),
      cancel: (id) => call('POST', `/models/jobs/${id}/cancel`),
    },
    index: {
      places: () => call('GET', '/index/places'),
      add: (place) => call('POST', '/index/places', place),
      remove: (id) => act('DELETE', `/index/places/${encodeURIComponent(id)}`),
      status: () => call('GET', '/index/status'),
      unread: (id) => call('GET', `/index/places/${encodeURIComponent(id)}/unread`),
      readPages: (id) => act('POST', `/index/places/${encodeURIComponent(id)}/pages`),
      search: (request) => call('POST', '/index/search', request),
    },
    account: {
      state: () => call('GET', '/account'),
      link: () => call('POST', '/account/link'),
      cancelLink: () => act('DELETE', '/account/link'),
      unlink: () => act('POST', '/account/unlink'),
      directory: () => call('GET', '/account/directory'),
    },
    remote: {
      state: () => call('GET', '/remote'),
      setOn: (on) => call('PUT', '/remote', { on }),
      unpair: (endpointId) => act('DELETE', `/remote/paired/${endpointId}`),
    },
    modelApi: {
      state: () => call('GET', '/model-api'),
      setOn: (on) => call('PUT', '/model-api', { on }),
      newToken: () => call('POST', '/model-api/token'),
      launch: (tool, model) => call('GET', `/model-api/launch${query({ tool, model })}`),
    },
    apps: {
      list: () => call('GET', '/apps'),
      get: (id) => call('GET', `/apps/${id}`),
      enable: (app) => call('POST', `/apps/${app.id}/enable`, { facts: app.offered }),
      disable: (id) => call('POST', `/apps/${id}/disable`),
      attach: (id, app, attached) => call('PATCH', `/apps/${id}/attach`, { app, attached }),
      revoke: (id) => act('POST', `/apps/${id}/revoke`),
      remove: (id) => act('DELETE', `/apps/${id}`),
      leftovers: () => call('GET', '/apps/leftover'),
      removeLeftover: async (id) =>
        (await call<{ unrevoked?: string }>('DELETE', `/apps/leftover/${id}`)).unrevoked ?? null,
      dev: (path) => call('POST', '/apps/dev', { path }),
      environment: (id) => call('GET', `/apps/${id}/environment`),
      logins: (id) => call('GET', `/apps/${id}/logins`),
      servers: (id) => call('GET', `/apps/${id}/servers`),
      signInServers: async (id) =>
        (await call<{ signedIn: boolean }>('POST', `/apps/${id}/servers/login`)).signedIn,
      reviewServers: (id) => act('POST', `/apps/${id}/servers/review`),
      secrets: (id) => call('GET', `/apps/${id}/secrets`),
      setSecrets: (id, values) => call('PUT', `/apps/${id}/secrets`, { secrets: values }),
      logout: async (id, issuer) =>
        (await call<{ unrevoked?: string }>('POST', `/apps/${id}/logout`, { issuer })).unrevoked ??
        null,
      startLogin: async (loginId, redirectUri) =>
        (
          await call<{ authorizationUrl: string }>('POST', `/apps/login/${loginId}/start`, {
            redirectUri,
          })
        ).authorizationUrl,
      finishLogin: (loginId, callback) => act('POST', `/apps/login/${loginId}/callback`, callback),
      file: async (id, name) => {
        const path = `/apps/${id}/ui/${name.split('/').map(encodeURIComponent).join('/')}`;
        const body = await transport.stream('GET', path, undefined, new AbortController().signal);
        return { bytes: await readAll(body), mediaType: mediaTypeOf(name) };
      },
      settings: (id) => call('GET', `/apps/${id}/settings`),
      setSettings: (id, set) =>
        call('PATCH', `/apps/${id}/settings`, { set } satisfies SettingsPatch),
      settingsTool: (id, tool) =>
        call('POST', `/apps/${id}/settings/tools/${encodeURIComponent(tool)}`),
      settingOptions: (id, setting) =>
        call('GET', `/apps/${id}/settings/options/${encodeURIComponent(setting)}`),
      recommendedModels: (id, kind, search) =>
        call('POST', `/apps/${id}/models/${encodeURIComponent(kind)}/recommended`, search),
      quickAction: (id, index) => call('POST', `/apps/${id}/quick-actions/${index}`),
      pickDevice: (id, pick) => call('POST', `/apps/${id}/devices/pick`, pick),
      installModel: (id, target) => call('POST', `/apps/${id}/models/install`, { target }),
    },
    views: {
      resource: async (app, view) => {
        const path = `/views/${app}/${encodeURIComponent(view)}`;
        const answer = await transport.request('GET', path);
        checkAnswer(answer, path);
        return answer.text;
      },
      instance: (body) => call('POST', '/views/instances', body),
      release: (instance) => act('DELETE', `/views/instances/${encodeURIComponent(instance)}`),
      policy: (app, view) =>
        call('GET', `/views/policy/${encodeURIComponent(app)}/${encodeURIComponent(view)}`),
      call: (instance, name, input, activation) =>
        call('POST', '/views/calls', { instance, name, input, activation }),
      read: (instance, uri, meta) =>
        call('POST', '/views/resources/read', { instance, uri, ...(meta && { meta }) }),
      write: (instance, write) => call('POST', '/views/resources/write', { instance, ...write }),
      subscribe: (instance, uri) => act('POST', '/views/resources/subscribe', { instance, uri }),
      unsubscribe: (instance, uri) =>
        act('POST', '/views/resources/unsubscribe', { instance, uri }),
      context: (instance, update) => call('POST', '/views/context', { instance, ...update }),
      chips: () => call('GET', '/views/context'),
      removeChip: (id) => act('DELETE', `/views/context/${encodeURIComponent(id)}`),
      message: (instance, message) => call('POST', '/views/messages', { instance, ...message }),
      upload: async (instance, file) => {
        const path = `/views/assets${query({ instance, name: file.name })}`;
        const answer = await transport.upload(path, file.blob, file.mediaType);
        checkAnswer(answer, path);
        return answer.body as { asset: string };
      },
    },
    mentions: {
      search: (query) => call('GET', `/mentions?q=${encodeURIComponent(query)}`),
    },
    workspace: {
      report: (report) => act('PUT', '/workspace', report),
    },
    store: {
      get: async (app, key) =>
        (await call<{ value: unknown }>('GET', `/apps/${app}/store/${encodeURIComponent(key)}`))
          .value,
      set: (app, key, value) =>
        act('PUT', `/apps/${app}/store/${encodeURIComponent(key)}`, { value }),
      delete: (app, key) => act('DELETE', `/apps/${app}/store/${encodeURIComponent(key)}`),
    },
    db: {
      query: async (app, sql, params) =>
        (
          await call<{ rows: Record<string, unknown>[] }>('POST', `/apps/${app}/db/query`, {
            sql,
            params,
          })
        ).rows,
      exec: (app, sql, params) => call('POST', `/apps/${app}/db/exec`, { sql, params }),
      batch: async (app, statements) =>
        (await call<{ results: DbChange[] }>('POST', `/apps/${app}/db/batch`, { statements }))
          .results,
    },
    peers: {
      rooms: (app) => call('GET', `/apps/${app}/rooms`),
      open: (app) => call('POST', `/apps/${app}/rooms`, {}),
      join: (app, ticket) => call('POST', `/apps/${app}/rooms`, { ticket }),
      send: (app, room, data) =>
        act('POST', `/apps/${app}/rooms/${encodeURIComponent(room)}/messages`, { data }),
      leave: (app, room) => act('DELETE', `/apps/${app}/rooms/${encodeURIComponent(room)}`),
    },
    opens: {
      open: (request) => call('POST', '/opens', request),
      link: (url) => call('POST', '/opens/link', { url }),
      picked: (body) => call('POST', '/opens/picked', body),
      system: (body) => act('POST', '/opens/system', body),
      check: (request) => call('POST', '/opens/hand/check', request),
      hand: (request) => call('POST', '/opens/hand', request),
      asset: (body) => call('POST', '/opens/asset', body),
    },
    events: (after, signal) => follow(transport, after, signal),
  };
}

/** The stream with the resync rule: reopen from the cursor after a drop
 *  with exponential backoff, move the cursor on every durable entry, and
 *  hand a `resync` frame to the consumer once a reopened stream is live,
 *  because the transient frames of the gap are gone. */
async function* follow(
  transport: Transport,
  after: number,
  signal: AbortSignal,
): AsyncGenerator<PlatformEvent> {
  let cursor = after;
  let attempt = 0;
  let dropped = false;
  while (!signal.aborted) {
    // A stream the daemon ended with its own `resync` frame has told the
    // consumer already; any other end is a drop.
    let told = false;
    try {
      const body = await transport.stream('GET', `/events?after=${cursor}`, undefined, signal);
      if (signal.aborted) {
        void body.cancel().catch(() => {});
        return;
      }
      if (dropped) {
        dropped = false;
        yield { type: 'resync' };
      }
      for await (const event of sseFrames<PlatformEvent>(body, signal)) {
        attempt = 0;
        if (event.type === 'entry') cursor = Math.max(cursor, event.entry.seq);
        yield event;
        if (event.type === 'resync') {
          told = true;
          break;
        }
      }
    } catch {
      if (signal.aborted) return;
      attempt += 1;
    }
    if (signal.aborted) return;
    dropped = !told;
    const wait =
      Math.min(RECONNECT_MAX_MS, 500 * 2 ** Math.min(attempt, 6)) * (0.5 + Math.random());
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', done);
        resolve();
      };
      const timer = setTimeout(done, wait);
      signal.addEventListener('abort', done, { once: true });
    });
  }
}

/** The HMAC-SHA256 of a nonce keyed by the bootstrap token, as hex. */
async function proofOf(nonce: string, token: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(token),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(nonce));
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** `GET /hello` before any token; a client whose api differs stops here. */
export async function hello(url: string, signal?: AbortSignal): Promise<Hello> {
  const res = await fetch(`${url}/hello`, { ...(signal && { signal }) });
  if (!res.ok) throw new Error(`${url}/hello answered HTTP ${res.status}`);
  return (await res.json()) as Hello;
}

/**
 * Registers one attachment with the bootstrap token after verifying the
 * daemon's identity: `/hello` must answer the HMAC of the client's nonce,
 * so a port reused by another process gets nothing.
 */
export async function register(
  url: string,
  bootstrapToken: string,
  options: { commands: boolean },
): Promise<{ surface: SurfaceAttachment; token: string; hello: Hello }> {
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const res = await fetch(`${url}/hello?nonce=${nonce}`);
  if (!res.ok) throw new Error(`${url}/hello answered HTTP ${res.status}`);
  const answer = (await res.json()) as Hello;
  if (answer.proof !== (await proofOf(nonce, bootstrapToken))) {
    throw new Error(`the daemon on ${url} did not prove the bootstrap token`);
  }
  const registered = await fetch(`${url}/surfaces`, {
    method: 'POST',
    headers: { authorization: `Bearer ${bootstrapToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ commands: options.commands }),
  });
  if (!registered.ok)
    throw new Error(`registering an attachment answered HTTP ${registered.status}`);
  return {
    ...((await registered.json()) as { surface: SurfaceAttachment; token: string }),
    hello: answer,
  };
}
