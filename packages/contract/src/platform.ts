/**
 * The platform half of the contract, generated from the Rust types of
 * the `contract` crate by `npm run contract` in `apps/platform/scripts`.
 * Do not edit: change the Rust types and run the command again.
 */
import type {
  CatalogModelState,
  DownloadProgressBytes,
  HubSort,
  JobSpec,
  MemoryPlan,
  ModelIdentity,
  PlanState,
  Reasoning,
  SpeechFacts,
} from './control.ts';

/**
 * One line of a session log: the body its `type` names, and the envelope
 * every entry shares. Tree entries carry `parent`; the others are out of
 * the tree and apply to the whole session.
 */
export type Entry = {
  seq: number;
  id: string;
  at: string;
  session: string;
  by: PrincipalRef;
  origin: Origin;
} & (
  | {
      app: string;
      appVersion: string;
      agent: string;
      authoritySession: string;
      project?: string;
      forkedFrom?: ForkPoint;
      spawnedBy?: SpawnPoint;
      startedBy?: PrincipalRef;
      type: 'session.created';
    }
  | {
      title: string;
      type: 'session.title';
    }
  | {
      turn: string;
      result: Structured;
      type: 'session.result';
    }
  | {
      type: 'session.closed';
    }
  | {
      project: string | null;
      pinned: boolean;
      archived: boolean;
      rank: number;
      type: 'session.filing';
    }
  | {
      model?: string | null;
      reasoning?: Reasoning | null;
      /**
       * The id of the index's place the agent's `file_search` reads in; with
       * none it reads every place the app may read.
       */
      place?: string | null;
      type: 'session.settings';
    }
  | {
      to: string | null;
      type: 'session.leaf';
    }
  | {
      attached: SessionRoot[];
      type: 'session.roots';
    }
  | {
      level: PermissionLevel;
      type: 'session.level';
    }
  | {
      turn: string;
      model: string;
      provider: string;
      location: ModelLocation;
      revision: string;
      /**
       * The turn block the message that started the turn carries for
       * the model in this and every later request; none when nothing it
       * tells changed since the turns before.
       */
      block?: TurnBlock;
      /**
       * A hash of the apps the window showed and of their tools, when the
       * block named them.
       */
      shown?: string;
      /**
       * The context window, in tokens, the turn planned its first
       * request with.
       */
      window?: number;
      type: 'turn.started';
    }
  | {
      turn: string;
      stopReason: StopReason;
      type: 'turn.finished';
    }
  | {
      parent: string | null;
      parts: UserPart[];
      type: 'user.message';
    }
  | {
      parent: string | null;
      turn: string;
      parts: AgentPart[];
      toolCalls?: ToolCall[];
      usage?: Usage;
      stop: AgentStop;
      model: string;
      provider: string;
      error?: string;
      /**
       * Milliseconds from the request to the first streamed fragment of
       * the reply: text, reasoning or a call.
       */
      firstTokenMs?: number;
      /**
       * The attempts of the round thrown away before this reply, oldest
       * first.
       */
      retries?: Retry[];
      /**
       * The streamed calls that named no tool, left out of `toolCalls`.
       */
      dropped?: number;
      type: 'agent.message';
    }
  | {
      callId: string;
      turn: string;
      /**
       * The call this one runs under; absent for a call of the turn.
       */
      under?: string;
      /**
       * The name as the model wrote it.
       */
      name: string;
      /**
       * The arguments as the model wrote them: JSON-encoded, or the
       * markup of a call written in the words of the reply.
       */
      arguments: string;
      context: CallContext;
      pin?: string;
      /**
       * Absent for a core tool, and for a name that named no tool.
       */
      label?: CallLabel;
      /**
       * How the call runs, where the model wrote it out of form.
       */
      repaired?: Repaired;
      type: 'call.prepared';
    }
  | {
      callId: string;
      turn: string;
      under?: string;
      executor: Executor;
      type: 'call.dispatched';
    }
  | {
      /**
       * The tree parent; a call under another call has none and stays
       * out of the tree.
       */
      parent?: string | null;
      turn: string;
      callId: string;
      under?: string;
      content: Content[];
      structured?: Structured;
      /**
       * Values for the view that renders the result; they never reach a
       * model.
       */
      meta?: {
        [k: string]: unknown;
      };
      isError: boolean;
      outcome: ToolOutcome;
      /**
       * The provider's view that renders the result, as its manifest
       * declares it for the tool.
       */
      view?: ViewRef;
      /**
       * The paths the call changed, and the ones it read.
       */
      wrote?: string[];
      read?: string[];
      /**
       * The model tokens the body spent through `models.complete`.
       */
      usage?: Usage;
      type: 'tool.result';
    }
  | {
      turn: string;
      callId: string;
      decision: Decision;
      decidedBy: DecisionBy;
      review?: ReviewRecord;
      ask?: string;
      grant?: Grant;
      reason?: string;
      type: 'consent.decision';
    }
  | {
      cell: number;
      callId: string;
      turn: string;
      type: 'cell.started';
    }
  | {
      cell: number;
      callId: string;
      outcome: CellOutcome;
      /**
       * Why a program failed, in words.
       */
      error?: string;
      /**
       * The tail of the program's output.
       */
      output: string;
      type: 'cell.ended';
    }
  | {
      process: number;
      callId: string;
      turn: string;
      command: string;
      pid: number;
      startedAt: string;
      type: 'process.started';
    }
  | {
      process: number;
      callId: string;
      outcome: ProcessOutcome;
      /**
       * The exit code of a command that exited.
       */
      code?: number;
      /**
       * Why a command was stopped, in words.
       */
      reason?: string;
      /**
       * The tail of the command's output.
       */
      output: string;
      type: 'process.ended';
    }
  | {
      ask: Ask;
      type: 'ask.opened';
    }
  | {
      ask: string;
      outcome: AskOutcome;
      answeredBy?: PrincipalRef;
      option?: string;
      allow?: boolean;
      grant?: Grant;
      /**
       * The person's own words, answering a question.
       */
      text?: string;
      type: 'ask.closed';
    }
  | {
      parent: string | null;
      app: string;
      kind: string;
      data: unknown;
      /**
       * Text the model sees for the entry; absent, it is display only.
       */
      context?: string;
      type: 'app.entry';
    }
  | {
      asset: string;
      model: string | null;
      /**
       * The name the model that read the picture shows under.
       */
      label?: string;
      text?: string;
      reason?: DescriptionFailure;
      usage?: Usage;
      type: 'asset.described';
    }
  | {
      watermark: string;
      rounds: number;
      type: 'compaction.cleared';
    }
  | {
      callId: string;
      chars: number;
      type: 'compaction.clipped';
    }
  | {
      tailStart: string;
      summary: string;
      sections: {
        [k: string]: string;
      };
      kept: string[];
      tokensBefore: number;
      tokensAfter: number;
      model: string;
      provider: string;
      location: ModelLocation;
      usage?: Usage;
      type: 'compaction.folded';
    }
  | {
      reason: string;
      model: string;
      type: 'compaction.failed';
    }
  | {
      parent: string | null;
      turn: string;
      what: BudgetWhat;
      type: 'budget.reached';
    }
  | {
      parent: string | null;
      turn: string;
      calls: string[];
      type: 'repair.interrupted';
    }
);
/**
 * Who acts. A surface is one attachment of a client; an app is a package;
 * a view is an app's view hosted by another app; the core is the daemon
 * itself, which appears only as the author of entries it writes.
 */
export type PrincipalRef =
  | {
      id: string;
      kind: 'surface';
    }
  | {
      id: string;
      kind: 'app';
    }
  | {
      id: string;
      host: string;
      kind: 'view';
    }
  | {
      kind: 'core';
    };
/**
 * Where a message or a call came from: the person, the person while a
 * turn ran, an app's backend, an agent, a view, a window's own act
 * outside any conversation, or the platform's own words to the agent.
 */
export type Origin = 'user' | 'steer' | 'app' | 'agent' | 'view' | 'surface' | 'core';
export type MountMode = 'read' | 'read-write';
export type RootKind = 'home' | 'workspace' | 'project' | 'memory' | 'skill' | 'folder' | 'file';
/**
 * `manual` is Supervised, `auto` is Auto, `skip` is Full access and
 * `bypass` is Bypass all permissions, which only an app's own level
 * holds.
 */
export type PermissionLevel = 'manual' | 'auto' | 'skip' | 'bypass';
export type ModelLocation = 'local' | 'lan' | 'cloud';
export type StopReason =
  | (
      | 'end_turn'
      | 'length'
      | 'budget'
      | 'cancelled'
      | 'error'
      | 'refused'
      | 'app_disabled'
      | 'app_update'
      | 'interrupted'
    )
  | 'no_result'
  | 'repeated';
/**
 * A part of a user message.
 */
export type UserPart =
  | {
      text: string;
      kind: 'text';
    }
  | {
      asset: string;
      name: string;
      mediaType: string;
      kind: 'asset';
    }
  | {
      root: string;
      path: string;
      kind: 'file';
    }
  | {
      name: string;
      kind: 'skill';
    }
  | {
      app: string;
      item: MentionItem;
      kind: 'mention';
    }
  | {
      app: string;
      title?: string;
      content: Content;
      kind: 'context';
    };
/**
 * What a tool result carries: a closed union, never a bare string. A
 * result's one structured value travels beside its content.
 */
export type Content =
  | {
      text: string;
      kind: 'text';
    }
  | {
      asset: string;
      mediaType: string;
      name?: string;
      kind: 'asset';
    }
  | {
      uri: string;
      name?: string;
      kind: 'resource_link';
    };
/**
 * A part of an agent message.
 */
export type AgentPart =
  | {
      text: string;
      /**
       * The words came as the model's reasoning, and stand as its
       * answer because the reply held no other words and no call.
       */
      reasoning?: true;
      kind: 'text';
    }
  | {
      text: string;
      kind: 'reasoning';
    };
export type AgentStop =
  'end_turn' | 'tool_calls' | 'length' | 'cancelled' | 'error' | 'refused' | 'interrupted';
/**
 * Why an attempt was sent again: its reply held no words and no call, the
 * provider failed in a way that passes before any token, the request did
 * not fit the runtime's window, or, and the attempt sent again carried a
 * reminder, the reply announced a step and made no call, or it stated
 * figures that nothing it was given holds and no program ran in the turn.
 */
export type RetryReason = 'empty' | 'transient' | 'overflow' | 'announced' | 'figures';
/**
 * A transcript mark an app's manifest names for a tool.
 */
export type ChatIconRole =
  | 'back'
  | 'brain'
  | 'camera'
  | 'check'
  | 'chevron-down'
  | 'alert'
  | 'clock'
  | 'code'
  | 'eye'
  | 'globe'
  | 'hammer'
  | 'image'
  | 'keyboard'
  | 'click'
  | 'scroll'
  | 'search'
  | 'pen'
  | 'terminal'
  | 'x'
  | 'compact'
  | 'agent'
  | 'lightbulb'
  | 'music'
  | 'speech'
  | 'transcript'
  | 'connector'
  | 'question'
  | 'view';
export type SourceKind = 'app' | 'connector';
export type ToolOutcome = 'completed' | 'failed' | 'cancelled' | 'skipped' | 'unknown';
export type Decision = 'run' | 'refused';
/**
 * Who or what let a call run, or refused it. A call whose arguments name
 * no path the tool takes is refused by its path, in words that say how to
 * name one.
 */
export type DecisionBy =
  'level' | 'silent' | 'grant' | 'fence' | 'judge' | 'review' | 'person' | 'floor' | 'path';
export type Risk = 'low' | 'high' | 'too_destructive';
export type Authorisation = 'explicitly_no' | 'neutral' | 'explicitly_yes';
/**
 * The rights a grant may hold; a closed list.
 */
export type Right =
  | (
      | 'fs.read'
      | 'fs.write'
      | 'net.host'
      | 'connector'
      | 'capability'
      | 'sessions.create'
      | 'terminal'
      | 'reader'
    )
  | 'account'
  | 'device';
/**
 * How a program ended: at its end, with an error or a limit, stopped, or
 * lost with a daemon that did not stop cleanly.
 */
export type CellOutcome = 'finished' | 'failed' | 'stopped' | 'lost';
/**
 * How a background command ended: it exited, it was stopped, or it was
 * lost with a daemon that did not stop cleanly.
 */
export type ProcessOutcome = 'exited' | 'stopped' | 'lost';
/**
 * What a card asks about. One `tool` kind covers a core tool, an app's
 * own tool, a connector tool and another app's capability; an app's own
 * question is `app:<id>/<kind>`.
 */
export type AskKind = CoreAskKind | AppAskKind;
/**
 * What a card asks about, besides an app's own question.
 */
export type CoreAskKind =
  | (
      | 'tool'
      | 'root'
      | 'connector.tools'
      | 'connector.login'
      | 'app.login'
      | 'terminal'
      | 'app.dev'
      | 'sandbox.violation'
    )
  | 'pair'
  | 'question'
  | 'elicitation'
  | 'net.host'
  | 'account'
  | 'model.install'
  | 'device';
/**
 * An app's own question kind, `app:<id>/<kind>`.
 */
export type AppAskKind = `app:${string}`;
export type PathShape = 'folder' | 'file';
/**
 * A family of devices a view picks from, as the person's pick names it.
 */
export type DeviceFamily = 'hid' | 'usb' | 'serial' | 'bluetooth';
export type GrantScope = 'session' | 'always';
export type AskOutcome = 'answered' | 'expired' | 'closed' | 'covered';
/**
 * Why an image has no description in place of one.
 */
export type DescriptionFailure = 'over_budget' | 'vision_model_absent' | 'engine_failed';
export type BudgetWhat = 'tokens' | 'rounds';
/**
 * One line of `<data>/authority.jsonl`: an act with the answering
 * principal.
 */
export type AuthorityEntry = {
  seq: number;
  at: string;
  by: PrincipalRef;
} & (
  | {
      id: string;
      commands: boolean;
      peer?: string;
      type: 'surface.registered';
    }
  | {
      id: string;
      reason: DetachReason;
      type: 'surface.detached';
    }
  | {
      kind: TokenKind;
      app?: string;
      type: 'token.minted';
    }
  | {
      app: string;
      type: 'app.enabled';
    }
  | {
      app: string;
      type: 'app.disabled';
    }
  | {
      app: string;
      type: 'app.revoked';
    }
  | {
      app: string;
      type: 'app.removed';
    }
  | {
      app: string;
      path: string;
      type: 'app.dev-linked';
    }
  | {
      endpointId: string;
      name: string;
      type: 'computer.paired';
    }
  | {
      endpointId: string;
      type: 'computer.unpaired';
    }
  | {
      grant: Grant;
      type: 'grant.added';
    }
  | {
      grant: Grant;
      type: 'grant.revoked';
    }
  | {
      grant: Grant;
      reason: string;
      type: 'grant.ended';
    }
  | {
      app?: string;
      level: PermissionLevel | null;
      label: string;
      type: 'level.set';
    }
  | {
      ask: string;
      kind: AskKind;
      option: string;
      allow: boolean;
      type: 'ask.answered';
    }
  | {
      app: string;
      terminal: string;
      line: string;
      allowed: boolean;
      type: 'terminal.line';
    }
  | {
      session: string;
      path: string;
      type: 'root.attached';
    }
  | {
      enabled: boolean;
      type: 'memory.switched';
    }
  | {
      app: string;
      on: boolean;
      type: 'memory.userWide';
    }
  | {
      connector: string;
      type: 'connector.installed';
    }
  | {
      connector: string;
      type: 'connector.removed';
    }
  | {
      headless: string;
      app: string;
      type: 'headless.attached';
    }
  | {
      headless: string;
      app: string;
      type: 'headless.detached';
    }
  | {
      connector: string;
      app: string;
      type: 'connector.attached';
    }
  | {
      connector: string;
      app: string;
      type: 'connector.detached';
    }
  | {
      connector: string;
      app: string;
      accepted: string[];
      type: 'connector.tools';
    }
  | {
      connector: string;
      tool: string;
      type: 'connector.tool-off';
    }
  | {
      app: string;
      server: string;
      accepted: string[];
      type: 'server.tools';
    }
  | {
      connector: string;
      issuer: string;
      type: 'connector.login';
    }
  | {
      connector: string;
      type: 'connector.logout';
    }
  | {
      app: string;
      issuer: string;
      type: 'app.login';
    }
  | {
      app: string;
      issuer: string;
      type: 'app.logout';
    }
  | {
      api: string;
      endpointId: string;
      label: string;
      type: 'account.linked';
    }
  | {
      api: string;
      type: 'account.unlinked';
    }
);
/**
 * Why an attachment ended: its stream closed and the grace ran out, it
 * detached itself, or the daemon closed.
 */
export type DetachReason = ('closed' | 'detached' | 'restart') | 'unpaired';
export type TokenKind = 'bootstrap' | 'view';
/**
 * What one fenced try showed: the target was blocked, it was reachable,
 * or it was not tried because it is not reachable outside the fence
 * either.
 */
export type FenceTry = 'blocked' | 'reachable' | 'untested';
/**
 * Whether the program the daemon runs on started inside the fence.
 */
export type NodeTry = 'ran' | 'failed' | 'untested';
export type EnvironmentKind = 'process' | 'vm';
/**
 * One frame of `GET /events`. The frames of the model registry and its
 * jobs are the registry's own `ModelEvent`.
 */
export type PlatformEvent =
  | {
      entry: Entry;
      type: 'entry';
    }
  | {
      command: SurfaceCommand;
      to: string;
      type: 'surface.command';
    }
  | {
      request: SensorRequest;
      to: string;
      type: 'sensors.request';
    }
  | {
      type: 'sensors.changed';
    }
  | {
      session: string;
      turn: string;
      partId: string;
      delta: string;
      reasoning?: true;
      type: 'text.delta';
    }
  | {
      session: string;
      turn: string;
      processed: number;
      total: number;
      type: 'prompt.progress';
    }
  | {
      session: string;
      type: 'session.changed';
    }
  | {
      id: string;
      type: 'session.deleted';
    }
  | {
      id: string;
      state: AppState;
      available: boolean;
      reason?: string;
      type: 'app.changed';
    }
  | {
      app: string;
      name: string;
      session?: string;
      data: unknown;
      type: 'app.event';
    }
  | {
      app: string;
      notice?: string;
      title: string;
      body: string;
      session?: string;
      open?: NoticeOpen;
      buttons?: NoticeButton[];
      type: 'notify';
    }
  | {
      session: string;
      callId: string;
      output: string;
      type: 'run.output';
    }
  | {
      type: 'grant.changed';
    }
  | {
      seq: number;
      type: 'authority.appended';
    }
  | {
      type: 'level.changed';
    }
  | {
      type: 'project.changed';
    }
  | {
      type: 'reader.changed';
    }
  | {
      connector: string;
      type: 'connector.changed';
    }
  | {
      type: 'accounts.changed';
    }
  | {
      type: 'account.changed';
    }
  | {
      login: string;
      type: 'login.ended';
    }
  | {
      id: string;
      phase: InstallPhase;
      error?: string;
      type: 'market.install';
    }
  | {
      session: string;
      turn: string;
      entry: string;
      name: string;
      type: 'suggestion';
    }
  | {
      app: string;
      path: string;
      type: 'root.changed';
    }
  | {
      type: 'ask.changed';
    }
  | {
      type: 'remote.changed';
    }
  | {
      attachment: string;
      workspace: WorkspaceReport;
      type: 'workspace.changed';
    }
  | {
      to: string;
      open: WorkspaceOpen;
      type: 'workspace.open';
    }
  | {
      to: string;
      instance: string;
      state: ModelContextState | null;
      type: 'view.context';
    }
  | {
      to: string;
      instance: string;
      type: 'view.ended';
    }
  | {
      to: string;
      instance: string;
      uri: string;
      type: 'view.resource.updated';
    }
  | {
      app: string;
      values: SettingValues;
      type: 'settings.changed';
    }
  | {
      type: 'triggers.changed';
    }
  | {
      type: 'index.changed';
    }
  | {
      room: Room;
      type: 'peers.changed';
    }
  | {
      app: string;
      room: string;
      type: 'peers.ended';
    }
  | {
      app: string;
      room: string;
      from: string;
      data: unknown;
      type: 'peers.message';
    }
  | {
      type: 'resync';
    }
  | ModelEvent;
/**
 * The tab commands a tool body may send to the session's executor
 * surface. A command drives the page of the app's first surface, in the
 * manifest's order, placed in the rail or a tab: a `web` surface's own
 * page, or the web page of a view's tab. `navigate` loads an address in
 * the session's tab, opening it when the session has none, hidden for a
 * view's tab; `evaluate` runs a script and answers its value; `click`
 * presses the left button at a point of the page's viewport, in its CSS
 * pixels; `type` types text into the element with focus; `press` presses
 * a key or a combination such as `Control+a`, but none that pastes, since
 * a page may not read the clipboard; `screenshot` answers the page as an
 * asset; `show` puts the tab in front of the person; `close` ends it. The
 * page receives `click`, `type` and `press` as the person's own input,
 * which its scripts cannot tell apart from a person's.
 */
export type SurfaceOp =
  'navigate' | 'evaluate' | 'click' | 'type' | 'press' | 'screenshot' | 'show' | 'close';
/**
 * What a request asks of the computer that serves the sensors.
 */
export type SensorOp =
  | ('capture.stop' | 'context.read' | 'unwatch' | 'type' | 'paste' | 'keys' | 'overlay.hide')
  | 'capture.start'
  | 'capture.devices'
  | 'controllers.list'
  | 'system.read'
  | 'watch'
  | 'around'
  | 'copy'
  | 'overlay.show'
  | 'overlay.view'
  | 'overlay.close'
  | 'rumble'
  | 'front'
  | 'cancel';
/**
 * Where an app stands in the catalogue.
 */
export type AppState = 'found' | 'needs-review' | 'enabled' | 'disabled' | 'quarantined' | 'error';
/**
 * How far a catalogue install has got.
 */
export type InstallPhase = 'downloading' | 'verifying' | 'unpacking' | 'installed' | 'failed';
/**
 * One setting's value.
 */
export type SettingValue = string | number | boolean | string[];
/**
 * The events the model registry and the jobs emit, as the event stream
 * carries them.
 */
export type ModelEvent =
  | {
      provider: string;
      type: 'provider.changed';
    }
  | {
      provider: string;
      type: 'installs.changed';
    }
  | {
      job: Job;
      type: 'job.progress';
    }
  | {
      model: string;
      /**
       * Where one model of a Server stands, from absent to resident: the
       * inference contract's `CatalogModelState`.
       */
      state: CatalogModelState;
      /**
       * How much of a download has arrived: the inference contract's
       * `DownloadProgressBytes`.
       */
      progress?: DownloadProgressBytes;
      /**
       * How much of the load is done, 0 to 1, while `loading` and the
       * Server reports it.
       */
      load?: number;
      /**
       * Why the load has not started, while it waits for memory that
       * busy models hold.
       */
      waiting?: string;
      type: 'model.residency';
    }
  | {
      download: ModelDownload;
      type: 'model.download';
    }
  | {
      app: string;
      kind: ModelKind;
      chosen: EffectiveModel;
      type: 'model.chosen';
    }
  | {
      type: 'model-api.changed';
    };
/**
 * What a model card answers on, and what a job runs: a role word of
 *         the runtimes, such as chat, embedding, image or transcription.
 */
export type ModelKind = string;
/**
 * How soon a Hearthscale Server runs a completion or a job: `interactive`
 * for work a person waits on (a conversation's turn, a press or a key
 * inside a view, a tool call such work started), before the `batch` work
 * an app does on its own. The platform decides it; no caller names it.
 */
export type Priority = 'interactive' | 'batch';
export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
export type CardState = ('ready' | 'absent' | 'unavailable') | 'downloading';
/**
 * The card a request runs on, or the reason in words that none can.
 */
export type EffectiveModel =
  | {
      card: string;
      source: ModelSource;
    }
  | {
      card: null;
      reason: string;
    };
/**
 * Where a chosen card comes from: the session's own model, the card the
 * person gave the app, the role of its kind, or, where none of them names
 * one, the recommendation: an agent author's, else a Server's for its
 * computer, else the first card its computer holds with room to spare. A
 * utility role that names no card takes the chat choice under this last
 * source.
 */
export type ModelSource = 'session' | 'app' | 'role' | 'recommended';
/**
 * Every error body is `{ error, message }`; the codes are a closed list.
 */
export type ErrorCode =
  | 'unauthorized'
  | 'scope'
  | 'not-found'
  | 'invalid'
  | 'busy'
  | 'unavailable'
  | 'refused'
  | 'storage.full'
  | 'stale-leaf'
  | 'turn-running'
  | 'call.settled'
  | 'terminal.bound'
  | 'capability.denied';
export type AssetOwnerKind = 'app' | 'session';
export type SessionStatus = 'idle' | 'running' | 'requires_action' | 'terminated';
/**
 * One picture for both colour schemes, or one per scheme.
 */
export type Schemed = ServedPicture | SchemePair;
/**
 * A picture the platform lets out of the package beside its page:
 * `icon.svg`, `icon.png` or a path under `assets/`.
 */
export type ServedPicture = string;
/**
 * What an app is for: one to three per listing, from this list and no
 * other.
 */
export type Category =
  | 'chat'
  | 'writing'
  | 'coding'
  | 'research'
  | 'notes'
  | 'productivity'
  | 'communication'
  | 'data'
  | 'finance'
  | 'design'
  | 'audio'
  | 'video'
  | 'games'
  | 'education'
  | 'health'
  | 'lifestyle'
  | 'automation'
  | 'utilities';
/**
 * What a listing discloses about money, never a price: nothing is paid,
 * something behind it is, or the whole of it is.
 */
export type PaymentKind = 'free' | 'optional' | 'paid';
/**
 * An entry of `environment.network`.
 */
export type NetworkEntry = string;
/**
 * An entry of `environment.listen`: a port no system service holds.
 */
export type ListenPort = number;
export type Lifetime = 'service';
/**
 * A relative path inside the package, forward slashes, never leaving it.
 */
export type PackagePath = string;
/**
 * The well-known roots an agent may name; a project adds `project` on its
 * own.
 */
export type AgentRoot = 'home' | 'workspace' | 'memory';
/**
 * Who may call a tool, as MCP Apps names them: `model`, the agents;
 * `app`, the app's own views; and `person`, a call that a person's press
 * or key in any app's view or in a window started, through apps' own code
 * with no agent deciding a call on its way, such as a tool that sends,
 * answers, pays or deletes.
 */
export type ToolVisibility = 'model' | 'app' | 'person';
/**
 * How an account proves itself: an OAuth sign-in, or fields the person
 * fills in, a password or a key among them.
 */
export type AccountKind = 'oauth' | 'fields';
/**
 * What a field of an account holds: words, a secret the keychain keeps,
 * a server as `host[:port]`, or an address whose host the account
 * reaches.
 */
export type AccountFieldKind = 'text' | 'secret' | 'host' | 'url';
/**
 * An event that starts the app's backend. The person's desktop client
 * fires a hotkey, a tray item, a device in use, a program, a device and
 * a system event; the platform fires a time, a folder and another app's
 * event.
 */
export type TriggerDeclaration =
  | {
      name: string;
      keys?: string;
      hold?: boolean;
      armed?: boolean;
      kind: 'hotkey';
    }
  | {
      name: string;
      title: string;
      kind: 'tray';
    }
  | {
      name: string;
      kind: 'inbound';
    }
  | {
      name: string;
      kind: 'time';
    }
  | {
      name: string;
      kind: 'folder';
    }
  | {
      name: string;
      /**
       * @minItems 1
       */
      devices: InUseDevice[];
      kind: 'device-in-use';
    }
  | {
      name: string;
      /**
       * @minItems 1
       */
      programs?: ProgramName[];
      /**
       * @minItems 1
       */
      events: ProgramEvent[];
      kind: 'program';
    }
  | {
      name: string;
      /**
       * @minItems 1
       */
      filters: DeviceFilter[];
      kind: 'device';
    }
  | {
      name: string;
      /**
       * @minItems 1
       */
      events: SystemEvent[];
      idleSeconds?: number;
      kind: 'system';
    }
  | {
      name: string;
      app: string;
      event: string;
      kind: 'event';
    };
/**
 * A device another program uses.
 */
export type InUseDevice = 'microphone' | 'camera';
/**
 * The file name of a program a program trigger names.
 */
export type ProgramName = string;
/**
 * What a program does: it starts, it ends, or its window comes to the
 * front.
 */
export type ProgramEvent = 'start' | 'end' | 'front';
/**
 * An event of the computer: `idle`, no input for `idleSeconds`;
 * `active`, input again after it; `power`, a move between mains power
 * and the battery; `network`, going online or offline.
 */
export type SystemEvent =
  'idle' | 'active' | 'lock' | 'unlock' | 'sleep' | 'wake' | 'power' | 'network';
/**
 * The namespaces `uses` may name: the backend's channel namespaces, the
 * view extensions, and `files.open`. A backend and a view reach `store`,
 * `events`, `models`, `jobs` and `peers` alike, each only when its app
 * names it here. An agent's core tools need no namespace here.
 */
export type Uses =
  | (
      | 'sessions'
      | 'sessions.create'
      | 'secrets'
      | 'notifications'
      | 'readers'
      | 'roots'
      | 'exec'
      | 'catalogue'
      | 'surface'
      | 'store'
      | 'db'
      | 'events'
      | 'models'
      | 'jobs'
      | 'terminals'
      | 'files.open'
      | 'surfaces.open'
      | 'peers'
      | 'index'
      | 'capture.microphone'
      | 'capture.system-sound'
      | 'capture.program-sound'
      | 'capture.screen'
      | 'capture.window'
      | 'capture.camera'
      | 'desktop.context'
      | 'desktop.actions'
    )
  | 'net.ask'
  | 'desktop.around'
  | 'desktop.overlay'
  | 'input.controller'
  | 'system.state';
/**
 * The model an introduction card downloads on this computer's Server: a
 * file of a Hugging Face repository, or the best model of a kind.
 */
export type OnboardingDownload = HubFile | BestModel;
/**
 * What a surface is: `view`, an MCP Apps document in a sandboxed frame,
 * which may reserve slots for the chat the shell draws for the app's own
 * agent; `web`, a web page on the app's own partition.
 */
export type SurfaceDeclaration =
  | {
      id: string;
      title: string;
      /**
       * The mark of the surface's tab and launcher row; absent, they show
       * the app's icon.
       */
      icon?: Schemed;
      /**
       * @minItems 1
       */
      placements: Placement[];
      /**
       * @minItems 1
       */
      quickActions?: QuickAction[];
      /**
       * The view's document: a file in the package, or a `ui://` resource
       * of one of the app's MCP servers.
       */
      entry: string;
      /**
       * The tool the host calls when the surface opens, with `{}`, or with
       * the `FileInput` of the file it opens; its result is the view's first
       * tool result. Absent, the view receives the tool input alone.
       */
      tool?: string;
      /**
       * The file extensions the view opens, in a tab, in place of the
       * system's own app; with `https:` and `http:`, the web addresses of
       * those schemes, each as the web page of a new tab of the view, which
       * makes the app one the person may pick as their browser.
       *
       * @minItems 1
       */
      opens?: Opened[];
      /**
       * What the view shows at an address. A file a turn changed opens in
       * the one usable app whose view shows its change when the working
       * tree of its repository holds one, and in the one whose view shows
       * files when it does not; the window first gives that app read
       * access to the repository or the file's folder.
       *
       * @minItems 1
       */
      shows?: Shown[];
      kind: 'view';
    }
  | {
      id: string;
      title: string;
      /**
       * The mark of the surface's tab and launcher row; absent, they show
       * the app's icon.
       */
      icon?: Schemed;
      /**
       * @minItems 1
       */
      placements: Placement[];
      /**
       * @minItems 1
       */
      quickActions?: QuickAction[];
      /**
       * The page the surface opens on: an `https:` address, or `http:` on
       * this machine, whose host `environment.network` covers.
       */
      entry: string;
      /**
       * Local storage the page finds at each load: on the origin of
       * `entry`, each key holds its value before the page's own scripts
       * run, so a setting the site keeps there, such as its theme, is the
       * app's.
       */
      storage?: {
        [k: string]: string;
      };
      kind: 'web';
    };
/**
 * Where a surface appears: `rail` gives the app its rail button, which
 * opens the surface in the focused tile; `tab` lists it in the launcher as
 * a tab of a tile; `inline` draws it in a transcript, under the result of
 * each of the app's tools whose `view` names it; `modal` draws it over a
 * tile of its app when a view of the app opens it with
 * `hearthscale/ui/open-modal`; `overlay` draws it over the person's other
 * programs, in a window of its own that never takes the focus, when the
 * app's backend shows it with `ctx.overlay.view`; `popover` draws it at
 * the tray icon, whose menu opens it, until it loses the focus.
 */
export type Placement = 'rail' | 'tab' | 'inline' | 'modal' | 'overlay' | 'popover';
/**
 * What a view surface opens: a file extension, or a scheme of web
 * addresses.
 */
export type Opened = string;
/**
 * What a view surface shows at an address the window opens it on,
 * `/?path=<absolute path>` with the path percent-encoded: `file`, a file
 * of this machine in its folder; `change`, a file's change in the working
 * tree of its git repository.
 */
export type Shown = 'file' | 'change';
/**
 * The literal `object`, the type of a settings schema.
 */
export type ObjectType = 'object';
/**
 * One setting as a JSON Schema property.
 */
export type SettingDeclaration =
  | {
      /**
       * The setting's label.
       */
      title: string;
      /**
       * The tooltip of the setting's row.
       */
      description?: string;
      /**
       * The value the platform holds until the person changes it.
       */
      default: boolean;
      type: 'boolean';
    }
  | {
      /**
       * The setting's label.
       */
      title: string;
      /**
       * The tooltip of the setting's row.
       */
      description?: string;
      /**
       * @minItems 1
       */
      enum?: string[];
      minLength?: number;
      maxLength?: number;
      pattern?: string;
      /**
       * The tool that lists the values to pick from, for a list only the
       * computer knows, such as its microphones. It is called with `{}` and
       * answers `{ options: [{ value, label }] }`. The page calls it with no
       * press, so it is one the app declares, its views may call, and that
       * neither changes anything nor reaches out.
       */
      optionsFrom?: string;
      /**
       * The field takes several lines.
       */
      multiline?: boolean;
      /**
       * What the empty field shows.
       */
      placeholder?: string;
      /**
       * The value the platform holds until the person changes it.
       */
      default: string;
      type: 'string';
    }
  | {
      /**
       * The setting's label.
       */
      title: string;
      /**
       * The tooltip of the setting's row.
       */
      description?: string;
      minimum?: number;
      maximum?: number;
      multipleOf?: number;
      /**
       * The value the platform holds until the person changes it.
       */
      default: number;
      type: 'number';
    }
  | {
      /**
       * The setting's label.
       */
      title: string;
      /**
       * The tooltip of the setting's row.
       */
      description?: string;
      minimum?: number;
      maximum?: number;
      multipleOf?: number;
      /**
       * The value the platform holds until the person changes it.
       */
      default: number;
      type: 'integer';
    }
  | {
      /**
       * The setting's label.
       */
      title: string;
      /**
       * The tooltip of the setting's row.
       */
      description?: string;
      items: ListSettingItems;
      maxItems?: number;
      /**
       * What the empty field shows.
       */
      placeholder?: string;
      /**
       * The value the platform holds until the person changes it.
       */
      default: string[];
      type: 'array';
    };
/**
 * The one type a list setting's entries have.
 */
export type StringType = 'string';
/**
 * One row of a settings group: a setting by its name, with a button at the
 * end of its row where it names one, or a button alone. A button calls one of
 * the app's tools with `{}`. A tool whose result names a view opens that view
 * in a modal over the settings; any other shows its text in a tooltip of the
 * button.
 */
export type SettingsItem =
  | {
      property: string;
      /**
       * The row shows only while another setting holds a value.
       */
      when?: SettingsWhen;
      /**
       * The buttons beside the setting's control, in their order. A list or a
       * field of several lines fills its row and takes none.
       *
       * @minItems 1
       */
      actions?: SettingsAction[];
      kind: 'property';
    }
  | {
      tool: string;
      title: string;
      confirm?: SettingsConfirm;
      kind: 'tool';
    };
/**
 * One MCP server the app brings. Its tools, `ui://` views and resources
 * are the app's.
 */
export type McpServerDeclaration = RemoteMcpServer | BundledMcpServer;
/**
 * What a view may use of the computer, each a consent fact: a device
 * capability as the MCP Apps sandbox permissions name it, a word; or a
 * family of devices the view opens through the browser's device API,
 * with the filters that name the devices the person may pick for it.
 * Neither a filter nor a pick reaches a keyboard, a mouse, a security
 * key, a smart card, or a device of the USB mass storage, audio or video
 * classes.
 */
export type ViewPermission =
  | ('camera' | 'microphone' | 'geolocation' | 'clipboard-write')
  | {
      /**
       * @minItems 1
       */
      'device.hid': HidFilter[];
    }
  | {
      /**
       * @minItems 1
       */
      'device.usb': UsbFilter[];
    }
  | {
      /**
       * @minItems 1
       */
      'device.serial': SerialFilter[];
    }
  | {
      /**
       * @minItems 1
       */
      'device.bluetooth': BluetoothFilter[];
    }
  | {
      'device.midi': MidiAccess;
    };
/**
 * A GATT service as Web Bluetooth names it.
 */
export type GattService = string;
export type ProviderKind = 'hearthd' | 'ollama' | 'lmstudio' | 'openai-compatible';
export type ProviderStatus = ('ready' | 'unreachable' | 'unauthenticated' | 'error') | 'stopped';
/**
 * One option of a completion beyond its sampling, as `CompletionOptions`
 * names it, which a chat card takes where its provider reads it.
 */
export type CompletionOption =
  'logprobs' | 'topLogprobs' | 'topK' | 'minP' | 'grammar' | 'stop' | 'seed';
/**
 * One app's choice of a kind: the card a request runs on or the reason,
 * and the ids of every card of the kind that meets the app's need, in any
 * state, in catalogue order.
 */
export type AppEffectiveModel = {
  candidates: string[];
} & (
  | {
      card: string;
      source: ModelSource;
    }
  | {
      card: null;
      reason: string;
    }
);
/**
 * The kinds of model an app's Discover search lists, each a `HubTask` word
 * of the inference contract. Draft weights and upscalers have none.
 */
export type DiscoverTask =
  | 'text'
  | 'image'
  | 'video'
  | 'transcription'
  | 'diarization'
  | 'separation'
  | 'speech'
  | 'music'
  | 'embedding'
  | 'rerank'
  | 'adapter'
  | 'all';
/**
 * What an app asks to install on a Hearthscale Server: a card a Server
 * lists and does not hold, by its id, or a file of a Hugging Face
 * repository.
 */
export type InstallTarget = string | HubInstall;
/**
 * One frame of a streamed completion. A text frame of a request that
 * asks for `logprobs` carries the tokens its text is made of.
 */
export type CompletionDelta =
  | {
      text: string;
      reasoning?: boolean;
      logprobs?: TokenLogprob[];
    }
  | {
      done: true;
      toolCalls?: ToolCall[];
      usage?: Usage;
      stop: CompletionStop;
      error?: string;
    };
export type CompletionStop = 'end_turn' | 'tool_calls' | 'length' | 'cancelled' | 'error';
/**
 * A statement's parameters: in order for `?` and `?N`, or by name for
 * `:name`, `@name` and `$name`.
 */
export type DbParams =
  | DbValue[]
  | {
      [k: string]: DbValue;
    };
/**
 * One value of a statement or a row: null, a boolean (stored as 0 or 1),
 * an integer, a real, text, or bytes.
 */
export type DbValue =
  | null
  | boolean
  | number
  | string
  | {
      $bytes: string;
    };
/**
 * What an app reads of an account attached to it: an access token the
 * platform refreshes, or the fields, its secrets included.
 */
export type AccountCredential =
  | {
      accessToken: string;
      kind: 'oauth';
    }
  | {
      fields: {
        [k: string]: string;
      };
      kind: 'fields';
    };
/**
 * Whether a relayed stream speaks TLS.
 */
export type ConnState = 'plain' | 'tls';
/**
 * The events of one relayed stream, in the order the socket raises them:
 * for a stream a listener accepted its acceptance first, then its bytes,
 * its end, an error, and last its close.
 */
export type NetEvent =
  | {
      name: 'net.accepted';
      data: {
        listener: string;
        conn: string;
      };
    }
  | {
      name: 'net.data';
      data: {
        conn: string;
        bytes: string;
      };
    }
  | {
      name: 'net.end';
      data: {
        conn: string;
      };
    }
  | {
      name: 'net.error';
      data: {
        conn: string;
        code: string;
        message: string;
      };
    }
  | {
      name: 'net.closed';
      data: {
        conn: string;
      };
    };
export type ChatRole = 'system' | 'user' | 'assistant' | 'tool';
export type ChatContent = string | ChatContentPart[];
/**
 * A part of a message's content: text; a picture by its asset, which the
 * model registry turns into its data URL; or untrusted text, such as a
 * mail or a page, which the registry fences as data with `source` as its
 * label and explains in the system message.
 */
export type ChatContentPart =
  | {
      text: string;
      type: 'text';
    }
  | {
      asset: string;
      mediaType: string;
      type: 'image';
    }
  | {
      text: string;
      source: string;
      type: 'untrusted';
    };
export type CapabilityKind = 'tool' | 'skills' | 'event';
export type CapabilityState = 'available' | 'unavailable' | 'unenabled' | 'pending' | 'listed';
/**
 * What a fold did: it folded, or why not: `nothing-to-fold` while the
 * newest round holds the whole history, else the failure in words.
 */
export type CompactResult =
  | {
      folded: true;
    }
  | {
      folded: false;
      reason: string;
    };
export type SkillSource = 'user' | 'app';
/**
 * How the platform reaches a connector's one MCP server.
 */
export type ConnectorTransport =
  | {
      entry: string;
      kind: 'stdio';
    }
  | {
      url: string;
      headers?: {
        [k: string]: string;
      };
      kind: 'http';
    };
export type ConnectorState =
  | 'disabled'
  | 'connecting'
  | 'connected'
  | 'needs_auth'
  | 'needs_client_registration'
  | 'failed'
  | 'unavailable';
/**
 * What a started sign-in answers: an address the surface opens after the
 * loopback grant's card, whose callback it posts back under `loginId`, or
 * a code the person types after the device grant's card, which the daemon
 * completes on its own.
 */
export type ConnectorLogin =
  | {
      loginId: string;
      authorizationUrl: string;
      kind: 'loopback';
    }
  | {
      userCode: string;
      verificationUri: string;
      kind: 'device';
    };
/**
 * One row of the Marketplace's catalogue. Ids are global across the
 * kinds.
 */
export type MarketEntry = MarketPackageEntry | MarketThemeEntry;
/**
 * The addresses of a listing's icon at the release tag: one picture for
 * both colour schemes, or one per scheme.
 */
export type ListedIcon = string | ListedIconPair;
/**
 * What a package holds, which decides how it installs: an app has a
 * surface, a connector holds nothing but one MCP server and the fields
 * that name and list it, and anything else is a headless app.
 */
export type ManifestKind = 'app' | 'headless' | 'connector';
/**
 * The kind of a theme's listing.
 */
export type ThemeKind = 'theme';
/**
 * What `POST /opens` answers.
 */
export type FileOpen = FileOpened | NoOpener;
/**
 * A frame on `GET /terminals/:id/stream`: the snapshot once, then the
 * bytes as they come, then the exit.
 */
export type TerminalFrame =
  | {
      snapshot: TerminalSnapshot;
      type: 'snapshot';
    }
  | {
      data: string;
      type: 'output';
    }
  | {
      exitCode: number;
      type: 'exited';
    };
export type TerminalStatus = 'running' | 'exited';
/**
 * Where a framed view may show: `inline` under its result, and
 * `fullscreen` in a tab of its own or a modal over its tile. A view
 * surface takes `inline` where it is placed inline, and `fullscreen`
 * where it is placed in the rail, a tab or a modal.
 */
export type ViewSize = 'inline' | 'fullscreen';
/**
 * The identity a machine linked: its platform key or its inference key.
 */
export type DeviceKind = 'platform' | 'inference';
/**
 * What a view's `openai/resources/write` of an opened file did: saved
 * with the new version's ETag; nothing written because the version on
 * disk is another, which `etag` names; or nothing written because the
 * bytes exceed `maxBytes`.
 */
export type ResourceWriteResult =
  | {
      etag: string;
      outcome: 'saved';
    }
  | {
      etag: string;
      outcome: 'conflict';
    }
  | {
      maxBytes: number;
      outcome: 'too-large';
    };
/**
 * What a surface posts to `/sessions/:id/events`: a message, or a stop of
 * the running turn and every program of the session.
 */
export type SessionEvent =
  | {
      parts: UserPart[];
      /**
       * The leaf the client believes is current; a mismatch answers
       * `stale-leaf` with the real one.
       */
      expectedLeaf?: string | null;
      /**
       * The slot of a view whose composer sends the message: the chips
       * that view aims at that slot ride it, beside every chip aimed at
       * none.
       */
      slot?: ChipSlot;
      type: 'user.message';
    }
  | {
      type: 'user.interrupt';
    };
/**
 * Where the composer's menus look: a session, or before a conversation's
 * first message, the app and the project it will be created in.
 */
export type ComposerTarget =
  | {
      session: string;
    }
  | {
      app: string;
      project?: string;
    };
export type ImportedRole = 'user' | 'assistant';
/**
 * What the next turn of the composer's target reads, for the warm-up
 * while the person writes the message: a session, with the folders on
 * its shelf; or before a conversation's first message, its app, its
 * project and the model picked for it, with the folders on the shelf and
 * the files held there that the message attaches by their paths.
 */
export type WarmRequest =
  | {
      session: string;
      folders: ShelfFolder[];
    }
  | {
      app: string;
      project?: string;
      model?: string;
      folders: ShelfFolder[];
      files: string[];
    };
/**
 * What a patch compares: the working tree with the index, the index with
 * `HEAD`, the current branch with a base from where they part, or one
 * commit with its first parent.
 */
export type VcsScope = 'working' | 'staged' | 'branch' | 'commit';
/**
 * The kinds of provider a person adds by hand.
 */
export type NewProviderKind = 'openai-compatible' | 'hearthd';
/**
 * The body of `POST /index/places`: a folder by its absolute path, or
 * every fixed drive of the device.
 */
export type IndexPlaceAdd =
  | {
      path: string;
      kind: 'folder';
    }
  | {
      kind: 'device';
    };
/**
 * A place the index reads: a folder, or every fixed drive of the device.
 */
export type IndexPlaceKind = 'folder' | 'device';
/**
 * Why the index waits.
 */
export type IndexPause = 'battery-saver' | 'chat' | 'battery';
/**
 * The parts of a search: the words of the passages and the names of the
 * files, the meanings, and the rerank model's order of the best.
 */
export type IndexLeg = 'words' | 'vectors' | 'rerank';
/**
 * What a transcription stream tells an app's backend: the open
 * segment's text so far, a segment's final text with its start and end in
 * seconds of the sound written to the stream, counted from its first
 * sample, a failure, and the end after the last segment. A stream that is
 * written every part of a capture from its first holds the capture's own
 * time: a segment's start in milliseconds is the `at` of the capture's
 * sound at that point.
 */
export type ListenEvent =
  | {
      stream: string;
      index: number;
      text: string;
      /**
       * The words after `text` that may still change.
       */
      tentative?: string;
      type: 'partial';
    }
  | {
      stream: string;
      index: number;
      start: number;
      end: number;
      text: string;
      type: 'segment';
    }
  | {
      stream: string;
      index?: number;
      message: string;
      type: 'error';
    }
  | {
      stream: string;
      type: 'done';
    };
/**
 * A button of a notice: one opens an `https:` address, the other tells
 * the app's backend its `id`.
 */
export type NoticeAction =
  | {
      title: string;
      url: string;
    }
  | {
      title: string;
      id: string;
    };
export type HotkeyPhase = ('pressed' | 'released') | 'cancelled';
export type DeviceEvent = 'connected' | 'removed';
export type PowerSource = 'ac' | 'battery';
/**
 * How a path changed: `created`, made or moved in; `changed`; or
 * `removed`, removed or moved out.
 */
export type FolderChange = 'created' | 'changed' | 'removed';
/**
 * A sensor or an action an app may use, each one consent line and one
 * `uses` word.
 */
export type Sensor =
  | (
      | 'capture.microphone'
      | 'capture.system-sound'
      | 'capture.screen'
      | 'capture.camera'
      | 'desktop.context'
      | 'desktop.actions'
      | 'desktop.overlay'
    )
  | 'capture.program-sound'
  | 'capture.window'
  | 'desktop.around'
  | 'input.controller'
  | 'system.state';
/**
 * What an entry of the log of use records.
 */
export type SensorAct = 'started' | 'stopped' | 'read' | 'acted' | 'refused';
/**
 * A part of a capture, `POST /sensors/captures/<id>`, which the app's
 * backend hears as `capture.chunk`. Sound comes as 16 kHz mono 16-bit
 * PCM whatever its source, and as parts of half a second, one after
 * another with no gap, silence included.
 */
export type CaptureChunk =
  | {
      seq: number;
      at: number;
      pcm: string;
      level: number;
      voice: boolean;
      kind: 'audio';
    }
  | {
      seq: number;
      at: number;
      image: string;
      mediaType: string;
      width: number;
      height: number;
      kind: 'frame';
    }
  | {
      reason: string;
      kind: 'ended';
    };
/**
 * What changed about a controller.
 */
export type ControllerEvent = ('connected' | 'disconnected') | 'input';
/**
 * The scheme of colours Hearthscale shows, which follows the system's
 * unless the person chose one.
 */
export type ColourScheme = 'dark' | 'light';
/**
 * A media key: play/pause, next track, previous track or stop.
 */
export type MediaKey = 'play-pause' | 'next' | 'previous' | 'stop';
/**
 * Where a view over other programs shows, in screen points: beside the
 * pointer where it is when the view shows; at an edge or a corner of the
 * work area of the screen the pointer is on then, `margin` points in from
 * it; or filling a rectangle of the screen.
 */
export type OverlayAnchor =
  | {
      at: 'pointer';
    }
  | {
      place: ScreenPlace;
      margin?: number;
      at: 'screen';
    }
  | {
      x: number;
      y: number;
      width: number;
      height: number;
      at: 'rect';
    };
/**
 * An edge or a corner of a screen.
 */
export type ScreenPlace =
  'top' | 'bottom' | 'left' | 'right' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface ForkPoint {
  session: string;
  leaf: string;
}
export interface SpawnPoint {
  session: string;
  callId: string;
}
/**
 * A tool's structured value: the object its declared output schema
 * describes.
 */
export interface Structured {
  [k: string]: unknown;
}
/**
 * One folder a session's tools reach, by the handle the model names.
 */
export interface SessionRoot {
  handle: string;
  path: string;
  mode: MountMode;
  kind: RootKind;
}
/**
 * A turn's block and the message it follows.
 */
export interface TurnBlock {
  /**
   * The id of the message that started the turn.
   */
  after: string;
  /**
   * The block as the model reads it after that message.
   */
  text: string;
}
/**
 * One item of the composer's `@` list, as an MCP resource link: the
 * address the app resolves it by, its name, and the words the list shows
 * in place of the name.
 */
export interface MentionItem {
  uri: string;
  name: string;
  title?: string;
  mimeType?: string;
}
export interface ToolCall {
  id: string;
  name: string;
  /**
   * JSON-encoded arguments. A reply the log keeps holds each call as it
   * runs; its `call.prepared` keeps what the model wrote.
   */
  arguments: string;
}
/**
 * Token counts as the runtime reported them, or as the shared estimator
 * counted them with `estimated: true`.
 */
export interface Usage {
  input: number;
  output: number;
  /**
   * The tokens of `output` the model spent reasoning, where the runtime
   * states them.
   */
  reasoning?: number;
  estimated?: true;
}
/**
 * An attempt of a round that was thrown away and sent again, and when.
 */
export interface Retry {
  reason: RetryReason;
  at: string;
}
/**
 * What every tool call, session write and job carries: who acts, where
 * the words came from, and the chain of principals the call crossed,
 * outermost first.
 */
export interface CallContext {
  principal: PrincipalRef;
  origin: Origin;
  chain: PrincipalRef[];
  session?: string;
  turn?: string;
  call?: string;
  authoritySession?: string;
}
/**
 * How the transcript shows a call of a tool an app or a connector
 * declares, as the tool was when the call was prepared.
 */
export interface CallLabel {
  title: string;
  icon?: ChatIconRole;
  /**
   * The app or the connector that declares the tool, and the name the
   * person knows it by.
   */
  source: CallSource;
}
export interface CallSource {
  kind: SourceKind;
  id: string;
  name: string;
}
/**
 * A call the model wrote out of form, as it runs: the tool's name where
 * the model wrote it in another case or with `-` for `_`, and the
 * arguments read as a JSON object of the types the tool's schema names.
 * `written` marks a call written in the words of the reply.
 */
export interface Repaired {
  name: string;
  /**
   * JSON-encoded.
   */
  arguments: string;
  written?: true;
}
export interface Executor {
  principal: PrincipalRef;
  instance: string;
}
/**
 * The provider's view that renders a result: the provider and the view's
 * id.
 */
export interface ViewRef {
  app: string;
  id: string;
}
export interface ReviewRecord {
  risk: Risk;
  authorisation: Authorisation;
  reason: string;
  model: string;
  /**
   * The `user` and `steer` entries the reviewer read as authorisation.
   */
  authorisedBy: string[];
}
/**
 * One durable allowance. `fs.write` implies `fs.read`. A grant with
 * `session` belongs to that session and its helpers, and ends with it.
 * `pin` is, on a tool's grant, the hash of its name, description, schemas
 * and flags; on a `net.host` grant, the SHA-256 of the server certificate
 * the person accepted for the host, in hexadecimal, which the relay then
 * trusts for it.
 */
export interface Grant {
  principal: PrincipalRef;
  right: Right;
  subject: string;
  label: string;
  createdAt: string;
  pin?: string;
  session?: string;
}
export interface Ask {
  id: string;
  kind: AskKind;
  principal: PrincipalRef;
  /**
   * The principals the call crossed, outermost first.
   */
  chain: PrincipalRef[];
  session?: string;
  /**
   * The root of the session's tree of helpers: where a helper's card is
   * drawn, and the scope a session answer covers.
   */
  authoritySession?: string;
  turn?: string;
  callId?: string;
  facts: AskFacts;
  options: AskOption[];
  openedAt: string;
  /**
   * Absolute; absent on a parked ask, which waits for a window.
   */
  deadline?: string;
}
/**
 * The facts a card draws, as the core established them.
 */
export interface AskFacts {
  /**
   * The tool's name; `source` names where it comes from when it is not
   * a core tool, and `sourceName` is that app's or connector's name.
   */
  tool?: string;
  source?: string;
  sourceName?: string;
  /**
   * The names of the apps a call made inside other calls went through,
   * after the conversation's app and before the tool's source.
   */
  via?: string[];
  /**
   * The words the card names the act by: a tool's manifest title, or an
   * app question's title from its manifest.
   */
  title?: string;
  /**
   * The agent's question, on a `question` card; its options are the
   * choices it offers.
   */
  question?: string;
  /**
   * The label of the control the person pressed in a view, as the view
   * reported it.
   */
  label?: string;
  arguments?: string;
  /**
   * On a card of an app's or a connector's tool: what the call would do,
   * in one sentence the utility model wrote once the card was open.
   */
  plain?: string;
  /**
   * The utility model is still writing `plain`.
   */
  writing?: true;
  /**
   * The absolute path a file call would touch.
   */
  path?: string;
  command?: string;
  /**
   * No fence holds the command.
   */
  unfenced?: true;
  /**
   * A fenced run tripped over these; `stderr` holds the lines that said
   * so.
   */
  paths?: string[];
  /**
   * On a `net.host` card, the one host asked for.
   */
  hosts?: string[];
  /**
   * On a `net.host` card: the SHA-256 of the certificate the host
   * presented, which no authority the system trusts signed, in
   * hexadecimal; allowing the host trusts it.
   */
  certificate?: string;
  stderr?: string;
  /**
   * The command still runs, and the fence holds its connection to the
   * hosts until the answer.
   */
  running?: true;
  /**
   * What a backend wants a folder for, on a `root` card it raised, or
   * a host for, on a `net.host` card.
   */
  purpose?: string;
  /**
   * On a `root` card: whether it is about a folder or one file.
   */
  shape?: PathShape;
  /**
   * An app's own question, or an elicitation's message: the app's words.
   */
  text?: string;
  /**
   * On a card with a form: the form, as a JSON Schema object. An
   * elicitation card's is the one its server sent; an account card's
   * names the account's fields, a secret one `writeOnly`.
   */
  schema?: {
    [k: string]: unknown;
  };
  /**
   * A connector card: the connector by its id, with the name the person
   * knows it or its app by in `sourceName`, and the tools waiting on a
   * bulk card, or the sign-in's issuer, or the device code the person
   * types at the verification address. An app's sign-in card carries the
   * issuer, the scopes, and the code or the sign-in a window starts
   * with the authorization endpoint its browser opens.
   */
  connector?: string;
  tools?: ToolSummary[];
  issuer?: string;
  userCode?: string;
  verificationUri?: string;
  scopes?: string[];
  login?: string;
  authorizationEndpoint?: string;
  /**
   * On a `pair` card: the computer that asks to drive this one, by its
   * name and its endpoint id.
   */
  computer?: string;
  endpointId?: string;
  /**
   * On a `model.install` card: the model, by the name its Server shows
   * it under, and what it takes on that Server's disk once installed.
   */
  model?: string;
  sizeBytes?: number;
  /**
   * On a `model.install` card: the Server on another computer that
   * installs the model once the person there approves; none for this
   * computer's own.
   */
  server?: string;
  /**
   * On a `device` card: the family of the devices its options offer.
   */
  family?: DeviceFamily;
}
export interface ToolSummary {
  name: string;
  description: string;
}
/**
 * One answer a card offers, with the grant the core computed for it.
 */
export interface AskOption {
  id: string;
  label: string;
  /**
   * The option is a pick: the person chooses a folder or a file, and the
   * answer carries its path.
   */
  pick?: PathShape;
  grant?: OptionGrant;
}
/**
 * The grant the core computed for one answer of a card.
 */
export interface OptionGrant {
  principal: PrincipalRef;
  right: Right;
  subject: string;
  scope: GrantScope;
  pin?: string;
}
/**
 * `GET /hello` before a token, with the proof of the daemon's identity
 * when the client sent a nonce.
 */
export interface Hello {
  api: number;
  instanceId: string;
  /**
   * The HMAC-SHA256 of the client's nonce keyed by the bootstrap token,
   * as lowercase hex.
   */
  proof?: string;
}
/**
 * `GET /hello` with an attachment token.
 */
export interface AttachedHello {
  api: number;
  instanceId: string;
  /**
   * The HMAC-SHA256 of the client's nonce keyed by the bootstrap token,
   * as lowercase hex.
   */
  proof?: string;
  seq: number;
  attachments: SurfaceAttachment[];
  /**
   * Sessions with a turn running now.
   */
  running: string[];
  sandbox: SandboxReport;
  /**
   * Every environment kind this daemon runs, with what it enforces.
   */
  environments: EnvironmentReport[];
}
/**
 * One registered client: a desktop window, the desktop's tray, or one
 * CLI command. `commands: true` means a desktop window, which can draw
 * cards and execute surface commands. `peer` is the endpoint id of the
 * paired computer an attachment drives this one from; none for a client
 * on this computer.
 */
export interface SurfaceAttachment {
  id: string;
  commands: boolean;
  peer?: string;
}
/**
 * What the fence proved, once per boot: a fenced run tried to read the
 * platform keychain and to reach the daemon's port, and the fence is
 * enforced only when both were blocked. The third try runs the daemon's
 * own program inside the fence, which is what an app host needs.
 */
export interface SandboxReport {
  enforced: boolean;
  status: string;
  tries: SandboxTries;
}
export interface SandboxTries {
  keychain: FenceTry;
  port: FenceTry;
  node: NodeTry;
}
/**
 * One environment kind this daemon runs, with what it enforces.
 */
export interface EnvironmentReport {
  kind: EnvironmentKind;
  enforces: Enforcement;
}
/**
 * What the environment an app's backend runs in enforces on this
 * machine, with the reason in words when it falls short.
 */
export interface Enforcement {
  files: boolean;
  network: boolean;
  listen: boolean;
  children: boolean;
  reason?: string;
}
/**
 * One command, sent to the session's executor only. `id` is the
 * command's own id; `callId` the tool call that issued it.
 */
export interface SurfaceCommand {
  id: string;
  session: string;
  app: string;
  callId: string;
  op: SurfaceOp;
  args: {
    [k: string]: unknown;
  };
}
/**
 * A request for the window that serves the sensors, answered with
 * `POST /sensors/requests/<id>`.
 */
export interface SensorRequest {
  id: string;
  app: string;
  op: SensorOp;
  args: {
    [k: string]: unknown;
  };
}
/**
 * A place in an app a notice opens: a surface the app places in the rail
 * or a tab, at `path` inside a view.
 */
export interface NoticeOpen {
  surface: string;
  path?: string;
}
/**
 * A button of a notice as the window draws it: one with `url` opens that
 * address, one without calls the app through the platform.
 */
export interface NoticeButton {
  title: string;
  url?: string;
}
/**
 * What one window shows: its tiles in layout order, and the index of the
 * tile with focus.
 */
export interface WorkspaceReport {
  tiles: WorkspaceTile[];
  focus: number;
}
/**
 * One tile: its app tabs in strip order, and the index of the one in
 * front, or null while a shell page is in front.
 */
export interface WorkspaceTile {
  tabs: WorkspaceTab[];
  active: number | null;
}
/**
 * One tab of a tile that shows an app: the app, the surface by the id
 * its manifest declares, the title the tab shows, and the conversation
 * it shows, if any.
 */
export interface WorkspaceTab {
  app: string;
  surface: string;
  title: string;
  session?: string;
}
/**
 * An app surface the platform asks a window to open for an agent or an
 * app's backend, beside the tile that shows the conversation `from`, at
 * `path` inside a view, or on `file`, a file or an asset another app
 * handed the surface's app.
 */
export interface WorkspaceOpen {
  app: string;
  surface: string;
  from: string;
  path?: string;
  file?: OpenedFile;
}
/**
 * A file opened in an app, by an address only the host resolves.
 */
export interface OpenedFile {
  name: string;
  resourceUri: string;
}
/**
 * What the chips of a view hold from its last `ui/update-model-context`:
 * the id the host gave that update, and its blocks.
 */
export interface ModelContextState {
  updateId: string;
  /**
   * The MCP content blocks of the update.
   */
  content?: {
    [k: string]: unknown;
  }[];
  structuredContent?: {
    [k: string]: unknown;
  };
}
/**
 * Every setting's value, by its name.
 */
export interface SettingValues {
  [k: string]: SettingValue;
}
/**
 * One room an app of this platform is in. A member is a platform in the
 * room, named by its peer id, which is new for each room and stays the
 * member's while it keeps its place: through a dropped connection and a
 * restart of its platform, until it leaves or the room ends.
 */
export interface Room {
  /**
   * The same on every member's platform.
   */
  id: string;
  app: string;
  /**
   * What a person passes on to another computer to join the room: a
   * `hearthscale://join?app=<id>&ticket=<…>` link, which opens the
   * client's join sheet with the ticket filled in, and which the sheet
   * also takes pasted.
   */
  ticket: string;
  /**
   * This platform's peer id in the room.
   */
  me: string;
  /**
   * The member that opened the room: the room ends when it leaves.
   */
  opener: string;
  /**
   * The other members this platform is with now, in the order they
   * came. A member that is with no one is out of reach of the opener
   * and dials it again.
   */
  peers: string[];
}
/**
 * One job as `POST /models/jobs` answers it and `job.progress` frames it.
 */
export interface Job {
  id: string;
  kind: ModelKind;
  app: string;
  session?: string;
  /**
   * The tool call that submitted it, for a job a tool started.
   */
  callId?: string;
  /**
   * The card it runs on.
   */
  model: string;
  priority: Priority;
  status: JobStatus;
  submittedAt: string;
  /**
   * Why the job has not started on the machine that runs it, such as
   * busy models holding the memory it needs.
   */
  waiting?: string;
  progress?: JobProgress;
  /**
   * What a completed job made, in the order its runtime gave them.
   */
  outputs?: JobOutput[];
  /**
   * What a completed job states beside its outputs, such as the seeds
   * of its pictures or the times of a transcript's segments.
   */
  data?: {
    [k: string]: unknown;
  };
  error?: string;
  finishedAt?: string;
}
/**
 * Where a running job stands: the share done, the step it is on in its
 * runtime's words, and the asset of the latest picture of the work in
 * progress, where its runtime makes them.
 */
export interface JobProgress {
  fraction?: number;
  phase?: string;
  preview?: string;
}
/**
 * One output of a job, under the file name its runtime gave it: an asset
 * owned by the session the job ran for or else by the app, or a file
 * written into the folder the request names, at its path inside that
 * mount.
 */
export interface JobOutput {
  name: string;
  mediaType: string;
  asset?: string;
  path?: string;
}
/**
 * Where a download of a model of a Hearthscale Server stands: its card;
 * `downloading`, with what has arrived, while it runs; and once it ends,
 * the state it left the card in, with the Server's words where a failed
 * download left it absent or the model cannot run.
 */
export interface ModelDownload {
  card: string;
  state: CardState;
  /**
   * How much of a download has arrived: the inference contract's
   * `DownloadProgressBytes`.
   */
  progress?: DownloadProgressBytes;
  reason?: string;
}
/**
 * `GET /remote` and `PUT /remote`: whether paired computers may control
 * this one, this computer's endpoint id, and the computers paired to
 * drive it.
 */
export interface RemoteState {
  /**
   * The person's switch, off until they turn it on: while it is off,
   * no endpoint takes connections from other computers and no pairing
   * card opens.
   */
  on: boolean;
  /**
   * The id another computer pairs with, and the id this computer shows
   * on the cards of the computers it pairs with; none when the keychain
   * did not give this computer's key.
   */
  endpointId?: string;
  /**
   * Why remote control does not run as the switch says, or why there
   * is no endpoint id.
   */
  problem?: string;
  paired: PairedComputer[];
}
/**
 * A computer paired with another, by its endpoint id and its name: on the
 * computer it drives, one confirmed in a desktop window there; on the
 * computer that drives, one it paired with.
 */
export interface PairedComputer {
  endpointId: string;
  name: string;
}
/**
 * What `POST /pair` over iroh answers once the person confirmed it: the
 * name of the computer that now takes this one's commands.
 */
export interface PairAnswer {
  name: string;
}
/**
 * The discovery file, `<data>/hearthp.json`, written last at boot and
 * removed at close. No token is in it. A reader treats a dead pid as
 * absent and compares `instanceId` and `api` against `GET /hello` before
 * trusting the port.
 */
export interface DiscoveryFile {
  pid: number;
  port: number;
  instanceId: string;
  api: number;
}
export interface ErrorBody {
  error: ErrorCode;
  message: string;
}
/**
 * One content-addressed file in `<data>/assets`, with the references
 * that keep it.
 */
export interface Asset {
  id: string;
  bytes: number;
  mediaType: string;
  references: AssetReference[];
}
export interface AssetReference {
  owner: AssetOwner;
  name?: string;
}
export interface AssetOwner {
  kind: AssetOwnerKind;
  id: string;
}
/**
 * A program of a session that runs now.
 */
export interface SessionCell {
  cell: number;
  callId: string;
}
/**
 * A command of a session that runs in the background now.
 */
export interface SessionProcess {
  process: number;
  callId: string;
}
export interface Manifest {
  /**
   * The address of this schema, for an editor's completion; nothing in
   * Hearthscale reads it.
   */
  $schema?: string;
  id: string;
  name: string;
  /**
   * Semver, shown and never interpreted.
   */
  version: string;
  api: 7;
  /**
   * The lowest Hearthscale version the package runs on. A Hearthscale
   * of a lower version refuses the package, and the Marketplace offers
   * it the newest release it meets.
   */
  hearthscale?: string;
  description: string;
  icon?: Schemed;
  license?: string;
  /**
   * One to three categories, each once.
   *
   * @minItems 1
   * @maxItems 3
   */
  categories?: Category[];
  payment?: PaymentKind;
  author?: string;
  environment?: Environment;
  agent?: AgentDefinition;
  agents?: {
    [k: string]: AgentDefinition;
  };
  models?: {
    [k: string]: ModelNeed;
  };
  tools?: ToolDeclaration[];
  capabilities?: Capabilities;
  /**
   * The questions the app's backend raises from inside a tool call, by
   * kind, each with the title its card shows: a sign-in, a handoff.
   */
  asks?: AskDeclaration[];
  /**
   * The person's accounts the app uses, by provider: the person
   * attaches each, and the app reads its credential, never its sign-in.
   */
  accounts?: AccountNeed[];
  /**
   * Kinds of account the package adds to the ones Hearthscale names.
   */
  providers?: AccountProvider[];
  /**
   * The file formats the app's backend turns into text for the read
   * tool, each an id and the extensions it claims.
   */
  formats?: FormatDeclaration[];
  /**
   * The events that start the app's backend and reach its
   * `ctx.triggers.on(name)`, each a consent fact.
   *
   * @minItems 1
   */
  triggers?: TriggerDeclaration[];
  uses?: Uses[];
  recommends?: string[];
  onboarding?: Onboarding;
  /**
   * What the app shows in tiles, in the rail and in transcripts.
   *
   * @minItems 1
   */
  surfaces?: SurfaceDeclaration[];
  settings?: SettingsDeclaration;
  /**
   * The tool that answers the composer's `@` list with the app's items:
   * it takes `MentionSearch` and answers `MentionResult` as its
   * structured result. A consent fact: the person's `@` runs it at
   * every level.
   */
  mentions?: Mentions;
  /**
   * @minItems 1
   */
  mcp?: McpServerDeclaration[];
  /**
   * @minItems 1
   */
  permissions?: ViewPermission[];
  /**
   * Sample prompts the app's Marketplace listing shows.
   *
   * @minItems 1
   */
  examples?: string[];
}
export interface SchemePair {
  light: ServedPicture;
  dark: ServedPicture;
}
export interface Environment {
  kind: EnvironmentKind;
  /**
   * The hosts the app reaches: its backend through the relay, its views
   * and its web surfaces. Each is a consent fact.
   */
  network?: NetworkEntry[];
  /**
   * The ports of this computer's loopback the backend listens on, for
   * programs on this computer to connect to. Each is a consent fact,
   * and a backend that listens is a service.
   */
  listen?: ListenPort[];
  lifetime?: Lifetime;
}
export interface AgentDefinition {
  name: string;
  description?: string;
  model: ModelRequirement;
  prompt?: PackagePath[];
  compaction?: Compaction;
  skills?: PackagePath[];
  tools?: string[];
  roots?: AgentRoot[];
  budget?: Budget;
  projects?: boolean;
  /**
   * The result a session of this agent answers through `finish`, when a
   * helper's parent or an app started it: an object schema.
   */
  result?: {
    [k: string]: unknown;
  };
}
export interface ModelRequirement {
  kind: ModelKind;
  tools?: boolean;
  vision?: boolean;
  /**
   * Models the author knows the agent runs well on, as a catalogue
   * spells them; a preference in the pick, never a requirement.
   */
  recommend?: string[];
  sampling?: Sampling;
  /**
   * The level the agent's turns think at; a level the person picks for
   * a conversation goes over it on a model that lists two or more
   * levels.
   */
  reasoning?: Reasoning;
}
export interface Sampling {
  temperature?: number;
  topP?: number;
  maxTokens?: number;
}
export interface Compaction {
  focus: string;
}
export interface Budget {
  tokens?: number;
  rounds?: number;
}
/**
 * The kinds of model a package needs, each marked as required or not, in
 * the order the manifest names them.
 */
export interface ModelNeed {
  required: boolean;
  /**
   * The setting that holds the device this kind of model hears, which its
   * test on the app's page opens.
   */
  input?: string;
  /**
   * The tool that says which of a search's models the app recommends: it takes
   * `{ languages, models }` and answers `{ recommended: [{ repo, word }] }`, the
   * one it recommends most first. It runs with no press.
   */
  recommend?: string;
  /**
   * The Hugging Face tasks the kind's card states, every one of them.
   *
   * @minItems 1
   */
  tasks?: string[];
}
export interface ToolDeclaration {
  name: string;
  title: string;
  description: string;
  input: {
    [k: string]: unknown;
  };
  output?: {
    [k: string]: unknown;
  };
  mutating: boolean;
  outbound: boolean;
  timeoutMs?: number;
  /**
   * The view that renders the tool's result: a view surface placed
   * `inline`.
   */
  view?: string;
  icon?: ChatIconRole;
  /**
   * Who may call the tool. Absent, both.
   *
   * @minItems 1
   */
  visibility?: ToolVisibility[];
}
export interface Capabilities {
  /**
   * The tools other apps' agents reach: declared ones, or ones the
   * app's MCP servers serve.
   */
  tools?: string[];
  skills?: PackagePath[];
  /**
   * The events the app's backend publishes with `ctx.events.publish`,
   * which other apps hear through an `event` trigger. Each is a
   * consent fact.
   *
   * @minItems 1
   */
  events?: EventOffer[];
}
/**
 * An event an app offers: its name, what it means, and the JSON Schema
 * of the data each one carries, which the platform holds every publish
 * to.
 */
export interface EventOffer {
  name: string;
  description: string;
  data: {
    [k: string]: unknown;
  };
}
export interface AskDeclaration {
  kind: string;
  title: string;
}
/**
 * An account an app's manifest uses: the provider, the OAuth scopes the
 * app asks for beyond the provider's own, and why, as the person reads
 * it on the enable card and the account card.
 */
export interface AccountNeed {
  provider: string;
  scopes?: string[];
  purpose: string;
}
/**
 * A kind of account. `hosts` are the servers every account of it
 * reaches; a `host` or `url` field adds its own.
 */
export interface AccountProvider {
  id: string;
  name: string;
  kind: AccountKind;
  oauth?: ProviderOAuth;
  fields?: AccountField[];
  hosts: NetworkEntry[];
}
/**
 * Where an OAuth account signs in: the issuer's endpoints, the client
 * the service registered for Hearthscale, the scopes every sign-in asks
 * for, the OpenID Connect `userinfo` address that names the account, and
 * the service's own fields on the authorization address, such as
 * `access_type`.
 */
export interface ProviderOAuth {
  issuer: string;
  authorization: string;
  token: string;
  revocation?: string;
  userinfo: string;
  clientId: string;
  /**
   * For a service that demands one even from a desktop client, where
   * it is no secret.
   */
  clientSecret?: string;
  scopes: string[];
  params?: {
    [k: string]: string;
  };
}
/**
 * One field of an account the person fills in. The first `text` field
 * names the account.
 */
export interface AccountField {
  name: string;
  label: string;
  kind: AccountFieldKind;
  /**
   * The person may leave it empty.
   */
  optional?: boolean;
}
export interface FormatDeclaration {
  id: string;
  /**
   * @minItems 1
   */
  extensions: string[];
}
/**
 * The devices a device trigger hears: a vendor's, or one product of it.
 */
export interface DeviceFilter {
  vendorId: string;
  productId?: string;
}
export interface Onboarding {
  version: number;
  /**
   * @minItems 1
   */
  cards: OnboardingCard[];
}
export interface OnboardingCard {
  title: string;
  text?: string;
  image?: ServedPicture;
  rows?: OnboardingRow[];
  download?: OnboardingDownload;
}
export interface OnboardingRow {
  icon: ChatIconRole;
  title: string;
  text: string;
}
/**
 * A file of a Hugging Face repository that an app's introduction card
 * installs on this computer's Server: a `HubInstall` without the Server.
 */
export interface HubFile {
  kind: ModelKind;
  repo: string;
  file: string;
  projector?: string;
  companions?: HubCompanion[];
}
/**
 * The file that fills one companion role of a Hugging Face install: a
 * weights file of any repository, as a candidate's `requires` offers it.
 */
export interface HubCompanion {
  role: string;
  repo: string;
  file: string;
  installed?: InstalledCompanion;
}
export interface InstalledCompanion {
  modelId: string;
  path: string;
  source: InstalledCompanionSource;
  sha256: string;
  sizeBytes: number;
}
export interface InstalledCompanionSource {
  type: string;
  repo: string;
  revision: string;
}
/**
 * The model of a kind that the app's own tool recommends, where its manifest
 * names one, else the first recommended for the user's device, else
 * the first of a search, found when the card opens.
 */
export interface BestModel {
  best: ModelKind;
}
/**
 * A right-click entry of the app's rail button: a call of one of the
 * app's tools with these arguments, `{}` when absent. A result that names
 * a view opens that view as a tab of the focused tile.
 */
export interface QuickAction {
  title: string;
  tool: string;
  args?: {
    [k: string]: unknown;
  };
}
/**
 * The app's settings: a JSON Schema object of booleans, strings and
 * numbers, which the platform stores and hands to the app's backend and
 * views, and the groups the settings page draws them in. With `layout`,
 * every setting sits in exactly one group; without it, the settings show
 * in the order the schema declares them.
 */
export interface SettingsDeclaration {
  schema: SettingsSchema;
  /**
   * @minItems 1
   */
  layout?: SettingsGroup[];
}
export interface SettingsSchema {
  type: ObjectType;
  properties: {
    [k: string]: SettingDeclaration;
  };
}
/**
 * The entries of a list setting: strings, each at most `maxLength` long.
 */
export interface ListSettingItems {
  type: StringType;
  maxLength?: number;
}
export interface SettingsGroup {
  title: string;
  /**
   * @minItems 1
   */
  items: SettingsItem[];
}
/**
 * A setting and the value that shows a row.
 */
export interface SettingsWhen {
  property: string;
  is: unknown;
}
/**
 * A button beside a setting's control.
 */
export interface SettingsAction {
  tool: string;
  title: string;
  confirm?: SettingsConfirm;
}
/**
 * What a button asks before it runs its tool, for a press that cannot be undone.
 * The answer that goes ahead carries the button's own title.
 */
export interface SettingsConfirm {
  title: string;
  body: string;
}
export interface Mentions {
  tool: string;
}
/**
 * A remote MCP server, by its address, with the sign-in its service
 * documents where the server publishes no OAuth metadata.
 */
export interface RemoteMcpServer {
  url: string;
  oauth?: RemoteOAuth;
}
/**
 * The sign-in of a remote MCP server that publishes no OAuth metadata, as
 * its service documents it: the public client the service issued, its
 * endpoints, and the scopes a sign-in asks for. With a device endpoint the person types a code at the service;
 * without one the browser comes back to this computer, which needs the
 * authorization endpoint.
 */
export interface RemoteOAuth {
  clientId: string;
  endpoints: OAuthEndpoints;
  scopes?: string[];
}
/**
 * The endpoints of an authorization server that publishes no metadata.
 */
export interface OAuthEndpoints {
  authorization?: string;
  token: string;
  device?: string;
}
/**
 * A JavaScript file in the package the platform runs in the app's
 * environment, with the environment variables it reads, each a secret the
 * person enters.
 */
export interface BundledMcpServer {
  entry: string;
  env?: string[];
}
/**
 * The HID devices a filter names: a vendor's, one product of it, the
 * devices of a usage page or of one usage of it, or both.
 */
export interface HidFilter {
  vendorId?: string;
  productId?: string;
  usagePage?: string;
  usage?: string;
}
/**
 * The USB devices a filter names: a vendor's, one product of it, the
 * devices of a class, or both.
 */
export interface UsbFilter {
  vendorId?: string;
  productId?: string;
  classCode?: string;
}
/**
 * The serial ports a filter names: those of a USB vendor's devices, or of
 * one product of it.
 */
export interface SerialFilter {
  usbVendorId: string;
  usbProductId?: string;
}
/**
 * The Bluetooth devices a filter names: those that offer every one of
 * the GATT services, those whose name starts with the prefix, or both.
 */
export interface BluetoothFilter {
  /**
   * @minItems 1
   */
  services?: GattService[];
  namePrefix?: string;
}
/**
 * What MIDI a view takes: the notes and controls of every port, and with
 * `sysex` the system exclusive messages, which can change a device's
 * settings and its firmware.
 */
export interface MidiAccess {
  sysex?: boolean;
}
/**
 * One app as the catalogue holds it.
 */
export interface AppRecord {
  id: string;
  /**
   * For an app in error, the manifest its folder held before, or else
   * only the name, version, description and icon its `app.json` names,
   * each where it reads, with an empty version or description where
   * that does not.
   */
  manifest: Manifest;
  /**
   * The consent facts the person accepted, or null before the first
   * enable.
   */
  facts: string[] | null;
  /**
   * The facts an update added that the person has not accepted.
   */
  review?: string[];
  /**
   * The consent facts the folder holds now, which its card shows: an
   * enable names them, and is refused when the folder holds others.
   * Null when they do not read.
   */
  offered: string[] | null;
  state: AppState;
  /**
   * Whether this machine can run the app as its manifest needs.
   */
  available: boolean;
  reason?: string;
  /**
   * The definition a session pins: the version for an installed app,
   * `<version>+<n>` for a dev-link, where `n` counts its changes.
   */
  revision: string;
  /**
   * A stamp of the files the package runs and serves, its manifest, its
   * backend, its views, its assets and its icons, by their sizes and
   * times: it moves whenever one of them changes. Null while the folder
   * itself cannot be read.
   */
  content: string | null;
  /**
   * Whether the folder is a developer's dev-link, and where it is.
   */
  dev: boolean;
  devPath?: string;
  /**
   * For a headless app, the other enabled apps with an agent it is
   * attached to, whose agents get its tools and skills. Empty for an app
   * with a surface and for a connector.
   */
  attachedTo: string[];
}
/**
 * The languages a person speaks to an app, as the person chose them on its page:
 * the body and the answer of `/models/apps/{app}/languages`. Each is a short
 * language code. With none chosen, the list is empty.
 */
export interface AppLanguages {
  /**
   * @maxItems 40
   */
  languages: string[];
}
/**
 * `GET /models`.
 */
export interface ModelsAnswer {
  providers: ProviderSummary[];
  cards: ModelCard[];
  roles: Roles;
  /**
   * The cards apps were given by hand, by app id.
   */
  apps: {
    [k: string]: AppCards;
  };
  effective: Effective;
  /**
   * The card each kind runs on while no role names one.
   */
  recommended: Recommended;
  /**
   * The choice of each kind for each enabled app, by app id; the kind of
   * an app's agent is chosen for the agent's need.
   */
  appEffective: {
    [k: string]: AppEffective;
  };
}
/**
 * One provider as `GET /models/providers` and `GET /models` list it: its
 * status, and the fields a person may edit on it. A key is never among
 * them; `hasKey` says whether the keychain holds one.
 */
export interface ProviderSummary {
  id: string;
  kind: ProviderKind;
  label: string;
  location: ModelLocation;
  status: ProviderStatus;
  /**
   * The upstream's own words, rendered as quoted untrusted text.
   */
  message?: string;
  checkedAt: number;
  hasKey: boolean;
  baseUrl?: string;
  /**
   * The window every card of this provider takes when the provider
   * publishes none, as the person entered it.
   */
  contextTokens?: number;
  /**
   * What an endpoint that only lists its models cannot say, so the
   * person does: whether its models take tool definitions and images.
   */
  tools?: boolean;
  vision?: boolean;
  remote?: RemoteServer;
  /**
   * A Server of the linked account, kept only while it is on the account.
   */
  account: boolean;
  /**
   * This machine's own Server reports its iroh endpoint id.
   */
  endpointId?: string;
  /**
   * A Server's id, from its greeting, local or paired: the `distinct_id`
   * of its usage events and the `server_id` of a desktop's message it
   * answered. Other providers have none.
   */
  serverId?: string;
}
/**
 * A Server on another computer: the endpoint id dialled over iroh, and
 * the computer's name, as the person was shown it when they added it or
 * as the network's mDNS states it in `GET /models/providers/nearby`.
 */
export interface RemoteServer {
  endpointId: string;
  name: string;
}
/**
 * One model card: `<provider>/<model>`, what it answers on and the window
 * one request gets, as its provider publishes them. A card with no window
 * is listed and cannot run.
 */
export interface ModelCard {
  id: string;
  kind: ModelKind;
  provider: string;
  label: string;
  contextTokens?: number;
  params?: number;
  /**
   * The size of the model's files, where its provider states it.
   */
  sizeBytes?: number;
  /**
   * The Hugging Face task words of the model, where its provider
   * states them.
   */
  tasks?: string[];
  /**
   * What a transcription model's card and file state about it, where its
   * provider states it.
   */
  speech?: SpeechFacts;
  vision?: boolean;
  tools?: boolean;
  /**
   * Whether the model reasons before it answers, where its provider
   * states it.
   */
  reasoning?: boolean;
  /**
   * The levels the model thinks at, least first, where its provider
   * states them.
   *
   * Items: How much a model thinks before it answers, least first: `none` is Off and
   * `max` thinks with no limit. A model that lacks a level runs at the
   * nearest one it has, the higher of two as near. The inference contract's
   * `Reasoning`: a Server's `reasoning_effort` takes the same words.
   */
  reasoningLevels?: Reasoning[];
  /**
   * The level the model thinks at when a request names none, where its
   * provider states it.
   */
  reasoningLevel?: Reasoning;
  /**
   * The job kinds the card runs, by kind word, each with the input it
   * takes.
   */
  jobs?: {
    /**
     * One job kind a card runs: the input it takes, a JSON Schema object, as
     * the inference contract's `JobSpec` states it. A property of
     * `"format": "asset"`, alone or as the items of an array, takes the id of
     * an asset its app holds, whose media type fits the property's
     * `contentMediaType`.
     */
    [k: string]: JobSpec;
  };
  /**
   * The completion options a chat card's provider reads; a completion
   * that names another is refused before it is sent.
   */
  options?: CompletionOption[];
  location: ModelLocation;
  state: CardState;
  /**
   * The model's publisher as a Server resolves it; cards of other
   * providers have none.
   */
  identity?: ModelIdentity;
  /**
   * Why an unavailable card cannot run, or why the last download of an
   * absent one failed, in its provider's words, where the provider
   * states it.
   */
  reason?: string;
  /**
   * What loading the card's model, or a job of it, takes now, where a
   * Server plans it.
   */
  memory?: MemoryPlan;
  /**
   * How much of a downloading card's model has arrived, where its
   * Server reports it.
   */
  progress?: DownloadProgressBytes;
  /**
   * For an adapter whose Server states them, the cards of the models it fits.
   */
  fits?: string[];
  /**
   * For an adapter whose Server states them, its prompt trigger words.
   */
  triggers?: string[];
  /**
   * The name of a licence that limits commercial use, where a Server's
   * recommendation states one.
   */
  limitingLicense?: string;
  /**
   * How an embedding card's inputs are written, where its Server's
   * recommendation states it; a card that states none takes its texts
   * as they are.
   */
  embedding?: Embedding;
}
/**
 * How an embedding model's inputs are written. Each template holds
 * `{text}` where the text goes, and a document's `{title}` where the
 * document's title goes; a template ends with the model's end token where
 * its file's tokenizer adds none.
 */
export interface Embedding {
  /**
   * A search's words.
   */
  query: string;
  /**
   * A passage of a document with a title.
   */
  document: string;
  /**
   * A passage of a document with no title, where it is not `document`
   * with an empty title.
   */
  untitled?: string;
  /**
   * The length its vectors are cut to, where it is used shorter than it
   * embeds.
   */
  dimensions?: number;
}
/**
 * The card each kind runs on and the utility card the core's own work
 * (folds, titles, reviews) runs on, by role word, in the order they were
 * set.
 */
export interface Roles {
  [k: string]: string;
}
/**
 * The card one app runs each kind on, where a person chose one for it,
 * by kind word, in the order they were set.
 */
export interface AppCards {
  [k: string]: string;
}
/**
 * The card each kind and the utility role run on outside any app, by
 * role word: `chat`, every kind a card answers on, a role names or an
 * app needs, then `utility`.
 */
export interface Effective {
  [k: string]: EffectiveModel;
}
/**
 * The card each kind `Effective` names runs on while no role names one,
 * whatever role is set, by kind word: among the usable cards of the kind,
 * the one a Server recommends for its computer, else the first whose
 * computer holds it with room to spare for everything else; null where
 * none is.
 */
export interface Recommended {
  [k: string]: string | null;
}
/**
 * One app's choice of each kind `Effective` names, by kind word.
 */
export interface AppEffective {
  [k: string]: AppEffectiveModel;
}
/**
 * A model this computer asked a paired Server to install, as
 * `GET /models/installs` lists it: its card, which may be listed nowhere yet, that
 * Server, the name the Server shows the model under, the app it is for, where the
 * Server's newest plan for it stands, and why a failed plan failed.
 */
export interface PairedInstall {
  card: string;
  server: string;
  label: string;
  app?: string;
  /**
   * Where an installation plan of a Server stands: the inference contract's
   * `PlanState`.
   */
  state: PlanState;
  reason?: string;
}
/**
 * A Hearthscale Server this computer names, as `ctx.models.servers` and
 * `GET /models/servers` list it: its id, which the ids of its cards start
 * with; its name; whether it is this computer's own; and whether it
 * serves now, with its words where it does not.
 */
export interface ModelServer {
  id: string;
  name: string;
  here: boolean;
  status: ProviderStatus;
  message?: string;
}
/**
 * `GET /model-api`, `PUT /model-api` and `POST /model-api/token`: the
 * person's switch, the address the programs reach, what keeps the model
 * API from working as the switch says, the token every request carries,
 * the models it serves now and the coding tools `hearthscale launch`
 * starts.
 */
export interface ModelApiState {
  /**
   * Off until the person turns it on; while it is off the port is
   * closed.
   */
  on: boolean;
  /**
   * `http://127.0.0.1:<port>`; the OpenAI routes hang off its `/v1`.
   */
  address: string;
  /**
   * Why the port does not listen as the switch says, such as another
   * program that holds it, or why the model API's file or token could
   * not be read.
   */
  problem?: string;
  /**
   * None before the model API is first turned on.
   */
  token?: string;
  models: ModelApiModel[];
  tools: ModelApiTool[];
}
/**
 * One model the model API serves: the id a request names, the name the
 * model shows under, and the name of the device whose Server runs it. The
 * id is given the first time the model API names the model and kept from
 * then on: the model's name in lower case, each run of characters other
 * than ASCII letters, digits, `.` and `_` one hyphen, and for a model on
 * another device `@` and that device's name made the same way, with `-2`,
 * `-3` and on before the `@` where another model holds the id.
 */
export interface ModelApiModel {
  id: string;
  name: string;
  device: string;
  /**
   * The tokens one request may hold: the context the model is loaded
   * with on its Server, or else the one that Server plans to load it
   * with in the memory free now; none where the Server states none.
   */
  contextTokens?: number;
}
/**
 * A coding tool `hearthscale launch` starts on the model API: the word
 * the command takes, and the tool's name.
 */
export interface ModelApiTool {
  tool: string;
  name: string;
}
/**
 * `GET /model-api/launch?tool=<tool>&model=<id>`: what a terminal runs,
 * in the folder the person chose, to start a coding tool on a model:
 * this device's platform program, by its full path, with
 * `launch <tool> --model <id>`.
 */
export interface ModelApiLaunch {
  program: string;
  args: string[];
}
/**
 * A search of a Hearthscale Server's Discover: the words it looks for,
 * where there are any, the kind of model it lists, and its order,
 * trending first where it names none.
 */
export interface HubSearch {
  search?: string;
  task: DiscoverTask;
  /**
   * The order of a Discover search: the inference contract's `HubSort`.
   */
  sort?: HubSort;
  /**
   * The short codes of the languages a speech model must hear, with commas
   * between them.
   */
  language?: string;
}
/**
 * The body of `POST /apps/{id}/models/install`, which a window sends for
 * a view of the app on a press inside it, or for itself on a press of
 * its own.
 */
export interface ModelInstall {
  target: InstallTarget;
}
/**
 * A file of a Hugging Face repository to install on a Hearthscale Server,
 * as its Discover lists the repository: the Server, by its id; the kind
 * the app runs the model as, which names the install on that Server; the
 * repository and the file; the vision projector where the file has more
 * than one to choose from; and a file for each companion role the
 * repository does not supply.
 */
export interface HubInstall {
  server: string;
  kind: ModelKind;
  repo: string;
  file: string;
  projector?: string;
  companions?: HubCompanion[];
}
/**
 * The answer of an install an app asked for: the card the model installs
 * as, once the person allowed it, or null where they did not.
 */
export interface ModelInstalled {
  card: string | null;
}
/**
 * The body of `POST /models/dictations`: the app whose transcription
 * card hears the dictation, and the language spoken where the person
 * names one.
 */
export interface NewDictation {
  app: string;
  language?: string;
}
/**
 * A dictation as it opened: its id, which names it on its routes and its
 * events.
 */
export interface DictationOpened {
  id: string;
}
/**
 * One token of an answer: its text, its log probability, and the
 * likeliest tokens the model weighed in its place, as many as the
 * request's `topLogprobs` asks.
 */
export interface TokenLogprob {
  token: string;
  logprob: number;
  top: TokenAlternative[];
}
/**
 * A token the model weighed in another's place, with its log
 * probability.
 */
export interface TokenAlternative {
  token: string;
  logprob: number;
}
/**
 * What `net.fetch` takes.
 */
export interface FetchParams {
  url: string;
  method?: string;
  headers?: {
    [k: string]: string;
  };
  body?: string;
  /**
   * The longest the request may take, its redirects included, in
   * milliseconds: 1 to 600000.
   */
  timeoutMs?: number;
}
/**
 * What `net.fetch` answers: `url` is the address that answered, after
 * the redirects.
 */
export interface FetchAnswer {
  status: number;
  headers: {
    [k: string]: string;
  };
  body: string;
  url: string;
}
/**
 * One statement of a batch.
 */
export interface DbStatement {
  sql: string;
  params?: DbParams;
}
/**
 * What a statement changed: the rows, and the row id it last inserted.
 */
export interface DbChange {
  changes: number;
  lastInsertRowid: number;
}
/**
 * One account as a window lists it: the apps it is attached to, those
 * of them whose sign-in ended and needs a new one, and the servers it
 * reaches.
 */
export interface AccountListing {
  id: string;
  provider: string;
  providerName: string;
  name: string;
  apps: string[];
  lapsed: string[];
  hosts: string[];
}
/**
 * An account as an app it is attached to reads it: its kind, its name,
 * the servers it reaches, and whether the app's sign-in of it ended and
 * needs a new one. No other app's use of it shows.
 */
export interface AppAccount {
  id: string;
  provider: string;
  providerName: string;
  name: string;
  hosts: string[];
  lapsed: boolean;
}
/**
 * What `net.connect` and `net.startTls` answer.
 */
export interface Conn {
  conn: string;
  state: ConnState;
}
/**
 * The body of `POST /models/complete` and of one model call of a turn.
 */
export interface CompletionRequest {
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  /**
   * JSON against this schema, sent to the runtime as its structured
   * output request; a runtime without the feature refuses with its own
   * reason.
   */
  format?: CompletionFormat;
  sampling?: Sampling;
  /**
   * How much a model thinks before it answers, least first: `none` is Off and
   * `max` thinks with no limit. A model that lacks a level runs at the
   * nearest one it has, the higher of two as near. The inference contract's
   * `Reasoning`: a Server's `reasoning_effort` takes the same words.
   */
  reasoning?: Reasoning;
  /**
   * Asks for the same answer to the same request as far as the runtime
   * allows: a fixed seed, and on a Hearthscale Server the whole prompt
   * read again rather than partly from an earlier request's cache.
   */
  repeatable?: true;
  /**
   * The context, in tokens, the request needs at least: a Hearthscale
   * Server loads the model with at least this many, or refuses the
   * request in words before it runs. Other providers serve the window
   * they have.
   */
  context?: number;
  /**
   * A usable chat card an app's own completion runs on; absent, the
   * card the app runs chat on. A turn's model call names none.
   */
  model?: string;
  /**
   * What an app's own completion asks of the runtime beyond its
   * sampling. A turn's model call names none.
   */
  options?: CompletionOptions;
}
/**
 * One message of a request, in the OpenAI v1 roles.
 */
export interface ChatMessage {
  role: ChatRole;
  content: ChatContent;
  toolCalls?: ToolCall[];
  toolCallId?: string;
  /**
   * The reasoning of a reply of the turn the request continues.
   */
  reasoning?: string;
}
/**
 * One tool as a model sees it.
 */
export interface ToolDefinition {
  name: string;
  description: string;
  /**
   * JSON Schema for the arguments object.
   */
  parameters: {
    [k: string]: unknown;
  };
}
/**
 * The structured output a request asks for.
 */
export interface CompletionFormat {
  name?: string;
  schema: {
    [k: string]: unknown;
  };
}
/**
 * What a completion asks of the runtime beyond its sampling. Each option
 * runs only on a card whose `options` names it.
 */
export interface CompletionOptions {
  /**
   * The log probability of each token of the answer, on the text
   * frames.
   */
  logprobs?: boolean;
  /**
   * How many of the likeliest other tokens each token names, with
   * `logprobs`.
   */
  topLogprobs?: number;
  /**
   * Samples among this many likeliest tokens only; 0 turns it off.
   */
  topK?: number;
  /**
   * Leaves out every token less likely than this share of the likeliest
   * one.
   */
  minP?: number;
  /**
   * A GBNF grammar the answer follows; a request with `format` names
   * none.
   */
  grammar?: string;
  /**
   * Texts that end the answer where it would write them.
   *
   * @minItems 1
   */
  stop?: string[];
  /**
   * The sampler's seed: the same request with the same seed gives the
   * same answer as far as the runtime allows.
   */
  seed?: number;
}
/**
 * One entry of the catalogue, seen from the calling app: a tool another
 * app offers, a connector's tool, a skills folder, an event an app
 * offers, or a tool a Marketplace listing promises.
 */
export interface CapabilityEntry {
  /**
   * `app:<id>/<name>`, also for a tool one of the app's MCP servers
   * serves, `app:<id>/events:<name>` for an event, or
   * `connector:<id>/<tool>`.
   */
  id: string;
  /**
   * The name the model uses: `<source>_<name>`, with an MCP tool name
   * made one a model API takes.
   */
  name: string;
  kind: CapabilityKind;
  source: string;
  sourceName: string;
  title: string;
  /**
   * The transcript mark an app's manifest names for the tool.
   */
  icon?: ChatIconRole;
  description: string;
  /**
   * A tool's input, or the data an event carries; absent for a
   * listing and for an app whose enable card is unanswered.
   */
  parameters?: {
    [k: string]: unknown;
  };
  /**
   * The object schema of the tool's structured result, when it declares
   * one.
   */
  output?: {
    [k: string]: unknown;
  };
  pin?: string;
  mutating: boolean;
  outbound: boolean;
  state: CapabilityState;
  reason?: string;
  /**
   * Whether the calling app may call it: always for an app's tool, the
   * person's attachment for a connector's.
   */
  attached: boolean;
  /**
   * Who may call an MCP tool, as its server's `_meta.ui.visibility`
   * names them. Absent, both.
   */
  visibility?: ToolVisibility[];
}
/**
 * The prompt as the next turn will send it, for the harness view.
 */
export interface HarnessView {
  model: string;
  contextTokens: number;
  layers: PromptLayer[];
  tools: ToolCost[];
  deferred: FoundTools;
  /**
   * The block the next turn will fence on its newest message.
   */
  turnBlock: string;
  prefixHash: string;
  estimate: ContextEstimate;
  spent: SpentTokens;
  roots: SessionRoot[];
  /**
   * The running turn's limits, none while no turn runs or while its
   * agent sets none.
   */
  budget?: TurnBudget;
}
/**
 * One layer of a prompt: its text, its cost by the estimator, and
 * whether its ceiling cut it.
 */
export interface PromptLayer {
  name: string;
  text: string;
  tokens: number;
  cut: boolean;
}
/**
 * What one tool's definition costs the window.
 */
export interface ToolCost {
  name: string;
  tokens: number;
}
/**
 * The deferred tools a session's searches found.
 */
export interface FoundTools {
  found: string[];
}
/**
 * The estimator's count of what the next request sends, the reply it
 * reserves, and where the fold starts.
 */
export interface ContextEstimate {
  prompt: number;
  history: number;
  reserve: number;
  fold: number;
}
/**
 * What a conversation's requests have spent, by the log.
 */
export interface SpentTokens {
  tokens: number;
  rounds: number;
}
/**
 * Each limit a running turn's agent sets, with what the turn spent of it.
 */
export interface TurnBudget {
  tokens?: Spending;
  rounds?: Spending;
}
export interface Spending {
  spent: number;
  limit: number;
}
export interface SkillIndex {
  skills: SkillRow[];
  collisions: SkillCollision[];
}
/**
 * One skill folder the index carries.
 */
export interface SkillRow {
  name: string;
  /**
   * The name in words: "summarise-notes" is "Summarise notes".
   */
  title: string;
  description: string;
  /**
   * The folder that holds SKILL.md.
   */
  path: string;
  source: SkillSource;
  app?: string;
  /**
   * False once the person switched the skill off: no agent carries it
   * and no composer offers it.
   */
  enabled: boolean;
}
/**
 * One name declared twice: which owner's copy the index carries. An
 * owner is an app id, or `user` for the person's own folder.
 */
export interface SkillCollision {
  name: string;
  kept: string;
  dropped: string[];
}
/**
 * One skill with the whole text of its `SKILL.md`.
 */
export interface SkillDetail {
  skill: SkillRow;
  text: string;
}
export interface MemoryState {
  /**
   * The Memory switch: off, no agent gets a memory root.
   */
  enabled: boolean;
  /**
   * The apps whose agents keep notes in every conversation: outside a
   * project, in the app's user-wide store.
   */
  userWide: string[];
  stores: MemoryStore[];
}
/**
 * One memory store: an app's notes for one project, or its user-wide
 * notes outside any project.
 */
export interface MemoryStore {
  app: string;
  /**
   * `project-<id>` or `user`.
   */
  scope: string;
  project: string | null;
  path: string;
  files: MemoryFile[];
}
/**
 * One file of a memory store, as the Memory page lists it.
 */
export interface MemoryFile {
  /**
   * The path inside the store.
   */
  name: string;
  bytes: number;
  updatedAt: string;
  /**
   * Whether a previous version is kept, so the last change can be
   * undone.
   */
  previous: boolean;
}
/**
 * `GET /levels`: the global level, the apps that set their own, and why
 * Auto cannot run now, while no model resolves for the utility role that
 * reviews for it.
 */
export interface LevelState {
  global: PermissionLevel;
  apps: {
    [k: string]: PermissionLevel;
  };
  autoUnavailable?: string;
}
/**
 * One connector as `GET /connectors` lists it.
 */
export interface ConnectorInfo {
  config: ConnectorConfig;
  state: ConnectorState;
  error?: string;
  tools: ConnectorTool[];
  /**
   * The apps the connector is attached to.
   */
  bindings: ConnectorBinding[];
  /**
   * Set while the catalogue lists another version of the package this
   * connector was installed from, until that version is installed.
   */
  registryChanged?: boolean;
  /**
   * The version its `app.json` declares; none for a connector configured
   * by address.
   */
  version?: string;
  /**
   * The icon its `app.json` declares.
   */
  icon?: SchemedIcon;
}
/**
 * One connector as `<data>/connectors.json` records it: written from the
 * one MCP server of a connector's `app.json`, or by the person.
 */
export interface ConnectorConfig {
  id: string;
  /**
   * The name people see: the one its `app.json` declares, or the one the
   * person gave it.
   */
  name: string;
  transport: ConnectorTransport;
  enabled: boolean;
  /**
   * Environment variable → keychain reference; the reference must match
   * `connector:<own id>/…`.
   */
  envSecrets?: {
    [k: string]: string;
  };
  /**
   * The remote endpoints a stdio server talks to; its environment can
   * reach nothing else.
   */
  endpoints?: string[];
  /**
   * A pre-registered OAuth client id, when the server issued one.
   */
  clientId?: string;
  /**
   * The space-separated scope every authorization request for this
   * connector asks for. It wins over the scope a `WWW-Authenticate`
   * challenge names.
   */
  scope?: string;
  /**
   * The endpoints of a server that publishes no OAuth metadata, from its
   * package: a sign-in uses them with `clientId` in place of discovery.
   */
  oauth?: OAuthEndpoints;
}
/**
 * One tool as the connector's page and the bulk card list it. `pinned`
 * means the person accepted this name with this description; an unpinned
 * tool is pending and reaches no agent.
 */
export interface ConnectorTool {
  name: string;
  description: string;
  pinned: boolean;
  /**
   * Set while the person has switched this tool off: it is never pinned
   * and never offered again as new.
   */
  off: boolean;
  /**
   * Only the server's own read-only declaration lowers this.
   */
  mutating: boolean;
}
/**
 * One connector attached to one app, the person's act.
 */
export interface ConnectorBinding {
  app: string;
  connector: string;
  /**
   * Switched off for the app: it gets none of the connector's tools, and
   * the attachment and its grant stay.
   */
  disabled?: true;
  /**
   * Loaded for the app: the connector's tools ride every request of its
   * agent as the agent's own, beside the bridge.
   */
  loaded?: true;
}
/**
 * An icon as a data URL per scheme.
 */
export interface SchemedIcon {
  light: string;
  dark: string;
}
/**
 * One MCP server an app's manifest names, as `GET /apps/:id/servers` lists
 * it: its address or entry, its state, and the tools the app waits to take
 * as they are now.
 */
export interface AppServerInfo {
  server: string;
  state: ConnectorState;
  error?: string;
  pending: string[];
}
/**
 * A secret an MCP server's `env` names, and whether this computer's
 * keychain holds a value for it; the value never leaves the keychain.
 */
export interface SecretSlot {
  name: string;
  set: boolean;
}
/**
 * A service an app is signed in to, `GET /apps/:id/logins`.
 */
export interface AppSignIn {
  issuer: string;
  scopes: string[];
  since: string;
}
/**
 * What an app the catalogue holds no more left on this machine.
 */
export interface AppLeftover {
  id: string;
  /**
   * The name the app's manifest gave when the person removed it; none
   * for an app whose folder went another way.
   */
  name?: string;
  consent: boolean;
  appData: boolean;
  grants: number;
  level: boolean;
  /**
   * The app's secrets and sign-ins the keychain still holds.
   */
  secrets: number;
}
/**
 * `GET /apps/:id/environment`: the kind, what it enforces, the mounts a
 * backend gets now, the hosts the manifest declares, and the backend
 * that runs now.
 */
export interface AppEnvironment {
  kind: EnvironmentKind;
  enforces: Enforcement;
  mounts: Mount[];
  network: string[];
  host?: RunningHost;
  /**
   * The bytes the app keeps on this computer: its data folder, its
   * database included, and the assets it holds itself.
   */
  space: number;
}
/**
 * One folder or file an app's backend reaches, by the handle its channel
 * names.
 */
export interface Mount {
  handle: string;
  path: string;
  mode: MountMode;
}
/**
 * The backend of an app that runs now.
 */
export interface RunningHost {
  pid: number;
  since: string;
}
/**
 * A project: one folder under its app's workspace and the instructions
 * its sessions read.
 */
export interface ProjectRecord {
  id: string;
  app: string;
  name: string;
  instructions: string;
  rank: number;
  createdAt: string;
  folder: string;
}
/**
 * One extension an enabled app's backend reads for the read tool.
 */
export interface ReaderClaim {
  app: string;
  format: string;
  extension: string;
  /**
   * Whether the reader serves every app, through a `reader` grant.
   */
  promoted: boolean;
  /**
   * Whether the app's backend has registered the reader right now.
   */
  live: boolean;
}
/**
 * What `GET /market` answers.
 */
export interface MarketListing {
  entries: MarketEntry[];
  fetchedAt: string | null;
  /**
   * The ids this machine took from the catalogue.
   */
  installed: string[];
}
/**
 * A package with an `app.json`: its artifact, the kind its manifest
 * makes, which decides how it installs, its manifest major, and every
 * consent fact the enable card asks for, so the listing cannot promise
 * less than the installer enables.
 */
export interface MarketPackageEntry {
  id: string;
  name: string;
  version: string;
  description: string;
  payment: PaymentKind;
  author: string;
  homepage: string;
  /**
   * GitHub's SPDX id for the repository's licence, or "Other".
   */
  license: string;
  /**
   * The asset on the publisher's release.
   */
  url: string;
  sha256: string;
  bytes: number;
  icon: ListedIcon;
  /**
   * The addresses of the pictures under `screenshots/` at the release
   * tag, at most ten.
   */
  screenshots: string[];
  /**
   * The address of `cover.webp`, `cover.png` or `cover.jpg` at the
   * release tag: the wide picture the listing wears where it is
   * featured. Only a listing with one can be featured.
   */
  cover?: string;
  /**
   * The address of the README at the release tag.
   */
  readme: string;
  source: ListingSource;
  publishedAt: string;
  updatedAt: string;
  /**
   * Drawn large above the grid; written by an admin.
   */
  featured?: true;
  /**
   * How many times GitHub served the listing's asset, over every
   * release.
   */
  downloads: number;
  /**
   * Absent while nobody has rated the listing.
   */
  rating?: MarketRating;
  kind: ManifestKind;
  /**
   * The major of the app manifest format the package is built for.
   */
  api: number;
  /**
   * The lowest Hearthscale version the package runs on, as its
   * manifest names it.
   */
  hearthscale?: string;
  categories: Category[];
  facts: string[];
  titles: ListedTitles;
  capabilities?: MarketCapabilities;
  /**
   * The sample prompts of the manifest's `examples`, which the listing's
   * page shows.
   */
  examples?: string[];
}
export interface ListedIconPair {
  light: string;
  dark: string;
}
/**
 * Where a listing comes from.
 */
export interface ListingSource {
  /**
   * `owner/name` on GitHub.
   */
  repo: string;
  publisher: string;
  firstPublished: string;
  verified?: VerifiedBuild;
}
/**
 * A build on GitHub's runner that matched the asset.
 */
export interface VerifiedBuild {
  /**
   * The source repository, where it is public.
   */
  repo?: string;
  at: string;
}
/**
 * What the accounts that rated a listing gave it, out of five stars.
 */
export interface MarketRating {
  /**
   * The mean, to one decimal.
   */
  average: number;
  count: number;
}
/**
 * The titles of the tools and the ask kinds a package declares, by the
 * names its facts carry, so a listing names each as the app's own page
 * does.
 */
export interface ListedTitles {
  tools: {
    [k: string]: string;
  };
  asks: {
    [k: string]: string;
  };
}
/**
 * What a listing offers other apps: enough to index and suggest, never a
 * schema.
 */
export interface MarketCapabilities {
  tools: ListedTool[];
}
/**
 * One tool a listing offers other apps, as the scan summarised it.
 */
export interface ListedTool {
  name: string;
  title: string;
  summary: string;
  mutating: boolean;
  outbound: boolean;
}
/**
 * A theme: a folder of sheets the client installs into its own themes
 * directory, with no facts and no api major.
 */
export interface MarketThemeEntry {
  id: string;
  name: string;
  version: string;
  description: string;
  payment: PaymentKind;
  author: string;
  homepage: string;
  /**
   * GitHub's SPDX id for the repository's licence, or "Other".
   */
  license: string;
  /**
   * The asset on the publisher's release.
   */
  url: string;
  sha256: string;
  bytes: number;
  icon: ListedIcon;
  /**
   * The addresses of the pictures under `screenshots/` at the release
   * tag, at most ten.
   */
  screenshots: string[];
  /**
   * The address of `cover.webp`, `cover.png` or `cover.jpg` at the
   * release tag: the wide picture the listing wears where it is
   * featured. Only a listing with one can be featured.
   */
  cover?: string;
  /**
   * The address of the README at the release tag.
   */
  readme: string;
  source: ListingSource;
  publishedAt: string;
  updatedAt: string;
  /**
   * Drawn large above the grid; written by an admin.
   */
  featured?: true;
  /**
   * How many times GitHub served the listing's asset, over every
   * release.
   */
  downloads: number;
  /**
   * Absent while nobody has rated the listing.
   */
  rating?: MarketRating;
  kind: ThemeKind;
  theme: ThemeAxes;
}
/**
 * The axes a theme's folder supplies.
 */
export interface ThemeAxes {
  shape: boolean;
  light: boolean;
  dark: boolean;
  icons: boolean;
  font: boolean;
}
/**
 * What `POST /market/refresh` answers: 200 replaced the entries, 304
 * confirmed the ones in hand.
 */
export interface MarketRefresh {
  status: 200 | 304;
  fetchedAt: string;
}
/**
 * What a call the shell makes of an app's own tool answers a window: a
 * quick action of its rail button, or a button of its settings. `view`
 * names the view that renders the result.
 */
export interface AppCallResult {
  content: Content[];
  structured?: Structured;
  view?: ViewRef;
}
/**
 * `GET /mentions?q=` answers one group per enabled app that declares
 * `mentions`, with the items its tool answered.
 */
export interface MentionGroup {
  app: string;
  items: MentionItem[];
}
/**
 * What `POST /opens` answers: the view surface that opens the file and
 * the file as that view receives it.
 */
export interface FileOpened {
  app: string;
  surface: string;
  file: OpenedFile;
}
/**
 * What `POST /opens` answers when no enabled app opens the file.
 */
export interface NoOpener {
  app: null;
}
/**
 * What `POST /opens/link` answers for a link
 * `hearthscale://open?app=<id>&surface=<id>&path=<address>`.
 */
export interface LinkOpen {
  app: string;
  surface: string;
  path?: string;
}
/**
 * One folder as `GET /fs/list` answers it.
 */
export interface FsListing {
  path: string;
  /**
   * The drive or volume the path sits on, where walking up ends.
   */
  root: string;
  dirs: string[];
  files: string[];
}
/**
 * The head of one file as `GET /fs/read` answers it.
 */
export interface FsRead {
  path: string;
  size: number;
  binary: boolean;
  text?: string;
  /**
   * Set when the text holds only the file's first part.
   */
  cut?: true;
}
/**
 * What `/fs/find` answers: paths inside the roots of the target, best
 * match first.
 */
export interface FoundFiles {
  entries: FoundEntry[];
  truncated: boolean;
}
/**
 * One path `/fs/find` found: the handle of the root it lies in, the name
 * of that root's folder, and the path relative to it.
 */
export interface FoundEntry {
  root: string;
  folder: string;
  path: string;
  dir: boolean;
}
/**
 * What one repository answers about itself.
 */
export interface VcsRepo {
  root: string;
  /**
   * The checked-out branch, empty where HEAD is detached.
   */
  branch: string;
}
export interface VcsRefs {
  current: string;
  branches: string[];
}
/**
 * One scope's patch.
 */
export interface VcsDiff {
  patch: string;
  /**
   * The cap cut the patch; what came back is whole files up to the cut.
   */
  truncated: boolean;
  /**
   * How many changed files the patch leaves out because they lie in the
   * deny-read set.
   */
  hidden: number;
}
/**
 * One file whole, as a scope's new side holds it.
 */
export interface VcsFile {
  text: string;
}
/**
 * `GET /vcs/log`: the commits of the current branch that a base does not
 * hold, newest first.
 */
export interface VcsLog {
  commits: VcsCommit[];
  /**
   * The branch holds more commits than the log answers.
   */
  truncated: boolean;
}
/**
 * One commit as a log lists it.
 */
export interface VcsCommit {
  /**
   * The commit's full id.
   */
  sha: string;
  /**
   * The first line of its message.
   */
  subject: string;
  author: string;
  /**
   * When it was made, as an ISO 8601 date.
   */
  date: string;
}
/**
 * One terminal as `POST /terminals` answers it and as its stream's first
 * frame carries it.
 */
export interface TerminalSnapshot {
  id: string;
  /**
   * The app whose window the terminal was opened in.
   */
  app: string;
  /**
   * The folder the shell started in.
   */
  cwd: string;
  /**
   * The shell's own name: PowerShell, zsh, bash.
   */
  shell: string;
  status: TerminalStatus;
  /**
   * The scrollback, capped at the line ring.
   */
  history: string;
  exitCode: number | null;
}
/**
 * What a view may reach, for the host that frames it.
 */
export interface ViewPolicy {
  /**
   * `connect-src`: fetch, XHR and WebSocket.
   */
  connectDomains: string[];
  /**
   * Scripts, styles, pictures, fonts and media.
   */
  resourceDomains: string[];
  /**
   * `frame-src`: the documents the view may frame.
   */
  frameDomains: string[];
  permissions: ViewPermission[];
}
/**
 * `POST /views/instances`: the instance a window names on the view's
 * behalf, and what it needs to frame the view: its title, the sizes it
 * may take, what it may reach, the `uses` of its app, which gate the
 * extensions it calls, its app's settings when the app declares any, and
 * whether a `ui://` view's server asks for the host's border.
 */
export interface HostedView {
  instance: string;
  /**
   * The address of the app's own package files under `assets/`, which
   * its view fetches, streams and loads worklets from; a worker starts
   * from the bytes of its file as a `blob:` address.
   */
  assets: string;
  /**
   * The address an asset the view's conversation references, or else
   * its app holds, streams from: this address and the asset's id, read
   * whole or by one byte range, by `fetch` or as the source of a
   * picture, a sound or a video. It answers while the view is hosted.
   */
  assetBytes: string;
  /**
   * The address a file of the app's data folder streams from: this
   * address and the file's path inside the folder, its parts joined by
   * `/` and each percent-encoded, read whole or by one byte range, by
   * `fetch` or as the source of a picture, a sound or a video. It answers
   * while the view is hosted.
   */
  dataBytes: string;
  /**
   * The path of the app's data folder on the platform's machine, which
   * its view reads with `hearthscale/fs/*`.
   */
  data: string;
  title: string;
  sizes: ViewSize[];
  policy: ViewPolicy;
  uses: Uses[];
  settings?: SettingValues;
  prefersBorder?: boolean;
}
/**
 * `GET /account`: local state only, answered offline.
 */
export interface AccountState {
  linked: boolean;
  /**
   * The approval URL while a link is in flight, and null otherwise.
   */
  linking: string | null;
  /**
   * The account service's origin.
   */
  origin: string;
}
/**
 * `GET /account/directory`.
 */
export interface AccountDirectory {
  account: AccountIdentity;
  devices: AccountDevice[];
}
/**
 * The account: its usage id and its own name. The usage id is a random id
 * that the account's usage events carry as `account_id`, never the
 * account's own id or its email.
 */
export interface AccountIdentity {
  id: string;
  name: string;
}
/**
 * One device on the account. The name comes from another machine, so a
 * surface renders it as plain text.
 */
export interface AccountDevice {
  endpointId: string;
  kind: DeviceKind;
  name: string;
  self: boolean;
  /**
   * The endpoint id of the other program on the same computer; null for
   * none.
   */
  partner: string | null;
}
/**
 * One block a view pushed with `ui/update-model-context`, as a chip of the
 * window that hosts the view: the app and the instance it came from, its
 * label, the block's `openai/title`, and the block. With `slot`, the
 * chip is aimed at that `chat` or `composer` slot of its view alone: it
 * shows on that slot's composer and rides only a message sent there, to
 * a conversation of its app.
 */
export interface ContextChip {
  id: string;
  app: string;
  instance: string;
  title?: string;
  slot?: string;
  block: ContentBlock;
}
/**
 * One MCP content block as a view sent it, or an update's structured
 * content as a block of type `structured`.
 */
export interface ContentBlock {
  type: string;
  [k: string]: unknown;
}
/**
 * One session as `GET /sessions` lists it: its record, its agent's display
 * name, its own name else the app's, and the card its next turn runs on
 * by the daemon's rule.
 */
export interface Session {
  id: string;
  app: string;
  appVersion: string;
  agent: string;
  project?: string;
  startedBy?: PrincipalRef;
  title: string;
  preview: string;
  /**
   * The card the next turn uses, when a person chose one.
   */
  model?: string;
  /**
   * The level the next turn thinks at, when a person chose one and the
   * model lists two or more levels.
   */
  reasoning?: Reasoning;
  /**
   * The id of the index's place the agent's `file_search` reads in, when a
   * person chose one.
   */
  place?: string;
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
  /**
   * On a helper: the parent's `spawn_agent` call that started it.
   */
  spawnedByCall?: string;
  authoritySession: string;
  spent: SpentTokens;
  roots: SessionRoot[];
  lastTurn?: LastTurn;
  /**
   * The programs running now, each with the `exec` call that started
   * it.
   */
  cells: SessionCell[];
  /**
   * The commands running in the background now, each with the `bash`
   * call that started it.
   */
  processes: SessionProcess[];
  agentName: string;
  effective: EffectiveModel;
}
/**
 * The turn a session ended last, and why.
 */
export interface LastTurn {
  id: string;
  stopReason: StopReason;
}
/**
 * A `chat` or `composer` slot of one view a window hosts: the view's
 * instance and the slot's id.
 */
export interface ChipSlot {
  instance: string;
  id: string;
}
/**
 * The words of the reply a turn is writing now, as far as they were
 * kept: the session's one reply file, written again as they grow and gone
 * once the reply is in the log, so a crash keeps them.
 */
export interface ReplyDraft {
  turn: string;
  partId: string;
  text: string;
}
/**
 * A person's answer to a card: the option they chose, or a refusal, with
 * what a pick, a question or a form adds.
 */
export interface AskAnswer {
  allow: boolean;
  option?: string;
  /**
   * What the person picked for a pick option.
   */
  path?: string;
  /**
   * The person's own words, answering a `question` card.
   */
  text?: string;
  /**
   * The form's values, answering an `elicitation` card.
   */
  content?: {
    [k: string]: unknown;
  };
}
/**
 * The body of `POST /asks/:id/previews`: one resource a field of an open
 * form offers, by the field's name and the resource's address. It
 * answers, as `AppCallResult`, what the preview the form's server names
 * for that resource shows.
 */
export interface AskPreviewRequest {
  field: string;
  uri: string;
}
/**
 * `POST /sessions/import`: a conversation another AI app kept, as its
 * words. It becomes a conversation of `app` whose agent reads its history
 * as its own, the replies shown as written by the model `source` names.
 */
export interface ConversationImport {
  app: string;
  title: string;
  /**
   * The app it comes from, by the name the person knows it by.
   */
  source: string;
  /**
   * The person's messages and the replies in turn, the person's first.
   */
  messages: ImportedMessage[];
}
/**
 * One message of an imported conversation.
 */
export interface ImportedMessage {
  role: ImportedRole;
  text: string;
  /**
   * The model that wrote a reply, as the other app names it.
   */
  model?: string;
}
/**
 * A folder on the composer's shelf, which the message attaches to its
 * conversation with this mode.
 */
export interface ShelfFolder {
  path: string;
  mode: MountMode;
}
/**
 * The body of `POST /opens`: a file by its absolute path on the
 * platform's machine, and the app to open it in when several enabled apps
 * open its extension.
 */
export interface FileOpenRequest {
  path: string;
  app?: string;
}
/**
 * The body of `POST /opens/hand`: a view hands another app a file of a
 * folder or a file its app holds, by its absolute path on the platform's
 * machine, or an asset its app holds, to open in `surface`, or else in
 * the app's view surface that opens its kind. It answers the surface and
 * the file as that surface's view receives it. `POST /opens/hand/check`
 * takes the same body and answers the same, and hands nothing.
 */
export interface HandRequest {
  app: string;
  surface?: string;
  file?: string;
  asset?: string;
}
/**
 * The body of `POST /opens/asset`: an asset the person opens in an app
 * whose view surface opens its kind, under the name the window shows it
 * by. It answers the surface and the file as that surface's view receives
 * it.
 */
export interface AssetOpen {
  asset: string;
  app: string;
  name: string;
}
/**
 * The body of `POST /opens/system`: a file or a folder the person opens
 * in the system's own program, by its absolute path on the platform's
 * machine; `app`, the app whose view opens it, which opens its own data
 * folder and the files in it.
 */
export interface SystemOpen {
  path: string;
  app?: string;
}
/**
 * The body of `POST /opens/picked`: files the person picked in the
 * system's dialog for an app, by their absolute paths on the platform's
 * machine. It answers each as an `OpenedFile` of that app.
 */
export interface PickedFiles {
  app: string;
  paths: string[];
}
/**
 * `GET /vcs/diff`: one scope's patch of a repository.
 */
export interface VcsDiffQuery {
  root: string;
  scope: VcsScope;
  /**
   * The ref a `branch` scope compares the current branch against.
   */
  base?: string;
  /**
   * The full id of the commit a `commit` scope reads.
   */
  commit?: string;
  /**
   * Root-relative pathspecs the patch is narrowed to.
   */
  paths?: string[];
}
/**
 * `GET /vcs/file`: one file whole, as a scope's new side holds it, which
 * the diff panel's unmodified runs are read from: the working tree's copy
 * for `working`, the index's for `staged`, `HEAD`'s for `branch` and the
 * commit's for `commit`.
 */
export interface VcsFileQuery {
  root: string;
  scope: VcsScope;
  /**
   * The full id of the commit a `commit` scope reads.
   */
  commit?: string;
  /**
   * Relative to the repository's top, as the patch names it.
   */
  path: string;
}
/**
 * One job an app asks for: the kind, the input the card's schema for
 * the kind takes, the card it runs on where the caller names one, and the
 * folder of one of the app's writable mounts its outputs are written to
 * where it names one.
 */
export interface JobRequest {
  kind: ModelKind;
  input: {
    [k: string]: unknown;
  };
  /**
   * A usable card of the kind; absent, the card the app runs the kind
   * on.
   */
  model?: string;
  save?: MountPath;
}
/**
 * A path inside a mount, as the backend names files: the mount's handle
 * and the path under it.
 */
export interface MountPath {
  root: string;
  path: string;
}
/**
 * The cards an app's backend or view may run a request on or install, as
 * `ctx.models.list` and `hearthscale/models/list` answer them: every card
 * of the kind, the task and the state asked, in catalogue order, the
 * usable ones where no state is asked, and the app's choice of each
 * kind, by kind word.
 */
export interface ModelList {
  cards: ModelCard[];
  chosen: {
    [k: string]: EffectiveModel;
  };
}
/**
 * The body of `POST /models/providers`: an OpenAI-compatible endpoint, or
 * a paired Server named by its endpoint id from the account's directory.
 */
export interface NewProvider {
  kind: NewProviderKind;
  label: string;
  baseUrl?: string;
  contextTokens?: number;
  tools?: boolean;
  vision?: boolean;
  /**
   * Written to the keychain.
   */
  key?: string;
  remote?: RemoteServer;
}
/**
 * The fields a person may write on a provider record.
 */
export interface ProviderPatch {
  label?: string;
  baseUrl?: string;
  contextTokens?: number;
  tools?: boolean;
  vision?: boolean;
  /**
   * Written to the keychain; empty deletes the stored key.
   */
  key?: string;
}
/**
 * The executor's answer to a command: what the command answers the body,
 * or the error it met.
 */
export interface SurfaceResult {
  id: string;
  url?: string;
  title?: string;
  result?: unknown;
  asset?: string;
  shown?: boolean;
  error?: string;
}
/**
 * A theme's `manifest.json`: the id equals the folder's name, and the
 * version is semver, shown and never interpreted.
 */
export interface ThemeManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  payment?: PaymentKind;
}
/**
 * What a tool body answers: content for the model and the view that
 * renders the result.
 */
export interface ToolAnswer {
  content: Content[];
  structured?: Structured;
  /**
   * Values for the view that renders the result, as MCP's result
   * `_meta`; they never reach a model.
   */
  meta?: {
    [k: string]: unknown;
  };
  view?: string;
  /**
   * The model tokens the body spent through `models.complete`, summed
   * by the core.
   */
  usage?: Usage;
}
/**
 * What a surface command answers a body: the page's address and title
 * after the command, a script's value, a screenshot's asset, and whether
 * the tab is in the conversation's panel, where the person sees it, which
 * every answer but `close`'s carries.
 */
export interface SurfaceAnswer {
  url?: string;
  title?: string;
  result?: unknown;
  asset?: string;
  shown?: boolean;
}
/**
 * One session as `sessions.list` lists it.
 */
export interface SessionListing {
  id: string;
  app: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}
/**
 * One session with its entries, as `sessions.open` answers it.
 */
export interface OpenedSession {
  id: string;
  title: string;
  entries: Entry[];
}
/**
 * A conversation `sessions.create` starts: in this app, or in another app
 * under the `sessions.create` grant, for a named agent and in a project.
 */
export interface SessionCreate {
  app?: string;
  agent?: string;
  project?: string;
  title?: string;
  message?: string;
  /**
   * A chat card `models.for` lists for the app.
   */
  model?: string;
}
/**
 * A session's last turn: how it ended, its last reply, and the result its
 * agent answered through `finish`.
 */
export interface TurnOutcome {
  turn: string;
  stopReason: StopReason;
  text: string;
  result?: Structured;
}
/**
 * A document an app puts in the shared index: its source, which names it
 * for the app and replaces what was put under it before, its title, and
 * its text by page.
 */
export interface IndexDocument {
  source: string;
  title?: string;
  pages: IndexPage[];
}
/**
 * One page of a document's text, with its number where the document has
 * pages.
 */
export interface IndexPage {
  text: string;
  page?: number;
}
/**
 * One answer of a search of the shared index: the passage, the document
 * it came from and its page, and how well it answers the query. A
 * passage of a file in a place has the file's absolute path as its
 * source and the place's id; a file that answers by its name alone has
 * a line of its name, folder, size and date as its text.
 */
export interface IndexHit {
  /**
   * Names the passage while it is in the index.
   */
  id: string;
  source: string;
  title?: string;
  page?: number;
  /**
   * What a person calls the page, such as `Slide 4` or a sheet's name.
   */
  label?: string;
  /**
   * The first and the last line of the passage on its page, from 1.
   */
  start?: number;
  end?: number;
  place?: string;
  text: string;
  score: number;
}
/**
 * The answer of `GET /index/status`.
 */
export interface IndexStatus {
  places: IndexPlaceStatus[];
  /**
   * The file whose words are read now.
   */
  reading?: string;
  paused?: IndexPause;
  meanings: IndexMeanings;
}
/**
 * How far the index has read one place.
 */
export interface IndexPlaceStatus {
  place: IndexPlace;
  /**
   * The index walks the place now.
   */
  scanning: boolean;
  /**
   * Every file it found, by name.
   */
  files: number;
  /**
   * The files whose words are searchable.
   */
  read: number;
  /**
   * The files whose words wait to be read.
   */
  waiting: number;
  /**
   * The files it could not read.
   */
  unread: number;
  /**
   * The files kept only in the cloud, which are not downloaded.
   */
  cloud: number;
  /**
   * The pages that hold no text, such as scans.
   */
  blank: number;
  passages: number;
  /**
   * The passages whose meaning is searchable.
   */
  meanings: number;
}
/**
 * One place of the index. The person added it, or an app that may read
 * it asked for it with `ctx.index.watch`, or both; it stays while one of
 * them holds it.
 */
export interface IndexPlace {
  id: string;
  kind: IndexPlaceKind;
  /**
   * The folder's absolute path; a device place has none.
   */
  path?: string;
  /**
   * When the place was added, as an ISO 8601 time.
   */
  added: string;
  person: boolean;
  /**
   * The ids of the apps that asked for the place.
   */
  apps: string[];
}
/**
 * The embedding model the meanings come from, and the Server that runs
 * it.
 */
export interface IndexMeanings {
  model?: string;
  /**
   * The name of the device whose Server makes the meanings.
   */
  server?: string;
  /**
   * Why no meanings are made now.
   */
  unavailable?: string;
  /**
   * While the embedding model changes: the passages the new model has
   * covered, of all. Search uses the earlier model's meanings until it
   * has covered every one.
   */
  switching?: IndexSwitch;
}
export interface IndexSwitch {
  model: string;
  done: number;
  total: number;
}
/**
 * A file the index could not read, or read only in part.
 */
export interface IndexUnread {
  path: string;
  reason: string;
}
/**
 * The body of `POST /index/search`: a search of every place the caller
 * may read, the person's reach for a window and the app's for a view.
 */
export interface IndexSearchRequest {
  query: string;
  /**
   * Ten when none is named.
   */
  limit?: number;
  legs?: IndexLegs;
  /**
   * The id of the one place to search in.
   */
  place?: string;
  /**
   * The query is a phrase a passage holds word for word; only the words
   * leg runs.
   */
  phrase?: boolean;
}
/**
 * The legs a search runs; a search with none named runs each.
 */
export interface IndexLegs {
  words: boolean;
  vectors: boolean;
  rerank: boolean;
}
/**
 * The answer of a search: its hits, best first, and each leg it could
 * not run.
 */
export interface IndexSearch {
  hits: IndexHit[];
  unavailable: IndexUnavailable[];
}
/**
 * A leg the search was asked to run and could not, with the reason.
 */
export interface IndexUnavailable {
  leg: IndexLeg;
  reason: string;
}
/**
 * One enabled app as `apps.list` lists it.
 */
export interface AppListing {
  id: string;
  name: string;
  description: string;
  /**
   * The icon's file in the app's package per colour scheme, which a page
   * loads from `/apps/<id>/ui/<file>`; null when it has none.
   */
  icon: SchemedIcon | null;
  agent: boolean;
  capabilities: string[];
}
/**
 * One chat card an app's sessions may run on, as `models.for` lists it.
 */
export interface ModelListing {
  id: string;
  name: string;
  provider: string;
}
/**
 * One project as `projects.list` lists it.
 */
export interface ProjectListing {
  id: string;
  name: string;
  folder: string;
}
/**
 * An app's own question to the person during a tool call: a choice, a
 * sign-in, a handoff; `kind` is one the manifest's `asks` declares. It
 * widens nothing.
 */
export interface AppQuestion {
  kind: string;
  text: string;
}
/**
 * The person's answer to an app's question.
 */
export interface AppAnswer {
  allow: boolean;
  option?: string;
}
/**
 * A durable entry in one of the app's own sessions, or a transient event
 * for the app's views.
 */
export interface AppEvent {
  name: string;
  session?: string;
  data: unknown;
  durable: boolean;
  context?: string;
}
/**
 * An OS notification an app asks for. A press opens `session`, a
 * conversation of the app or one it started, or else the place `open`
 * names in the app's own surface.
 */
export interface AppNotice {
  title: string;
  body: string;
  session?: string;
  open?: NoticeOpen;
  /**
   * At most two buttons, where the system draws them.
   */
  actions?: NoticeAction[];
}
/**
 * A skill an app adds while it runs, with `ctx.skills.add`: its name, a
 * lowercase kebab-case word of at most 64 characters; its title and its
 * description, each one line; and the body of its `SKILL.md`, the
 * instructions an agent reads. The app's own agents carry it, and the
 * composer's `/` lists it, as they do the skills of its package.
 */
export interface AppSkill {
  name: string;
  title: string;
  description: string;
  body: string;
}
/**
 * The input of an app's mention tool: the words typed after `@`, empty
 * for none.
 */
export interface MentionSearch {
  query: string;
}
/**
 * The structured result of an app's mention tool.
 */
export interface MentionResult {
  items: MentionItem[];
}
/**
 * The body of `PATCH /apps/:id/settings`: the settings to change, by
 * name. It answers every setting's value, as `GET /apps/:id/settings`
 * does.
 */
export interface SettingsPatch {
  set: SettingValues;
}
/**
 * A trigger of an enabled app, as `GET /triggers` lists it.
 */
export interface TriggerState {
  app: string;
  /**
   * The app's name, which the window shows beside the trigger's own
   * words.
   */
  appName: string;
  trigger: TriggerDeclaration;
  /**
   * For a hotkey: the keys it names, the person's or else the declared
   * ones; none when neither names any. `takenBy` and `armed` say
   * whether they fire now.
   */
  keys?: string;
  /**
   * For an inbound trigger: the path on this platform's address that a
   * program on this computer posts to.
   */
  path?: string;
  /**
   * For a hotkey whose keys another trigger holds: that trigger's app.
   */
  takenBy?: string;
  /**
   * For a hotkey declared with `armed: false`: the backend armed it.
   */
  armed?: boolean;
}
/**
 * The keys the person sets for a hotkey, `PUT
 * /triggers/{app}/{name}/keys`; null goes back to the declared keys.
 */
export interface HotkeyKeys {
  keys: string | null;
}
/**
 * A hotkey trigger of an app, as its backend reads it with
 * `ctx.triggers.hotkeys`.
 */
export interface HotkeyState {
  name: string;
  /**
   * The keys the hotkey names, the person's or else the declared ones;
   * none where neither names any, or where another app's hotkey holds
   * them. A hotkey declared with `armed: false` fires them only while
   * its backend arms it.
   */
  keys?: string;
  /**
   * The app whose hotkey holds the keys this one names.
   */
  takenBy?: string;
}
/**
 * What a hotkey fires with. A `hold` hotkey fires `pressed` and
 * `released`; any other only `pressed`.
 */
export interface HotkeyFire {
  phase: HotkeyPhase;
}
/**
 * What a device-in-use trigger fires with: one of its devices, and
 * whether another program uses it now.
 */
export interface InUseFire {
  device: InUseDevice;
  inUse: boolean;
}
/**
 * What a program trigger fires with: one of its events, and the
 * program's file name.
 */
export interface ProgramFire {
  event: ProgramEvent;
  program: string;
}
/**
 * What a device trigger fires with: the device's ids, which one of its
 * filters names, and the name the device gives itself.
 */
export interface DeviceFire {
  event: DeviceEvent;
  vendorId: string;
  productId: string;
  name?: string;
}
/**
 * What a system trigger fires with: one of its events, the power source
 * after a `power` event, and whether the computer is online after a
 * `network` event.
 */
export interface SystemFire {
  event: SystemEvent;
  power?: PowerSource;
  online?: boolean;
}
/**
 * What a time trigger fires with: the alarm that came due, and the data
 * it was set with.
 */
export interface AlarmFire {
  alarm: string;
  data?: unknown;
}
/**
 * What a folder trigger fires with: the mount, the path inside it that
 * changed, and how. With `many`, the path is the watched place, which
 * changed in more places than fire one by one.
 */
export interface FolderFire {
  root: string;
  path: string;
  change: FolderChange;
  many?: true;
}
/**
 * What an event trigger fires with: the app that published, its event,
 * and the data, which matches the schema that app's offer names.
 */
export interface EventFire {
  app: string;
  event: string;
  data: unknown;
}
/**
 * An alarm a backend sets with `ctx.alarms.set`: the time trigger it
 * fires, the first time, a repeat in minutes on a fixed schedule from
 * that first time, and the data it fires with. Without `at` the first
 * fire is `every` minutes from now.
 */
export interface AlarmRequest {
  trigger: string;
  /**
   * An ISO 8601 time with its offset, such as `Date.toISOString()`
   * writes.
   */
  at?: string;
  every?: number;
  data?: unknown;
}
/**
 * An alarm as `ctx.alarms` lists it; `at` is the next time it fires, in
 * UTC.
 */
export interface Alarm {
  id: string;
  trigger: string;
  at: string;
  every?: number;
  data?: unknown;
}
/**
 * `GET /sensors`.
 */
export interface SensorsState {
  /**
   * The one switch: while it is on, nothing captures or acts.
   */
  stopped: boolean;
  active: SensorUse[];
  computers: Computer[];
}
/**
 * A sensor an app uses now: a capture, a watch of the desktop, or an
 * action of the last few seconds.
 */
export interface SensorUse {
  id: string;
  app: string;
  sensor: Sensor;
  /**
   * When the use began, as ISO 8601.
   */
  since: string;
}
/**
 * A computer a window reported, by the window's attachment.
 */
export interface Computer {
  attachment: string;
  name: string;
  abilities: Ability[];
}
/**
 * Whether a computer can serve a sensor, and why not.
 */
export interface Ability {
  sensor: Sensor;
  available: boolean;
  /**
   * Why the sensor is not available; for one the computer serves in
   * part, which part it cannot serve and why.
   */
  reason?: string;
}
/**
 * One entry of the log of use, `GET /sensors/log`.
 */
export interface SensorLogEntry {
  /**
   * As ISO 8601.
   */
  at: string;
  app: string;
  sensor: Sensor;
  act: SensorAct;
  detail?: string;
}
/**
 * What a window reports of its computer with `PUT /sensors/computer`,
 * which makes it the computer the sensors run on.
 */
export interface ComputerReport {
  name: string;
  abilities: Ability[];
  region: Region;
}
/**
 * How the person reads dates and numbers on the computer they use: a
 * BCP 47 locale, with the hour cycle (`-u-hc-`) and the first day of the
 * week (`-u-fw-`) where the system's settings state them, and the IANA
 * time zone.
 */
export interface Region {
  locale: string;
  timeZone: string;
}
/**
 * The answer to a request: its value, or the error in words.
 */
export interface SensorAnswer {
  value?: unknown;
  error?: string;
}
/**
 * When a capture began: the moment its first sample or picture was
 * taken, in milliseconds since the Unix epoch on the clock of the
 * computer that captures, which every capture there shares. Each part
 * states its own time from this moment, so the parts of two captures line
 * up on one clock.
 */
export interface CaptureStarted {
  startedAt: number;
}
/**
 * A device a capture can take, as `ctx.capture.devices` lists it: a
 * microphone or a camera by the window page's id, a screen by its
 * display, a window by its capture source, and a program by its process.
 * The ids hold while the computer's window runs.
 */
export interface CaptureDevice {
  id: string;
  /**
   * The device's name, a window's title, or a program's file name.
   */
  name: string;
  /**
   * The file name of the program a window belongs to, where it is
   * known.
   */
  program?: string;
}
/**
 * What other programs show, as far as the computer can read it.
 */
export interface DesktopContext {
  /**
   * The program in front.
   */
  program?: string;
  /**
   * The title of the window in front.
   */
  window?: string;
  /**
   * The selected text.
   */
  selection?: string;
  clipboard?: string;
  pointer?: ScreenPoint;
}
/**
 * A point on the screen, in the screen's own pixels.
 */
export interface ScreenPoint {
  x: number;
  y: number;
}
/**
 * A game controller, as `ctx.controllers.list` answers it and each of its
 * changes carries it.
 */
export interface Controller {
  /**
   * The controller's id while the computer's window runs.
   */
  id: string;
  name: string;
  /**
   * Whether it rumbles.
   */
  rumble: boolean;
  /**
   * Each button it has, by its name, from 0, up, to 1, fully down; a
   * trigger that is pressed in part is between.
   */
  buttons: {
    [k: string]: number;
  };
  /**
   * Each axis of its sticks, by its name, from -1 to 1; up is 1.
   */
  axes: {
    [k: string]: number;
  };
}
/**
 * One change of a controller, `POST /sensors/controllers`, which the apps
 * that watch the controllers hear as `controllers.change`.
 */
export interface ControllerChange {
  event: ControllerEvent;
  /**
   * The controller after the change.
   */
  controller: Controller;
}
/**
 * The state of the computer, `ctx.system.state()`, and each change of it,
 * `POST /sensors/system`, which the apps that watch it hear as
 * `system.change`. `locked` and `power` are absent where the system does
 * not tell the client, and `battery` where the computer has none or does
 * not say its level.
 */
export interface SystemState {
  /**
   * How long the person has given no input, in whole seconds.
   */
  idleSeconds: number;
  locked?: boolean;
  power?: PowerSource;
  /**
   * The battery's charge, from 0 to 1.
   */
  battery?: number;
  online: boolean;
  displays: DisplayState[];
  theme: ColourScheme;
}
/**
 * One display of the computer: its size in points, and how many pixels
 * one point takes.
 */
export interface DisplayState {
  width: number;
  height: number;
  scale: number;
}
/**
 * A media key that went down on the computer, `POST /sensors/media-keys`,
 * which the apps that watch the state of the computer hear as
 * `system.media-key`. The key still reaches the program it is meant for.
 */
export interface MediaKeyPress {
  key: MediaKey;
}
/**
 * A view of an app over other programs, `overlay.view`: the surface its
 * manifest places in `overlay`, where it shows, whether the pointer's
 * presses pass through it to the programs below, and the tool input it
 * opens with.
 */
export interface OverlayView {
  overlay: string;
  surface: string;
  anchor: OverlayAnchor;
  clickThrough: boolean;
  input: {
    [k: string]: unknown;
  };
}
/**
 * A view over other programs that closed on the window that showed it,
 * `POST /sensors/overlays/<id>/closed`, in words: the view asked to
 * close, or the window loaded again. Its app's backend hears it as
 * `overlay.closed`.
 */
export interface OverlayClosed {
  reason: string;
}
/**
 * A view over other programs that came to show or went empty on the window
 * that holds it, `POST /sensors/overlays/<id>/shown`: it is a use only while
 * it shows.
 */
export interface OverlayShown {
  shown: boolean;
}
/**
 * `POST /apps/{id}/devices/pick`: the devices a window offers the person
 * for one request of the app's view: the ones of the family that match
 * the app's filters and are not protected, each by the id the window's
 * chooser gives it and its name. A device with a `subject` stays the
 * app's once picked, as a `device` grant of that subject; one without is
 * the view's for this request alone.
 */
export interface DevicePick {
  family: DeviceFamily;
  /**
   * @minItems 1
   */
  devices: OfferedDevice[];
}
export interface OfferedDevice {
  id: string;
  name: string;
  subject?: string;
}
/**
 * What the person picked: the id of the device, or none.
 */
export interface DevicePicked {
  device?: string;
}
