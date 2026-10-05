/**
 * The app channel: what crosses between the core and an app's host, as
 * JSON messages over the host's own listener. Every value is JSON, every
 * file is a handle inside a mount, every large blob an asset id; no
 * callable and no host path crosses. A request carries the id of the tool
 * call it runs under, when it runs under one, so the core can hold the
 * call's flags against what the body asks for.
 */
import type { ModelKind, SettingValues } from './manifest.ts';
import type {
  CallContext,
  CompletionDelta,
  CompletionRequest,
  Content,
  EffectiveModel,
  Structured,
  Job,
  JobInput,
  JobKind,
  Mount,
  SurfaceOp,
  SurfaceResult,
  Usage,
} from './session.ts';

/** The envelope both ways. */
export type ChannelMessage =
  | { hs: 'req'; id: number; method: string; params: unknown; call?: string }
  | { hs: 'res'; id: number; ok: true; value: unknown }
  | { hs: 'res'; id: number; ok: false; error: string }
  | { hs: 'event'; name: string; data: unknown };

/** A path inside a mount, as the channel names files. */
export interface MountPath {
  root: string;
  path: string;
}

/** What a tool body answers: content for the model and the view that
 *  renders the result. */
export interface ToolAnswer {
  content: Content[];
  structured?: Structured;
  /** Values for the view that renders the result, as MCP's result
   *  `_meta`; they never reach a model. */
  meta?: Record<string, unknown>;
  view?: string;
  /** The model tokens the body spent through `models.complete`, summed
   *  by the core. */
  usage?: Usage;
}

/** What `net.fetch` takes and answers. Bodies cross as base64. */
export interface FetchParams {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

export interface FetchAnswer {
  status: number;
  headers: Record<string, string>;
  body: string;
}

/** What a surface command answers a body. */
export type SurfaceAnswer = Omit<SurfaceResult, 'id' | 'error'>;

/** One session as `sessions.list` lists it. */
export interface SessionListing {
  id: string;
  app: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

/** One session with its entries, as `sessions.open` answers it. */
export interface OpenedSession {
  id: string;
  title: string;
  entries: unknown[];
}

/** A conversation `sessions.create` starts: in this app, or in another
 *  app under the `sessions.create` grant, for a named agent and in a
 *  project. */
export interface SessionCreate {
  app?: string;
  agent?: string;
  project?: string;
  title?: string;
  message?: string;
  /** A chat card `models.for` lists for the app. */
  model?: string;
}

/** A session's last turn: how it ended, its last reply, and the result its
 *  agent answered through `finish`. */
export interface TurnOutcome {
  turn: string;
  stopReason: string;
  text: string;
  result?: Structured;
}

/** One enabled app as `apps.list` lists it. */
export interface AppListing {
  id: string;
  name: string;
  description: string;
  /** The icon's file in the app's package per colour scheme, which a page
   *  loads from `/apps/<id>/ui/<file>`; null when it has none. */
  icon: { light: string; dark: string } | null;
  agent: boolean;
  capabilities: string[];
}

/** One chat card an app's sessions may run on, as `models.for` lists it. */
export interface ModelListing {
  id: string;
  name: string;
  provider: string;
}

/** One project as `projects.list` lists it. */
export interface ProjectListing {
  id: string;
  name: string;
  folder: string;
}

/** An app's own question to the person during a tool call: a choice, a
 *  sign-in, a handoff; `kind` is one the manifest's `contributes.asks`
 *  declares. It widens nothing. */
export interface AppQuestion {
  kind: string;
  text: string;
}

export interface AppAnswer {
  allow: boolean;
  option?: string;
}

/** A durable entry in one of the app's own sessions, or a transient event
 *  for the app's realms. */
export interface AppEvent {
  name: string;
  session?: string;
  data: unknown;
  durable: boolean;
  context?: string;
}

/** An OS notification an app asks for. */
export interface AppNotice {
  title: string;
  body: string;
  session?: string;
}

/** A sign-in to an online service of the app's own, with the app's own
 *  client registered at that service. */
export interface OAuthLogin {
  /** The authorization server's identifier, an https address without a
   *  query or a fragment; its metadata names the endpoints unless
   *  `endpoints` does. */
  issuer: string;
  /** Absent when the server registers clients itself (RFC 7591). */
  clientId?: string;
  /** For a server that demands one even from a desktop client. */
  clientSecret?: string;
  scopes?: string[];
  /** The RFC 8707 resource the token is for. */
  resource?: string;
  /** The endpoints of a server that publishes no metadata. */
  endpoints?: { authorization?: string; token: string; device?: string };
  /** `loopback` opens the person's browser and comes back to this
   *  computer; `device` shows a code to enter on any device. */
  grant?: 'loopback' | 'device';
  /** The server's own fields on the authorization address, such as
   *  `access_type`. */
  params?: Record<string, string>;
}

/** The methods a host calls on the core, each with its parameters and its
 *  answer. The namespace each method needs in the manifest's `uses` is in
 *  the developer documentation's permissions page; a method outside the
 *  namespaces the manifest names answers `capability.denied`. */
export interface ChannelToCore {
  log: { params: { level: 'debug' | 'info' | 'warn' | 'error'; message: string }; result: null };
  'roots.list': { params: Record<never, never>; result: Mount[] };
  'roots.request': {
    params: { purpose: string; shape: 'folder' | 'file' };
    result: Mount | null;
  };
  'fs.read': {
    params: MountPath & { offset?: number; limit?: number };
    result: { text: string };
  };
  'fs.list': { params: MountPath; result: { dirs: string[]; files: string[] } };
  'fs.write': { params: MountPath & { text: string }; result: null };
  'fs.edit': { params: MountPath & { old: string; new: string }; result: null };
  'fs.export': { params: MountPath & { asset: string }; result: null };
  'assets.get': {
    params: { id: string; range?: { offset: number; length: number } };
    result: { bytes: string; mediaType: string };
  };
  'assets.put': { params: { bytes: string; mediaType: string; name?: string }; result: string };
  'assets.import': { params: MountPath & { mediaType: string }; result: string };
  'assets.release': { params: { id: string }; result: null };
  'net.fetch': { params: FetchParams; result: FetchAnswer };
  /** A tab command on the session's executor surface, inside a body
   *  whose tool is declared outbound; `show` runs inside any body. */
  'surface.command': {
    params: { op: SurfaceOp; args: Record<string, unknown> };
    result: SurfaceAnswer;
  };
  'net.connect': {
    params: { host: string; port: number; tls: boolean };
    result: { conn: string; state: 'plain' | 'tls' };
  };
  'net.startTls': { params: { conn: string }; result: { conn: string; state: 'tls' } };
  'net.write': { params: { conn: string; bytes: string }; result: null };
  /** The host took this many bytes of `net.data`; reads paused past the
   *  bound resume. */
  'net.ack': { params: { conn: string; bytes: number }; result: null };
  'net.close': { params: { conn: string }; result: null };
  'exec.run': {
    params: { argv: string[]; cwd: MountPath; wall?: number };
    result: { run: string };
  };
  'exec.wait': { params: { run: string }; result: { exitCode: number; output: string } };
  'exec.cancel': { params: { run: string }; result: null };
  'store.get': { params: { key: string }; result: unknown };
  'store.set': { params: { key: string; value: unknown }; result: null };
  'store.delete': { params: { key: string }; result: null };
  'secrets.get': { params: { name: string }; result: string | null };
  'secrets.set': { params: { name: string; value: string }; result: null };
  'secrets.delete': { params: { name: string }; result: null };
  /** True once a token for the issuer covers the scopes: at once when one
   *  is held, else after the person's card and the grant. */
  'oauth.login': { params: OAuthLogin; result: boolean };
  /** The access token for the issuer, refreshed when it is past half its
   *  lifetime; null when none is held or it can no longer be refreshed. */
  'oauth.token': { params: { issuer: string }; result: string | null };
  /** Forgets the tokens for the issuer, revoked at the service where its
   *  metadata names a revocation endpoint; the words when the service may
   *  still hold the access. */
  'oauth.logout': { params: { issuer: string }; result: string | null };
  ask: { params: AppQuestion; result: AppAnswer };
  'events.emit': { params: AppEvent; result: null };
  notify: { params: AppNotice; result: null };
  'tool.progress': { params: { output: string }; result: null };
  /** One streaming completion on the app's chosen chat card or the chat
   *  role; the frames arrive as `models.delta` events carrying `stream`,
   *  and the call answers once the stream has ended. */
  'models.complete': { params: CompletionRequest & { stream: string }; result: null };
  'models.cancel': { params: { stream: string }; result: null };
  'jobs.submit': { params: { kind: JobKind; input: JobInput }; result: Job };
  'jobs.get': { params: { id: string }; result: Job };
  'jobs.cancel': { params: { id: string }; result: Job };
  'sessions.list': { params: Record<never, never>; result: SessionListing[] };
  'sessions.open': { params: { id: string }; result: OpenedSession };
  'sessions.create': { params: SessionCreate; result: { id: string } };
  'projects.list': { params: { app?: string }; result: ProjectListing[] };
  'models.for': { params: { app?: string }; result: ModelListing[] };
  'readers.register': { params: { format: string }; result: null };
  'readers.unregister': { params: { format: string }; result: null };
  'sessions.send': { params: { id: string; text: string }; result: null };
  'sessions.wait': { params: { id: string }; result: TurnOutcome };
  'apps.list': { params: Record<never, never>; result: AppListing[] };
  /** The card an app runs a kind on: this app's, or another app's under
   *  the `sessions.create` grant, for that app's agent on its own kind. */
  'models.effective': {
    params: { kind: ModelKind; app?: string };
    result: EffectiveModel;
  };
  /** The whole definition of each match, as `tool_search` answers it. */
  'capabilities.search': { params: { queries: string[]; limit?: number }; result: string };
  /** One call of another app's offered tool or an attached connector's;
   *  `id` is the host's own, which `capabilities.cancel` names. */
  'capabilities.call': {
    params: { id: string; name: string; input: Record<string, unknown> };
    result: { content: Content[]; structured?: Structured };
  };
  'capabilities.cancel': { params: { id: string }; result: null };
  /** Every setting the manifest declares, with the value the person chose
   *  or its default; refused for an app that declares no settings. */
  'settings.get': { params: Record<never, never>; result: SettingValues };
}

/** The methods the core calls on a host. */
export interface ChannelToHost {
  activate: {
    params: {
      app: string;
      version: string;
      api: number;
      mounts: Mount[];
      environment: { network: string[] };
      uses: string[];
      /** The tools the manifest declares, whose bodies the backend must
       *  export, one for one. */
      tools: string[];
    };
    result: null;
  };
  'tool.execute': {
    params: { callId: string; name: string; input: unknown; context: CallContext };
    result: ToolAnswer;
  };
  'tool.cancel': { params: { callId: string }; result: null };
  invoke: {
    params: { callId: string; method: string; params: unknown };
    result: unknown;
  };
  /** A file of a claimed format, read through the app's reader; the bytes
   *  are base64. */
  'reader.invoke': {
    params: { callId: string; format: string; name: string; bytes: string };
    result: { text: string };
  };
  dispose: { params: Record<never, never>; result: null };
}

/** The events the core sends a host. */
export type ChannelEvent =
  | { name: 'net.data'; data: { conn: string; bytes: string } }
  | { name: 'net.end'; data: { conn: string } }
  | { name: 'net.error'; data: { conn: string; code: string; message: string } }
  | { name: 'net.closed'; data: { conn: string } }
  | { name: 'exec.output'; data: { run: string; output: string } }
  | { name: 'models.delta'; data: { stream: string; delta: CompletionDelta } }
  | { name: 'job.progress'; data: { job: Job } }
  | { name: 'session.deleted'; data: { id: string } }
  /** The set of enabled apps changed. */
  | { name: 'apps.changed'; data: Record<never, never> }
  /** The person changed the app's settings; `values` holds every setting. */
  | { name: 'settings.changed'; data: { values: SettingValues } }
  | {
      name: 'session.finished';
      data: { session: string; turn: string; stopReason: string };
    };
