/**
 * The host supervisor: one environment per running app, started lazily
 * on the first call, activated with five seconds to answer, stopped on
 * disable, revoke, update, review and removal, restarted when a grant
 * becomes a new mount, and stopped after a while idle unless the app is
 * a service. A host that ends on its own is a crash the catalogue counts.
 * Every tool call in flight is bound to the host instance that took it:
 * an instance that ends mid-call leaves the call without an answer, and
 * the restarted one cannot answer it.
 */
import { join } from 'node:path';
import type {
  CallContext,
  ChannelToHost,
  Mount,
  ToolAnswer,
  ToolDeclaration,
  Usage,
} from '@hearthscale/contract';
import type { GrantStore } from '../authority/grants.ts';
import type { LocalLog } from '../boot/log.ts';
import { Deadline } from '../env/deadline.ts';
import type { Environment, EnvironmentProvider, EnvironmentSpec } from '../env/provider.ts';
import { grantedHandle } from '../session/roots.ts';
import type { AppCatalogue } from './catalogue.ts';

const ACTIVATE_MS = 5_000;
const TOOL_MS = 120_000;
const CANCEL_MS = 5_000;
const INVOKE_MS = 30_000;
/** How long a host with no realm and no call stays up. */
const IDLE_MS = 60_000;

/** The error a call ends with when its host ended first. */
export class HostLost extends Error {
  constructor(app: string) {
    super(`the host of ${app} ended before it answered`);
    this.name = 'HostLost';
  }
}

/** A call running in a host: a tool body, a reader, or a page's private
 *  invoke. */
export interface RunningCall {
  callId: string;
  context: CallContext;
  /** The flags the call's requests are held to; null for a private
   *  invoke, which declares none. */
  flags: { mutating: boolean; outbound: boolean } | null;
  signal: AbortSignal;
  onOutput?: ((output: string) => void) | undefined;
  /** The model tokens the body spent through `models.complete`. */
  usage: Usage | null;
  /** The body's time limit, which stands still while it waits on the
   *  person. */
  deadline: Deadline;
  /** Set when the window running the call's surface command ended
   *  before answering: the call settles unknown whatever the body says. */
  lostExecutor?: Error;
}

export interface Running {
  app: string;
  env: Environment;
  spec: EnvironmentSpec;
  activated: Promise<void>;
  calls: Map<string, RunningCall>;
  /** How many `roots.request`s made outside any call are being answered:
   *  like calls, they keep the host up and hold back its restart. */
  requests: number;
  idle: NodeJS.Timeout | null;
  stopping: boolean;
  /** Mounts were added while calls or requests ran: the host restarts
   *  with them when the last of them ends. */
  behind: boolean;
}

/** One request to a host, typed by the channel's own contract. */
function hostRequest<M extends keyof ChannelToHost>(
  env: Environment,
  method: M,
  params: ChannelToHost[M]['params'],
  limit: number | Deadline,
): Promise<ChannelToHost[M]['result']> {
  return env.channel.request(method, params, limit);
}

interface HostSupervisorOptions {
  provider: EnvironmentProvider;
  catalogue: AppCatalogue;
  grants: GrantStore;
  appDataDir: string;
  log: LocalLog;
  /** Wires the channel's request handler for one running host. */
  handlers(running: Running): (method: string, params: unknown, call?: string) => Promise<unknown>;
}

export class HostSupervisor {
  private readonly running = new Map<string, Running>();
  /** Per app, the holders that keep its host up while idle. */
  private readonly holds = new Map<string, Set<string>>();
  private readonly starting = new Map<string, Promise<Running>>();

  constructor(private readonly options: HostSupervisorOptions) {}

  /** The mounts an app's host gets now: its data folder and the folders
   *  and files the person granted it. */
  mountsOf(app: string): Mount[] {
    const mounts: Mount[] = [
      { handle: 'data', path: join(this.options.appDataDir, app), mode: 'read-write' },
    ];
    const seen = new Map<string, Mount>();
    for (const grant of this.options.grants.forPrincipal({ kind: 'app', id: app })) {
      if (grant.right !== 'fs.read' && grant.right !== 'fs.write') continue;
      const handle = grantedHandle(grant.subject);
      const held = seen.get(handle);
      const mode = grant.right === 'fs.write' ? 'read-write' : 'read';
      if (held && (held.mode === 'read-write' || mode === 'read')) continue;
      seen.set(handle, { handle, path: grant.subject, mode });
    }
    return [...mounts, ...seen.values()];
  }

  /** The hosts an app reaches now: the ones its manifest names and the
   *  ones the person granted it. */
  networkOf(app: string): string[] {
    return [
      ...(this.options.catalogue.manifest(app)?.environment?.network ?? []),
      ...this.options.grants
        .forPrincipal({ kind: 'app', id: app })
        .filter((g) => g.right === 'net.host')
        .map((g) => g.subject),
    ];
  }

  /** The environment of an app, started and activated on first need. */
  private ensure(app: string): Promise<Running> {
    const held = this.running.get(app);
    if (held && !held.stopping) return held.activated.then(() => held);
    const pending = this.starting.get(app);
    if (pending) return pending;
    const start = this.start(app).finally(() => this.starting.delete(app));
    this.starting.set(app, start);
    return start;
  }

  private async start(app: string): Promise<Running> {
    const { catalogue, provider, log } = this.options;
    const refused = catalogue.runnable(app);
    if (refused) throw new Error(refused);
    const manifest = catalogue.manifest(app)!;
    const dir = catalogue.dir(app)!;
    const spec: EnvironmentSpec = {
      app,
      appDir: dir,
      appDataDir: join(this.options.appDataDir, app),
      mounts: this.mountsOf(app),
      network: manifest.environment?.network ?? [],
    };
    const env = await provider.start(spec);
    const running: Running = {
      app,
      env,
      spec,
      activated: Promise.resolve(),
      calls: new Map(),
      requests: 0,
      idle: null,
      stopping: false,
      behind: false,
    };
    env.channel.onRequest(this.options.handlers(running));
    this.running.set(app, running);
    void env.ended.then((code) => {
      if (this.running.get(app) !== running) return;
      this.running.delete(app);
      if (running.idle) clearTimeout(running.idle);
      if (!running.stopping) {
        void log.write(`app:${app}`, 'error', `the host exited with code ${code}`);
        void catalogue.crashed(app);
      }
    });
    running.activated = hostRequest(
      env,
      'activate',
      {
        app,
        version: manifest.version,
        api: manifest.api,
        mounts: spec.mounts,
        environment: { network: spec.network },
        uses: manifest.uses ?? [],
        tools: (manifest.tools ?? []).map((t) => t.name),
      },
      ACTIVATE_MS,
    ).then(() => undefined);
    try {
      await running.activated;
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      await log.write(`app:${app}`, 'error', `activation failed: ${reason}`);
      await this.stop(app, 'activation failed');
      throw new Error(`${manifest.name} did not start: ${reason}`);
    }
    await log.write(`app:${app}`, 'info', `host started (pid ${env.pid})`);
    this.armIdle(running);
    return running;
  }

  /** A non-service host stops after a while with no call and no holder. */
  private armIdle(running: Running): void {
    if (running.idle) clearTimeout(running.idle);
    running.idle = null;
    const manifest = this.options.catalogue.manifest(running.app);
    if (manifest?.environment?.lifetime === 'service') return;
    const held = (this.holds.get(running.app)?.size ?? 0) > 0;
    if (running.calls.size > 0 || running.requests > 0 || held) return;
    running.idle = setTimeout(() => void this.stop(running.app, 'idle'), IDLE_MS);
    running.idle.unref();
  }

  /** Something that needs the host up while it lives, such as a realm;
   *  held before the host starts, it keeps the host that starts later. */
  hold(app: string, key: string): void {
    const keys = this.holds.get(app) ?? new Set<string>();
    keys.add(key);
    this.holds.set(app, keys);
    const running = this.running.get(app);
    if (running) this.armIdle(running);
  }

  unhold(app: string, key: string): void {
    const keys = this.holds.get(app);
    keys?.delete(key);
    if (keys?.size === 0) this.holds.delete(app);
    const running = this.running.get(app);
    if (running) this.armIdle(running);
  }

  /** The executor instance a call to an app binds to, starting the host. */
  async instanceOf(app: string): Promise<string> {
    return (await this.ensure(app)).env.instance;
  }

  environment(app: string): Environment | null {
    return this.running.get(app)?.env ?? null;
  }

  /** One request to a host on behalf of a call, bound to the instance
   *  that takes it: the call's requests find it by its id while it runs.
   *  A host that ends first raises `HostLost`. */
  private async bound<M extends keyof ChannelToHost>(
    running: Running,
    call: RunningCall,
    method: M,
    params: ChannelToHost[M]['params'],
    onAbort?: () => void,
  ): Promise<ChannelToHost[M]['result']> {
    running.calls.set(call.callId, call);
    if (running.idle) clearTimeout(running.idle);
    if (onAbort) call.signal.addEventListener('abort', onAbort, { once: true });
    try {
      const answer = await hostRequest(running.env, method, params, call.deadline);
      if (call.lostExecutor) throw call.lostExecutor;
      return answer;
    } catch (e) {
      if (call.lostExecutor) throw call.lostExecutor;
      if (this.running.get(running.app) !== running || running.stopping) {
        throw new HostLost(running.app);
      }
      throw e;
    } finally {
      if (onAbort) call.signal.removeEventListener('abort', onAbort);
      running.calls.delete(call.callId);
      this.settle(running);
    }
  }

  /** A `roots.request` made outside any call, answered while the host
   *  stays up; the restart its new mount causes waits until the answer
   *  has gone to the host. */
  async answering<T>(running: Running, answer: () => Promise<T>): Promise<T> {
    running.requests += 1;
    if (running.idle) clearTimeout(running.idle);
    running.idle = null;
    try {
      return await answer();
    } finally {
      running.requests -= 1;
      // A turn of the event loop later, so the channel has written the
      // answer before a restart tells the host to dispose.
      setImmediate(() => this.settle(running));
    }
  }

  /** After a call or a request ends: a host behind its mounts restarts
   *  once nothing runs in it, and any other waits out its idle time.
   *  `stop` and the idle timer end the app's current host, which is
   *  another one once this one stops. */
  private settle(running: Running): void {
    if (this.running.get(running.app) !== running || running.stopping) return;
    if (running.behind && running.calls.size === 0 && running.requests === 0)
      void this.stop(running.app, 'mounts.changed');
    else this.armIdle(running);
  }

  /** One tool body in the app's host. */
  async execute(
    app: string,
    tool: ToolDeclaration,
    input: unknown,
    context: CallContext & { call: string },
    signal: AbortSignal,
    onOutput?: (output: string) => void,
  ): Promise<ToolAnswer> {
    const running = await this.ensure(app);
    const callId = context.call;
    const call: RunningCall = {
      callId,
      context,
      flags: { mutating: tool.mutating, outbound: tool.outbound },
      signal,
      onOutput,
      usage: null,
      deadline: new Deadline(tool.timeoutMs ?? TOOL_MS),
    };
    const answer = await this.bound(
      running,
      call,
      'tool.execute',
      { callId, name: tool.name, input, context },
      () => void hostRequest(running.env, 'tool.cancel', { callId }, CANCEL_MS).catch(() => {}),
    );
    return call.usage ? { ...answer, usage: call.usage } : answer;
  }

  /** A private call from the app's own realm. */
  async invoke(
    app: string,
    method: string,
    params: unknown,
    context: CallContext & { call: string },
    signal: AbortSignal,
  ): Promise<unknown> {
    const running = await this.ensure(app);
    const call: RunningCall = {
      callId: context.call,
      context,
      flags: null,
      signal,
      usage: null,
      deadline: new Deadline(INVOKE_MS),
    };
    return this.bound(running, call, 'invoke', { callId: context.call, method, params });
  }

  /** Sends an event to a running host; a stopped one has nothing to hear. */
  event(app: string, name: string, data: unknown): void {
    this.running.get(app)?.env.channel.event(name, data);
  }

  /** A file of a claimed format, read through the app's reader, as a call
   *  that changes nothing and reaches nowhere. */
  async readerInvoke(
    app: string,
    params: { format: string; name: string; bytes: string },
    context: CallContext & { call: string },
    signal: AbortSignal,
  ): Promise<{ text: string }> {
    const running = await this.ensure(app);
    const call: RunningCall = {
      callId: context.call,
      context,
      flags: { mutating: false, outbound: false },
      signal,
      usage: null,
      deadline: new Deadline(TOOL_MS),
    };
    return this.bound(running, call, 'reader.invoke', { ...params, callId: context.call });
  }

  /** Starts every enabled service that is not up, so its timers run with
   *  no window and no call; a service that fails to start is logged and
   *  tried again at the next change. */
  async ensureServices(): Promise<void> {
    for (const record of this.options.catalogue.records()) {
      if (record.state !== 'enabled' || !record.available) continue;
      if (record.manifest.environment?.lifetime !== 'service') continue;
      if (this.running.has(record.id)) continue;
      await this.ensure(record.id).catch(async (e) => {
        await this.options.log.write(
          `app:${record.id}`,
          'error',
          `service did not start: ${e instanceof Error ? e.message : String(e)}`,
        );
      });
    }
  }

  /** The running call a request names, when it names one of this host's. */
  callOf(running: Running, callId: string | undefined): RunningCall | null {
    if (!callId) return null;
    return running.calls.get(callId) ?? null;
  }

  async stop(app: string, reason: string): Promise<void> {
    const running = this.running.get(app);
    if (!running || running.stopping) return;
    running.stopping = true;
    if (running.idle) clearTimeout(running.idle);
    await running.env.stop();
    if (this.running.get(app) === running) this.running.delete(app);
    await this.options.log.write(`app:${app}`, 'info', `host stopped: ${reason}`);
  }

  /** A grant changed: a host whose mounts differ from the ones it was
   *  started with restarts, because the permission model's flags are
   *  fixed at fork. A mount that went or narrowed stops the host at once,
   *  so the access ends with the grant; mounts only added or widened wait
   *  for the calls and requests in flight, so a call or a request that
   *  asked for a folder gets its answer. */
  async mountsChanged(): Promise<void> {
    for (const running of [...this.running.values()]) {
      const next = this.mountsOf(running.app);
      if (JSON.stringify(next) === JSON.stringify(running.spec.mounts)) continue;
      const added = running.spec.mounts.every((m) =>
        next.some(
          (n) =>
            n.handle === m.handle &&
            n.path === m.path &&
            (n.mode === m.mode || n.mode === 'read-write'),
        ),
      );
      if (added && (running.calls.size > 0 || running.requests > 0)) running.behind = true;
      else await this.stop(running.app, 'mounts.changed');
    }
  }

  async stopAll(reason: string): Promise<void> {
    await Promise.all([...this.running.keys()].map((app) => this.stop(app, reason)));
  }

  /** The hosts alive now, for the doctor and the environment route. */
  list(): { app: string; pid: number; since: string }[] {
    return [...this.running.values()].map((r) => ({
      app: r.app,
      pid: r.env.pid,
      since: r.env.since,
    }));
  }
}
