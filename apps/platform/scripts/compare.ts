// Pairs each hand-written contract type of the ported parts with the type
// the pipeline generated from Rust. `check.mjs` resolves every alias: a
// `D_` alias is `never` or `true` when the two agree, else it names the
// keys or variants that differ (missing on one side, optional on one side,
// or of another type); an `A_` alias says whether each side is assignable
// to the other.
import type * as H from '../../../packages/contract/src/index.ts';
import type * as GE from '../target/contract/entry.ts';
import type * as GA from '../target/contract/authority-entry.ts';
import type * as GH from '../target/contract/hello.ts';
import type * as GAH from '../target/contract/attached-hello.ts';
import type * as GPE from '../target/contract/platform-event.ts';
import type * as GS from '../target/contract/surface-attachment.ts';
import type * as GD from '../target/contract/discovery-file.ts';
import type * as GB from '../target/contract/error-body.ts';
import type * as GT from '../target/contract/asset.ts';
import type * as GC from '../target/contract/session-cell.ts';
import type * as GP from '../target/contract/session-process.ts';
import type * as GQ from '../target/contract/session-status.ts';
import type * as GN from '../target/contract/app.ts';
import type * as GR from '../target/contract/app-record.ts';
import type * as GM from '../target/contract/models-answer.ts';
import type * as GJ from '../target/contract/job.ts';
import type * as GL from '../target/contract/completion-delta.ts';
import type * as GV from '../target/contract/model-event.ts';
import type * as GFP from '../target/contract/fetch-params.ts';
import type * as GFA from '../target/contract/fetch-answer.ts';
import type * as GCN from '../target/contract/conn.ts';
import type * as GNE from '../target/contract/net-event.ts';
import type * as GCR from '../target/contract/completion-request.ts';
import type * as GCE from '../target/contract/capability-entry.ts';
import type * as GHV from '../target/contract/harness-view.ts';
import type * as GCO from '../target/contract/compact-result.ts';
import type * as GSI from '../target/contract/skill-index.ts';
import type * as GSD from '../target/contract/skill-detail.ts';
import type * as GMS from '../target/contract/memory-state.ts';
import type * as GLS from '../target/contract/level-state.ts';
import type * as GCI from '../target/contract/connector-info.ts';
import type * as GCL from '../target/contract/connector-login.ts';
import type * as GAS from '../target/contract/app-sign-in.ts';
import type * as GAL from '../target/contract/app-leftover.ts';
import type * as GAE from '../target/contract/app-environment.ts';
import type * as GPR from '../target/contract/project-record.ts';
import type * as GRC from '../target/contract/reader-claim.ts';
import type * as GML from '../target/contract/market-listing.ts';
import type * as GMR from '../target/contract/market-refresh.ts';
import type * as GAC from '../target/contract/app-call-result.ts';
import type * as GMG from '../target/contract/mention-group.ts';
import type * as GFO from '../target/contract/file-open.ts';
import type * as GLO from '../target/contract/link-open.ts';
import type * as GFL from '../target/contract/fs-listing.ts';
import type * as GFR from '../target/contract/fs-read.ts';
import type * as GFF from '../target/contract/found-files.ts';
import type * as GVR from '../target/contract/vcs-repo.ts';
import type * as GVF from '../target/contract/vcs-refs.ts';
import type * as GVD from '../target/contract/vcs-diff.ts';
import type * as GVL from '../target/contract/vcs-file.ts';
import type * as GTF from '../target/contract/terminal-frame.ts';
import type * as GVP from '../target/contract/view-policy.ts';
import type * as GHW from '../target/contract/hosted-view.ts';
import type * as GRO from '../target/contract/room.ts';
import type * as GAT from '../target/contract/account-state.ts';
import type * as GAD from '../target/contract/account-directory.ts';
import type * as GCC from '../target/contract/context-chip.ts';
import type * as GRW from '../target/contract/resource-write-result.ts';
import type { Client } from '../../../packages/client/src/index.ts';

type Eq<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Keys<A, B> = keyof A | keyof B;
type DiffKeys<A, B> = {
  [K in Keys<A, B>]-?: K extends keyof A
    ? K extends keyof B
      ? Eq<Pick<A, K>, Pick<B, K>> extends true
        ? never
        : K
      : `${K & string} (hand only)`
    : `${K & string} (generated only)`;
}[Keys<A, B>];
type Both<A, B> = [
  [A] extends [B] ? 'hand->gen' : 'hand-/->gen',
  [B] extends [A] ? 'gen->hand' : 'gen-/->hand',
];
type Variant<E, T> = Extract<E, { type: T }>;
type VariantDiff<E extends { type: string }, G> = {
  [T in E['type']]: DiffKeys<Variant<E, T>, Variant<G, T>> extends never
    ? never
    : `${T}: ${DiffKeys<Variant<E, T>, Variant<G, T>> & string}`;
}[E['type']];
type Element<A> = A extends (infer T)[] ? T : never;
type AskOf<E> = Variant<E, 'ask.opened'> extends { ask: infer A } ? A : never;

export type D_Entry_types = Eq<H.Entry['type'], GE.Entry['type']>;
export type D_Entry_variants = VariantDiff<H.Entry, GE.Entry>;
export type A_Entry = Both<H.Entry, GE.Entry>;
export type D_Ask = DiffKeys<H.Ask, GE.Ask>;
export type D_AskFacts = DiffKeys<H.AskFacts, GE.AskFacts>;
export type D_AskOption = DiffKeys<H.AskOption, GE.AskOption>;
export type D_AskKind = Eq<H.AskKind, GE.AskKind>;
export type D_Ask_in_entry = DiffKeys<AskOf<H.Entry>, AskOf<GE.Entry>>;
export type D_Usage = DiffKeys<H.Usage, GE.Usage>;
export type D_PrincipalRef = Eq<H.PrincipalRef, GE.PrincipalRef>;
export type D_Origin = Eq<H.Origin, GE.Origin>;
export type D_CallContext = DiffKeys<H.CallContext, GE.CallContext>;
export type D_CallLabel = DiffKeys<H.CallLabel, GE.CallLabel>;
export type D_ChatIconRole = Eq<H.ChatIconRole, GE.ChatIconRole>;
export type D_Content = Eq<H.Content, GE.Content>;
export type D_UserPart = Eq<H.UserPart, GE.UserPart>;
export type D_AgentPart = Eq<H.AgentPart, GE.AgentPart>;
export type D_StopReason = Eq<H.StopReason, GE.StopReason>;
export type D_AgentStop = Eq<H.AgentStop, GE.AgentStop>;
export type D_ToolOutcome = Eq<H.ToolOutcome, GE.ToolOutcome>;
export type D_DecisionBy = Eq<H.DecisionBy, GE.DecisionBy>;
export type D_CellOutcome = Eq<H.CellOutcome, GE.CellOutcome>;
export type D_ProcessOutcome = Eq<H.ProcessOutcome, GE.ProcessOutcome>;
export type D_DescriptionFailure = Eq<H.DescriptionFailure, GE.DescriptionFailure>;
export type D_SessionRoot = DiffKeys<H.SessionRoot, GE.SessionRoot>;
export type A_SessionRoot = Both<H.SessionRoot, GE.SessionRoot>;
export type D_ReviewRecord = DiffKeys<H.ReviewRecord, GE.ReviewRecord>;
export type D_ToolCall = DiffKeys<H.ToolCall, GE.ToolCall>;
export type D_Grant = DiffKeys<H.Grant, GE.Grant>;
export type D_Right = Eq<H.Right, GE.Right>;
export type D_UserPart_in_entry = Eq<
  Element<Variant<H.Entry, 'user.message'>['parts']>,
  Element<Variant<GE.Entry, 'user.message'>['parts']>
>;

export type D_AuthorityEntry_types = Eq<H.AuthorityEntry['type'], GA.AuthorityEntry['type']>;
export type D_AuthorityEntry_variants = VariantDiff<H.AuthorityEntry, GA.AuthorityEntry>;
export type A_AuthorityEntry = Both<H.AuthorityEntry, GA.AuthorityEntry>;
export type D_PermissionLevel = Eq<H.PermissionLevel, GA.PermissionLevel>;
export type D_LevelState = DiffKeys<H.LevelState, GLS.LevelState>;
export type D_ConnectorInfo = DiffKeys<H.ConnectorInfo, GCI.ConnectorInfo>;
export type D_ConnectorConfig = DiffKeys<H.ConnectorConfig, GCI.ConnectorConfig>;
export type D_ConnectorTool = DiffKeys<H.ConnectorTool, GCI.ConnectorTool>;
export type D_ConnectorBinding = DiffKeys<H.ConnectorBinding, GCI.ConnectorBinding>;
export type D_ConnectorState = Eq<H.ConnectorState, GCI.ConnectorState>;
export type A_ConnectorInfo = Both<H.ConnectorInfo, GCI.ConnectorInfo>;
export type A_ConnectorLogin = Both<H.ConnectorLogin, GCL.ConnectorLogin>;
export type D_AppSignIn = DiffKeys<H.AppSignIn, GAS.AppSignIn>;

export type D_Hello = DiffKeys<H.Hello, GH.Hello>;
export type D_AttachedHello = DiffKeys<H.AttachedHello, GAH.AttachedHello>;
export type D_SandboxReport = DiffKeys<H.SandboxReport, GAH.SandboxReport>;
export type D_Enforcement = DiffKeys<H.Enforcement, GAH.Enforcement>;
export type D_PlatformEvent_types = Eq<H.PlatformEvent['type'], GPE.PlatformEvent['type']>;
export type D_PlatformEvent_variants = VariantDiff<
  Exclude<H.PlatformEvent, { type: 'entry' }>,
  Exclude<GPE.PlatformEvent, { type: 'entry' }>
>;
export type A_PlatformEvent_entry = Both<
  Variant<H.PlatformEvent, 'entry'>,
  Variant<GPE.PlatformEvent, 'entry'>
>;
export type A_PlatformEvent = Both<H.PlatformEvent, GPE.PlatformEvent>;
export type D_SurfaceAttachment = DiffKeys<H.SurfaceAttachment, GS.SurfaceAttachment>;
export type D_DiscoveryFile = DiffKeys<H.DiscoveryFile, GD.DiscoveryFile>;
export type D_ErrorBody = DiffKeys<H.ErrorBody, GB.ErrorBody>;
export type D_ErrorCode = Eq<H.ErrorCode, GB.ErrorCode>;
export type D_Asset = DiffKeys<H.Asset, GT.Asset>;
export type D_AssetOwner = DiffKeys<H.AssetOwner, GT.AssetOwner>;
export type D_SessionCell = DiffKeys<H.SessionCell, GC.SessionCell>;
export type D_SessionProcess = DiffKeys<H.SessionProcess, GP.SessionProcess>;
export type D_SessionStatus = Eq<H.SessionStatus, GQ.SessionStatus>;

export type D_Manifest = DiffKeys<H.Manifest, GN.HearthscaleAppManifest>;
export type A_Manifest = Both<H.Manifest, GN.HearthscaleAppManifest>;
export type D_AgentDefinition = DiffKeys<H.AgentDefinition, GN.AgentDefinition>;
export type D_ToolDeclaration = DiffKeys<H.ToolDeclaration, GN.ToolDeclaration>;
export type D_SurfaceDeclaration = Eq<H.SurfaceDeclaration, GN.SurfaceDeclaration>;
export type D_SettingsDeclaration = Eq<H.SettingsDeclaration, GN.SettingsDeclaration>;
export type D_McpServerDeclaration = Eq<H.McpServerDeclaration, GN.McpServerDeclaration>;
export type D_AppRecord = DiffKeys<H.AppRecord, GR.AppRecord>;
export type A_AppRecord = Both<H.AppRecord, GR.AppRecord>;
export type D_AppState = Eq<H.AppState, GR.AppState>;
type ModelEventOf<E> = Extract<
  E,
  { type: 'provider.changed' | 'job.progress' | 'model.residency' }
>;

export type D_ModelsAnswer = DiffKeys<H.ModelsAnswer, GM.ModelsAnswer>;
export type A_ModelsAnswer = Both<H.ModelsAnswer, GM.ModelsAnswer>;
export type D_ProviderSummary = DiffKeys<H.ProviderSummary, GM.ProviderSummary>;
export type D_ModelCard = DiffKeys<H.ModelCard, GM.ModelCard>;
export type D_ModelIdentity = DiffKeys<H.ModelIdentity, GM.ModelIdentity>;
export type D_ProviderKind = Eq<H.ProviderKind, GM.ProviderKind>;
export type D_ModelKind = Eq<H.ModelKind, GM.ModelKind>;
export type D_ModelSource = Eq<H.ModelSource, GM.ModelSource>;
export type D_Roles = DiffKeys<H.Roles, GM.Roles>;
export type D_AppCards = DiffKeys<H.AppCards, GM.AppCards>;
export type A_EffectiveModel = Both<H.EffectiveModel, GM.EffectiveModel>;
export type A_AppEffectiveModel = Both<H.AppEffectiveModel, GM.AppEffectiveModel>;
export type D_Job = DiffKeys<H.Job, GJ.Job>;
export type A_Job = Both<H.Job, GJ.Job>;
export type A_CompletionDelta = Both<H.CompletionDelta, GL.CompletionDelta>;
export type D_ModelEvent_types = Eq<ModelEventOf<H.PlatformEvent>['type'], GV.ModelEvent['type']>;
export type D_ModelEvent_variants = VariantDiff<ModelEventOf<H.PlatformEvent>, GV.ModelEvent>;
export type A_ModelEvent = Both<ModelEventOf<H.PlatformEvent>, GV.ModelEvent>;
type NetEventOf<E> = Extract<E, { name: `net.${string}` }>;
type Relayed<M extends keyof H.ChannelToCore> = H.ChannelToCore[M]['result'];

export type D_FetchParams = DiffKeys<H.FetchParams, GFP.FetchParams>;
export type A_FetchParams = Both<H.FetchParams, GFP.FetchParams>;
export type D_FetchAnswer = DiffKeys<H.FetchAnswer, GFA.FetchAnswer>;
export type A_FetchAnswer = Both<H.FetchAnswer, GFA.FetchAnswer>;
export type A_Conn = Both<Relayed<'net.connect'>, GCN.Conn>;
export type A_ConnTls = Both<Relayed<'net.startTls'>, GCN.Conn & { state: 'tls' }>;
export type D_NetEvent_names = Eq<NetEventOf<H.ChannelEvent>['name'], GNE.NetEvent['name']>;
export type A_NetEvent = Both<NetEventOf<H.ChannelEvent>, GNE.NetEvent>;

export type D_CompletionRequest = DiffKeys<H.CompletionRequest, GCR.CompletionRequest>;
export type A_CompletionRequest = Both<H.CompletionRequest, GCR.CompletionRequest>;
export type D_ChatMessage = DiffKeys<H.ChatMessage, GCR.ChatMessage>;
export type D_ChatContentPart = Eq<H.ChatContentPart, GCR.ChatContentPart>;
export type D_ToolDefinition = DiffKeys<H.ToolDefinition, GCR.ToolDefinition>;
export type D_CapabilityEntry = DiffKeys<H.CapabilityEntry, GCE.CapabilityEntry>;
export type A_CapabilityEntry = Both<H.CapabilityEntry, GCE.CapabilityEntry>;
export type D_HarnessView = DiffKeys<Omit<H.HarnessView, 'roots'>, Omit<GHV.HarnessView, 'roots'>>;
export type D_HarnessView_roots = DiffKeys<
  Element<H.HarnessView['roots']>,
  Element<GHV.HarnessView['roots']>
>;
export type D_CompactResult = Eq<H.CompactResult, GCO.CompactResult>;
export type D_SkillIndex = DiffKeys<H.SkillIndex, GSI.SkillIndex>;
export type D_SkillRow = DiffKeys<H.SkillRow, GSI.SkillRow>;
export type D_SkillCollision = DiffKeys<H.SkillCollision, GSI.SkillCollision>;
export type D_SkillDetail = DiffKeys<H.SkillDetail, GSD.SkillDetail>;
export type D_MemoryState = DiffKeys<H.MemoryState, GMS.MemoryState>;
export type D_MemoryStore = DiffKeys<H.MemoryStore, GMS.MemoryStore>;
export type D_MemoryFile = DiffKeys<H.MemoryFile, GMS.MemoryFile>;

export type D_AppLeftover = DiffKeys<H.AppLeftover, GAL.AppLeftover>;
export type D_AppEnvironment = DiffKeys<H.AppEnvironment, GAE.AppEnvironment>;
export type A_AppEnvironment = Both<H.AppEnvironment, GAE.AppEnvironment>;
export type D_Mount = DiffKeys<H.Mount, GAE.Mount>;
export type D_ProjectRecord = DiffKeys<H.ProjectRecord, GPR.ProjectRecord>;
export type D_ReaderClaim = DiffKeys<H.ReaderClaim, GRC.ReaderClaim>;
export type D_MarketListing = DiffKeys<
  Omit<H.MarketListing, 'entries'>,
  Omit<GML.MarketListing, 'entries'>
>;
export type A_MarketEntry = Both<H.MarketEntry, Element<GML.MarketListing['entries']>>;
export type D_MarketPackageEntry = DiffKeys<
  H.MarketPackageEntry,
  Extract<Element<GML.MarketListing['entries']>, { kind: 'app' | 'headless' | 'connector' }>
>;
export type D_MarketThemeEntry = DiffKeys<
  H.MarketThemeEntry,
  Extract<Element<GML.MarketListing['entries']>, { kind: 'theme' }>
>;
export type D_MarketRefresh = DiffKeys<H.MarketRefresh, GMR.MarketRefresh>;
export type D_AppCallResult = DiffKeys<H.AppCallResult, GAC.AppCallResult>;
export type D_MentionGroup = DiffKeys<H.MentionGroup, GMG.MentionGroup>;
export type D_MentionItem = DiffKeys<H.MentionItem, GMG.MentionItem>;
export type A_FileOpen = Both<H.FileOpen, GFO.FileOpen>;
export type D_OpenedFile = DiffKeys<H.OpenedFile, GFO.OpenedFile>;
export type D_LinkOpen = DiffKeys<H.LinkOpen, GLO.LinkOpen>;
export type D_FsListing = DiffKeys<H.FsListing, GFL.FsListing>;
export type D_FsRead = DiffKeys<H.FsRead, GFR.FsRead>;
export type D_FoundFiles = DiffKeys<H.FoundFiles, GFF.FoundFiles>;
export type A_FoundFiles = Both<H.FoundFiles, GFF.FoundFiles>;
export type D_VcsRepo = DiffKeys<H.VcsRepo, GVR.VcsRepo>;
export type D_VcsRefs = DiffKeys<H.VcsRefs, GVF.VcsRefs>;
export type D_VcsDiff = DiffKeys<H.VcsDiff, GVD.VcsDiff>;
export type D_VcsFile = DiffKeys<H.VcsFile, GVL.VcsFile>;
export type D_TerminalFrame_types = Eq<H.TerminalFrame['type'], GTF.TerminalFrame['type']>;
export type D_TerminalFrame_variants = VariantDiff<H.TerminalFrame, GTF.TerminalFrame>;
export type D_TerminalSnapshot = DiffKeys<H.TerminalSnapshot, GTF.TerminalSnapshot>;
export type A_TerminalFrame = Both<H.TerminalFrame, GTF.TerminalFrame>;
export type D_ViewPolicy = DiffKeys<H.ViewPolicy, GVP.ViewPolicy>;
type Hosted = Awaited<ReturnType<Client['views']['instance']>>;
export type D_HostedView = DiffKeys<Hosted, GHW.HostedView>;
export type A_HostedView = Both<Hosted, GHW.HostedView>;
export type D_Room = DiffKeys<H.Room, GRO.Room>;
export type D_ContextChip = DiffKeys<H.ContextChip, GCC.ContextChip>;
export type A_ContextChip = Both<H.ContextChip, GCC.ContextChip>;
export type A_ResourceWriteResult = Both<H.ResourceWriteResult, GRW.ResourceWriteResult>;

export type D_AccountState = DiffKeys<H.AccountState, GAT.AccountState>;
export type A_AccountState = Both<H.AccountState, GAT.AccountState>;
export type D_AccountDirectory = DiffKeys<H.AccountDirectory, GAD.AccountDirectory>;
export type D_AccountDevice = DiffKeys<H.AccountDevice, GAD.AccountDevice>;
export type A_AccountDirectory = Both<H.AccountDirectory, GAD.AccountDirectory>;
