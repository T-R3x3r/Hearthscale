/**
 * The core's side of the app channel: every method a host may call, each
 * gated twice. The manifest's `uses` decides which namespaces exist, and
 * a request made inside a tool body is held against that body's flags:
 * `net.*` needs `outbound`, a write, an export, a run or a session write
 * needs `mutating`. Files are handles inside mounts; assets are ids owned
 * by the app; the relay carries every byte out; what the fence kept a
 * sandboxed run from raises a card at Supervised, goes to the review at
 * Auto and is allowed at Full access.
 */
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { basename, isAbsolute, join, resolve } from 'node:path';
import {
  MODEL_KINDS,
  PERMISSION_LEVEL_LABELS,
  perScheme,
  type AskFacts,
  type AskKind,
  type AskOption,
  type ChannelEvent,
  type ChannelToCore,
  type JobKind,
  type ModelKind,
  type MountPath,
  type PrincipalRef,
  type UserPart,
} from '@hearthscale/contract';
import type { GrantStore } from '../authority/grants.ts';
import type { LevelStore } from '../authority/levels.ts';
import type { LocalLog } from '../boot/log.ts';
import type { KeychainStore } from '../boot/secrets.ts';
import type { Asks } from '../consent/asks.ts';
import { atFullAccess, keptFloor, keptFrom, landed, verdictOf } from '../consent/ladder.ts';
import { appOwner, conversationOwner, type Fence } from '../env/fence.ts';
import type { Relay } from '../env/relay.ts';
import type { Jobs } from '../models/jobs.ts';
import { completionOf, type ModelRegistry } from '../models/registry.ts';
import type { AssetStore } from '../session/assets.ts';
import type { EventBus } from '../session/bus.ts';
import type { Surface } from '../surface/surface.ts';
import type { SessionStore } from '../session/store/store.ts';
import type { TurnRunner } from '../session/turn.ts';
import {
  applyEdits,
  detectLineEnding,
  normalizeToLF,
  restoreLineEndings,
  stripBom,
} from '../tools/edit-match.ts';
import { inOneFile, isInside, isOneFile, samePath } from '../tools/paths.ts';
import { atomicWrite } from '../tools/write.ts';
import type { AppCatalogue } from './catalogue.ts';
import { HostSupervisor, type Running, type RunningCall } from './hosts.ts';
import type { AppLogins } from './logins.ts';
import type { AppSettings } from './settings.ts';
import type { ProjectStore } from '../projects/projects.ts';
import type { Readers } from '../readers/readers.ts';
import type { Capabilities } from '../capabilities/index.ts';
import type { Dispatcher } from '../harness/dispatch.ts';

/** The most one `fs.read` answers. */
const READ_MAX_BYTES = 256 * 1024;
/** The wall a sandboxed run gets by default and at most. */
const RUN_WALL_MS = 120_000;
const RUN_WALL_MAX_MS = 600_000;

interface ChannelDeps {
  catalogue: AppCatalogue;
  hosts: HostSupervisor;
  grants: GrantStore;
  levels: LevelStore;
  asks: Asks;
  assets: AssetStore;
  relay: Relay;
  fence: Fence;
  secrets: KeychainStore;
  logins: AppLogins;
  store: SessionStore;
  turns: TurnRunner;
  models: ModelRegistry;
  jobs: Jobs;
  bus: EventBus;
  log: LocalLog;
  projects: ProjectStore;
  readers: Readers;
  capabilities: Capabilities;
  dispatcher: Dispatcher;
  surface: Surface;
  settings: AppSettings;
  /** The folders that hold credentials or a browser profile, which no
   *  program is given below Bypass all permissions. */
  denyRead: string[];
}

type Params<M extends keyof ChannelToCore> = ChannelToCore[M]['params'];
type Result<M extends keyof ChannelToCore> = ChannelToCore[M]['result'];

/** A refusal in the channel's words: the code first. */
function denied(what: string): Error {
  return new Error(`capability.denied: ${what}`);
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('params is an object');
  return value as Record<string, unknown>;
}

function str(value: unknown, name: string): string {
  if (typeof value !== 'string') throw new Error(`"${name}" is a string`);
  return value;
}

/** Whether an app, or one of its own sessions, holds an asset: a helper's
 *  and an archived one's count. */
export function appHolds(
  assets: AssetStore,
  store: SessionStore,
  app: string,
  id: string,
): boolean {
  return (
    assets
      .get(id)
      ?.references.some((r) =>
        r.owner.kind === 'app' ? r.owner.id === app : store.summary(r.owner.id)?.app === app,
      ) ?? false
  );
}

/** Builds the request handler for one running host. */
export function channelHandlers(deps: ChannelDeps) {
  return (running: Running) => {
    const { app } = running;
    const principal: PrincipalRef = { kind: 'app', id: app };
    const manifest = deps.catalogue.manifest(app)!;
    const uses = new Set(manifest.uses ?? []);
    const dataDir = join(running.spec.appDataDir);
    /** The programs started here, each with the conversation whose scope
     *  it runs in, when it runs in one. */
    const runs = new Map<
      string,
      {
        done: Promise<{ exitCode: number; output: string }>;
        controller: AbortController;
        session?: string;
      }
    >();
    let nextRun = 1;
    const emit = (event: ChannelEvent) => running.env.channel.event(event.name, event.data);
    /** The completions in flight, by the stream id the host chose. */
    const streams = new Map<string, AbortController>();
    /** The capability calls in flight, by the id the host chose. */
    const capabilityCalls = new Map<string, AbortController>();
    /** Aborts when the host ends, for a request made outside any call. */
    const hostEnded = new AbortController();
    // A program of a conversation ends when the conversation is deleted;
    // a change of the app's settings reaches its backend.
    const unsubscribe = deps.bus.subscribe((event) => {
      if (event.type === 'settings.changed' && event.app === app) {
        emit({ name: 'settings.changed', data: { values: event.values } });
      }
      if (event.type !== 'session.deleted') return;
      for (const run of runs.values()) if (run.session === event.id) run.controller.abort();
    });
    // What the host started ends with it.
    void running.env.ended.then(() => {
      unsubscribe();
      hostEnded.abort();
      for (const run of runs.values()) run.controller.abort();
      for (const controller of streams.values()) controller.abort();
      for (const controller of capabilityCalls.values()) controller.abort();
    });

    const needs = (namespace: string) => {
      if (!uses.has(namespace as never)) throw denied(`the manifest does not use "${namespace}"`);
    };
    const mutating = (call: RunningCall | null) => {
      if (call?.flags && !call.flags.mutating) throw denied('this tool is not declared mutating');
    };
    const outbound = (call: RunningCall | null) => {
      if (call?.flags && !call.flags.outbound) throw denied('this tool is not declared outbound');
    };
    const allowedHosts = () => deps.hosts.networkOf(app);

    /** The absolute path a mount handle and a path name, confined. A
     *  mount of one file holds that file, named by its base name, "." or
     *  "". */
    const inMount = (at: MountPath, write: boolean): string => {
      const mount = running.spec.mounts.find((m) => m.handle === at.root);
      if (!mount) throw new Error(`"${at.root}" is not a mount of this app`);
      if (write && mount.mode !== 'read-write') throw new Error(`"${at.root}" is read-only`);
      if (isAbsolute(at.path)) throw new Error('a path inside a mount is relative');
      if (isOneFile(mount.path)) {
        const file = inOneFile(mount.path, at.path);
        if (!file) throw new Error(`"${at.root}" is the one file ${basename(mount.path)}`);
        return file;
      }
      const target = resolve(mount.path, at.path || '.');
      if (!isInside(target, mount.path)) throw new Error(`"${at.path}" leaves the mount`);
      return target;
    };

    /** Whether this app started the session in another app. */
    const startedHere = (s: { startedBy?: PrincipalRef }) =>
      s.startedBy?.kind === 'app' && s.startedBy.id === app;
    /** A session of this app, or one it started elsewhere. */
    const ownSession = (id: string) => {
      const summary = deps.store.summary(id);
      if (!summary || (summary.app !== app && !startedHere(summary)))
        throw denied('not a session of this app');
      return summary;
    };
    /** The app a request names, or this app when it names none; another
     *  app only under this one's `sessions.create` grant: every app, or the
     *  ones the person named. An app that holds no conversations is
     *  refused with the choices. */
    const creatableIn = (named: unknown): string => {
      const target = typeof named === 'string' && named ? named : app;
      if (target === app) return target;
      needs('sessions.create');
      const rights = deps.grants
        .forPrincipal(principal)
        .filter((g) => g.right === 'sessions.create')
        .map((g) => g.subject);
      const allowed = (id: string) =>
        id === app || rights.includes('*') || rights.includes(`app:${id}`);
      const record = deps.catalogue.record(target);
      if (!record || record.state !== 'enabled' || !record.manifest.agent) {
        const choices = deps.catalogue
          .records()
          .filter((r) => r.state === 'enabled' && r.manifest.agent && allowed(r.id))
          .map((r) => `${r.id} (${r.manifest.name})`);
        const what =
          record && record.state === 'enabled'
            ? `${record.manifest.name} holds no conversations`
            : `no enabled app "${target}"`;
        const leave = manifest.agent ? ` Leave app out to start in ${manifest.name}.` : '';
        throw new Error(
          `${what}; the apps that hold conversations are: ${choices.join(', ') || 'none'}.${leave}`,
        );
      }
      if (!allowed(target)) {
        throw denied(
          `${manifest.name} may not start conversations in ${record.manifest.name}; the person narrowed it in Settings`,
        );
      }
      return target;
    };

    /** Asks inside the call that raised the request, so the card docks on
     *  its conversation and the call waits on it; outside any call, as an
     *  ask of no conversation. The call's time stands still meanwhile. The
     *  signal, when given, closes the card too. */
    const askFor = (
      call: RunningCall | null,
      input: { kind: AskKind; facts: AskFacts; options: AskOption[]; deadline?: number },
      signal?: AbortSignal,
    ) => {
      const until = signal && call ? AbortSignal.any([call.signal, signal]) : signal;
      const session = call?.context.session;
      const asked =
        session && call.context.turn && call.context.call
          ? deps.asks.ask({
              ...input,
              session,
              authoritySession: call.context.authoritySession ?? session,
              turn: call.context.turn,
              callId: call.context.call,
              principal,
              chain: [principal],
              origin: 'app',
              signal: until ?? call.signal,
            })
          : deps.asks.askOutside({
              ...input,
              principal,
              chain: [principal],
              ...(until && { signal: until }),
            });
      return call ? call.deadline.hold(asked) : asked;
    };

    /** The app whose level a program runs at: the app the call started
     *  in, or this app outside a call. */
    const levelAppOf = (call: RunningCall | null): string => {
      const started = call?.context.chain[0];
      return started?.kind === 'app' ? started.id : app;
    };

    /** A fenced program was kept from paths or hosts, any address
     *  included. Full access and Bypass all permissions allow it, Auto
     *  sends it to the review, and Supervised asks, each naming where a
     *  host lands; below Bypass, a path in the deny-read set is refused in
     *  words. Answers who allowed it, in words, or the refusal. */
    const violation = async (
      call: RunningCall | null,
      command: string,
      facts: { paths?: string[]; hosts?: string[] },
    ): Promise<{ allowed: true; by: string } | { allowed: false; reason: string }> => {
      const levelApp = levelAppOf(call);
      const level = deps.levels.levelFor(levelApp);
      if (level === 'bypass') return { allowed: true, by: PERMISSION_LEVEL_LABELS[level] };
      const floor = keptFloor(facts.paths, deps.denyRead);
      if (floor) return { allowed: false, reason: floor };
      if (level === 'skip') return { allowed: true, by: PERMISSION_LEVEL_LABELS[level] };
      const shown = await landed(facts);
      if (level === 'auto') {
        const session = call?.context.session ?? null;
        const reviewing = verdictOf(() =>
          deps.turns.review(
            levelApp,
            session,
            `Access for the later programs of ${manifest.name}${session ? ' in this conversation' : ''}, which the sandbox kept this program from: ${keptFrom(shown)}\nThe program:\n${command}`,
            call?.signal ?? hostEnded.signal,
          ),
        );
        const verdict = await (call ? call.deadline.hold(reviewing) : reviewing);
        return verdict.run
          ? { allowed: true, by: 'The review' }
          : { allowed: false, reason: verdict.reason };
      }
      const options: AskOption[] = [{ id: 'yes', label: 'Allow' }];
      const resolution = await askFor(call, {
        kind: 'sandbox.violation',
        facts: { tool: 'exec', command, ...shown },
        options,
      });
      return resolution.allow
        ? { allowed: true, by: 'The person' }
        : { allowed: false, reason: 'refused: the person did not allow this program' };
    };

    const handlers: {
      [M in keyof ChannelToCore]: (
        params: Params<M>,
        call: RunningCall | null,
      ) => Promise<Result<M>>;
    } = {
      log: async (p) => {
        const level = p.level === 'debug' ? 'info' : p.level;
        await deps.log.write(`app:${app}`, level, str(p.message, 'message'));
        return null;
      },

      'roots.list': async () => {
        needs('roots');
        return deps.hosts.mountsOf(app);
      },

      // The card offers the pick; what the person picks becomes a grant,
      // and the grant becomes a mount at the restart that follows the call,
      // or the answer of a request made outside any call. A request from
      // inside a tool body declared mutating asks to write what is picked;
      // any other asks to read it.
      'roots.request': async (p, call) => {
        needs('roots');
        const shape = p.shape;
        if (shape !== 'folder' && shape !== 'file')
          throw new Error('"shape" is "folder" or "file"');
        const request = async () => {
          const resolution = await askFor(call, {
            kind: 'root',
            facts: { purpose: str(p.purpose, 'purpose'), shape },
            options: [
              {
                id: 'pick',
                label: shape === 'file' ? 'Choose a file' : 'Choose a folder',
                pick: shape,
              },
            ],
          });
          const path = resolution.path;
          if (!resolution.allow || !path) return null;
          const right = call?.flags?.mutating ? 'fs.write' : 'fs.read';
          await deps.asks.mint(
            {
              principal,
              right,
              subject: path,
              label: `${manifest.name} may ${right === 'fs.write' ? 'read and write' : 'read'} ${path}`,
              createdAt: new Date().toISOString(),
            },
            resolution.answeredBy ?? principal,
          );
          return deps.hosts.mountsOf(app).find((m) => samePath(m.path, path)) ?? null;
        };
        return call ? request() : deps.hosts.answering(running, request);
      },

      'fs.read': async (p) => {
        needs('roots');
        const target = inMount(p, false);
        const bytes = await readFile(target);
        if (bytes.includes(0)) throw new Error(`${p.path} is a binary file`);
        const lines = new TextDecoder().decode(bytes.subarray(0, READ_MAX_BYTES)).split(/\r?\n/);
        const start = p.offset ? Math.max(0, Math.floor(p.offset) - 1) : 0;
        const end =
          p.limit === undefined
            ? lines.length
            : Math.min(lines.length, start + Math.floor(p.limit));
        return { text: lines.slice(start, end).join('\n') };
      },

      'fs.list': async (p) => {
        needs('roots');
        const target = inMount(p, false);
        const entries = await readdir(target, { withFileTypes: true });
        return {
          dirs: entries
            .filter((e) => e.isDirectory())
            .map((e) => e.name)
            .sort(),
          files: entries
            .filter((e) => !e.isDirectory())
            .map((e) => e.name)
            .sort(),
        };
      },

      'fs.write': async (p, call) => {
        needs('roots');
        mutating(call);
        const target = inMount(p, true);
        await atomicWrite(target, str(p.text, 'text'));
        return null;
      },

      'fs.edit': async (p, call) => {
        needs('roots');
        mutating(call);
        const target = inMount(p, true);
        const raw = await readFile(target, 'utf8');
        const { bom, text } = stripBom(raw);
        const ending = detectLineEnding(text);
        const edited = applyEdits(
          normalizeToLF(text),
          [{ oldText: str(p.old, 'old'), newText: str(p.new, 'new') }],
          target,
        );
        await atomicWrite(target, bom + restoreLineEndings(edited, ending));
        return null;
      },

      'fs.export': async (p, call) => {
        needs('roots');
        mutating(call);
        const target = inMount(p, true);
        const id = str(p.asset, 'asset');
        if (!appHolds(deps.assets, deps.store, app, id))
          throw new Error(`this app holds no asset ${id}`);
        await atomicWrite(target, await readFile(deps.assets.path(id)));
        return null;
      },

      'assets.get': async (p) => {
        const id = str(p.id, 'id');
        const asset = deps.assets.get(id);
        if (!asset || !appHolds(deps.assets, deps.store, app, id))
          throw new Error(`this app holds no asset ${id}`);
        const bytes = await readFile(deps.assets.path(id));
        const slice = p.range
          ? bytes.subarray(p.range.offset, p.range.offset + p.range.length)
          : bytes;
        return { bytes: slice.toString('base64'), mediaType: asset.mediaType };
      },

      'assets.put': async (p) => {
        const asset = await deps.assets.publish(
          Buffer.from(str(p.bytes, 'bytes'), 'base64'),
          str(p.mediaType, 'mediaType'),
          { kind: 'app', id: app },
          typeof p.name === 'string' ? p.name : undefined,
        );
        return asset.id;
      },

      'assets.import': async (p) => {
        needs('roots');
        const target = inMount(p, false);
        const asset = await deps.assets.publish(
          await readFile(target),
          str(p.mediaType, 'mediaType'),
          { kind: 'app', id: app },
          p.path.split(/[\\/]/).pop(),
        );
        return asset.id;
      },

      'assets.release': async (p) => {
        await deps.assets.release(str(p.id, 'id'), { kind: 'app', id: app });
        return null;
      },

      'net.fetch': async (p, call) => {
        outbound(call);
        return deps.relay.fetch(app, allowedHosts(), p);
      },

      'net.connect': async (p, call) => {
        outbound(call);
        return deps.relay.connect(
          { app, instance: running.env.instance },
          allowedHosts(),
          { host: str(p.host, 'host'), port: Number(p.port), tls: p.tls === true },
          emit,
        );
      },

      'net.startTls': async (p, call) => {
        outbound(call);
        return deps.relay.startTls(str(p.conn, 'conn'), running.env.instance);
      },

      'net.write': async (p, call) => {
        outbound(call);
        await deps.relay.write(
          str(p.conn, 'conn'),
          running.env.instance,
          Buffer.from(str(p.bytes, 'bytes'), 'base64'),
        );
        return null;
      },

      'net.ack': async (p) => {
        deps.relay.drained(str(p.conn, 'conn'), running.env.instance, Number(p.bytes));
        return null;
      },

      'net.close': async (p) => {
        await deps.relay.close(str(p.conn, 'conn'), running.env.instance);
        return null;
      },

      // One program under the fence, run once to its end, writing the
      // app's read-write mounts and what was allowed in the conversation
      // the call runs in, or for this app outside any, and reaching those
      // hosts, the backend's own from a body that may send data out, and
      // every address while its level is Full access. What the fence kept
      // it from is decided at its level when it ends; what is allowed goes
      // to the later programs of the same scope. A deleted conversation
      // stops its programs.
      'exec.run': async (p, call) => {
        needs('exec');
        mutating(call);
        if (
          !Array.isArray(p.argv) ||
          p.argv.length === 0 ||
          p.argv.some((a) => typeof a !== 'string')
        ) {
          throw new Error('argv is a list of strings');
        }
        const cwd = inMount(p.cwd, false);
        const wallMs = Math.min(RUN_WALL_MAX_MS, Math.max(1_000, p.wall ?? RUN_WALL_MS));
        const id = `r${nextRun++}`;
        const controller = new AbortController();
        const onOutput = (output: string) =>
          emit({ name: 'exec.output', data: { run: id, output } });
        const session = call?.context.authoritySession;
        const scope = session ? `session:${session}` : `app:${app}`;
        const levelApp = levelAppOf(call);
        const done = (async () => {
          const approved = deps.fence.approvedIn(scope);
          const { outcome, violations } = await running.env.run({
            argv: p.argv,
            cwd,
            wallMs,
            // A stop of the call that started the program stops the program.
            signal: call ? AbortSignal.any([controller.signal, call.signal]) : controller.signal,
            onOutput,
            allowed: {
              ...approved,
              // The hosts the backend reaches, only from a body that may
              // send data out, as `net` needs.
              hosts: [
                ...approved.hosts,
                ...(call?.flags && !call.flags.outbound ? [] : allowedHosts()),
              ],
              owner: session ? conversationOwner(app, session) : appOwner(app),
            },
            everyHost: () => atFullAccess(deps.levels.levelFor(levelApp)),
          });
          const notes: string[] = [];
          if (!outcome.aborted && violations.platform.length > 0) {
            notes.push(
              `The sandbox kept this program from reaching ${violations.platform.join(', ')}, the port of Hearthscale itself, which no program reaches.`,
            );
          }
          if (!outcome.aborted && (violations.paths.length > 0 || violations.hosts.length > 0)) {
            const verdict = await violation(call, p.argv.join(' '), {
              ...(violations.paths.length && { paths: violations.paths }),
              ...(violations.hosts.length && { hosts: violations.hosts }),
            });
            if (verdict.allowed) deps.fence.approve(scope, violations.paths, violations.hosts);
            notes.push(
              `The sandbox kept this program from ${keptFrom(violations)}. It ran to its end, so it may have changed files before that. ${verdict.allowed ? `${verdict.by} allowed this for the later programs: run it again if it still needs it.` : verdict.reason}`,
            );
          }
          return {
            exitCode: outcome.code ?? -1,
            output: [outcome.output, ...notes].join('\n\n').trim(),
          };
        })();
        runs.set(id, { done, controller, ...(session && { session }) });
        void done.catch(() => {});
        return { run: id };
      },

      'exec.wait': async (p) => {
        const run = runs.get(str(p.run, 'run'));
        if (!run) throw new Error(`no run ${String(p.run)}`);
        try {
          return await run.done;
        } finally {
          runs.delete(p.run);
        }
      },

      'exec.cancel': async (p) => {
        runs.get(str(p.run, 'run'))?.controller.abort();
        return null;
      },

      'store.get': async (p) => {
        needs('store');
        return storeGet(dataDir, str(p.key, 'key'));
      },

      'store.set': async (p) => {
        needs('store');
        await storeSet(dataDir, str(p.key, 'key'), p.value);
        return null;
      },

      'store.delete': async (p) => {
        needs('store');
        await storeDelete(dataDir, str(p.key, 'key'));
        return null;
      },

      'secrets.get': async (p) => {
        needs('secrets');
        return deps.secrets.get(`app:${app}/secret/${str(p.name, 'name')}`);
      },

      'secrets.set': async (p) => {
        needs('secrets');
        deps.secrets.set(`app:${app}/secret/${str(p.name, 'name')}`, str(p.value, 'value'));
        return null;
      },

      'secrets.delete': async (p) => {
        needs('secrets');
        deps.secrets.delete(`app:${app}/secret/${str(p.name, 'name')}`);
        return null;
      },

      'oauth.login': async (p, call) => {
        needs('oauth');
        outbound(call);
        const login = deps.logins.login(
          { app, name: manifest.name, hosts: allowedHosts() },
          p,
          (input, signal) => askFor(call, input, signal),
          call?.signal ?? hostEnded.signal,
        );
        return call ? call.deadline.hold(login) : login;
      },

      'oauth.token': async (p) => {
        needs('oauth');
        return deps.logins.token({ app, hosts: allowedHosts() }, str(asObject(p).issuer, 'issuer'));
      },

      'oauth.logout': async (p) => {
        needs('oauth');
        return deps.logins.logout(
          { app, name: manifest.name, hosts: allowedHosts() },
          str(asObject(p).issuer, 'issuer'),
          principal,
        );
      },

      'events.emit': async (p) => {
        needs('events');
        const name = str(p.name, 'name');
        if (p.durable) {
          if (typeof p.session !== 'string') throw new Error('a durable event names a session');
          ownSession(p.session);
          const entry = await deps.store.append(
            p.session,
            {
              type: 'app.entry',
              parent: await deps.store.leaf(p.session),
              app,
              kind: name,
              data: p.data,
              ...(typeof p.context === 'string' && { context: p.context }),
            },
            { by: principal, origin: 'app' },
          );
          deps.bus.emit({ type: 'entry', entry });
          return null;
        }
        if (typeof p.session === 'string') ownSession(p.session);
        deps.bus.emit({
          type: 'app.event',
          app,
          name,
          ...(typeof p.session === 'string' && { session: p.session }),
          data: p.data,
        });
        return null;
      },

      notify: async (p) => {
        needs('notifications');
        const title = str(p.title, 'title');
        const session = typeof p.session === 'string' ? ownSession(p.session).id : undefined;
        await deps.log.write(
          `app:${app}`,
          'info',
          `notify "${title}"${session ? ` for session ${session.slice(0, 8)}` : ''}`,
        );
        deps.bus.emit({
          type: 'notify',
          app,
          title,
          body: str(p.body, 'body'),
          ...(session && { session }),
        });
        return null;
      },

      // One completion on the app's chosen chat card or the chat role,
      // charged to the calling body's session when it runs inside one.
      'models.complete': async (p, call) => {
        needs('models');
        const stream = str(p.stream, 'stream');
        const request = completionOf(p);
        if (typeof request === 'string') throw new Error(request);
        if (streams.has(stream)) throw new Error(`stream ${stream} is already running`);
        const card = deps.models.chatCardFor(app);
        if (typeof card === 'string') throw new Error(card);
        const controller = new AbortController();
        streams.set(stream, controller);
        try {
          for await (const delta of deps.models.complete(card, request, controller.signal)) {
            if ('done' in delta && delta.usage && call) {
              call.usage = {
                input: (call.usage?.input ?? 0) + delta.usage.input,
                output: (call.usage?.output ?? 0) + delta.usage.output,
              };
            }
            emit({ name: 'models.delta', data: { stream, delta } });
          }
        } catch (e) {
          emit({
            name: 'models.delta',
            data: {
              stream,
              delta: {
                done: true,
                stop: controller.signal.aborted ? 'cancelled' : 'error',
                error: e instanceof Error ? e.message : String(e),
              },
            },
          });
        } finally {
          streams.delete(stream);
        }
        return null;
      },

      'models.cancel': async (p) => {
        needs('models');
        streams.get(str(p.stream, 'stream'))?.abort();
        return null;
      },

      'jobs.submit': async (p, call) => {
        needs('jobs');
        const kind = str(p.kind, 'kind');
        if (kind === 'chat' || !(MODEL_KINDS as readonly string[]).includes(kind))
          throw new Error(`kind is one of ${MODEL_KINDS.filter((k) => k !== 'chat').join(', ')}`);
        if (!p.input || typeof p.input !== 'object') throw new Error('input is an object');
        const audio = kind === 'transcription' ? (p.input as { audio?: unknown }).audio : null;
        if (typeof audio === 'string' && !appHolds(deps.assets, deps.store, app, audio))
          throw new Error(`this app holds no asset ${audio}`);
        const card = deps.models.cardFor(app, kind as JobKind);
        if (typeof card === 'string') throw new Error(card);
        return deps.jobs.submit(kind as JobKind, p.input, card, {
          app,
          ...(call?.context.session && { session: call.context.session }),
          ...(call?.context.call && { callId: call.context.call }),
        });
      },

      'jobs.get': async (p) => {
        needs('jobs');
        const job = deps.jobs.get(str(p.id, 'id'));
        if (!job || job.app !== app) throw new Error('no such job');
        return job;
      },

      'jobs.cancel': async (p) => {
        needs('jobs');
        const job = deps.jobs.get(str(p.id, 'id'));
        if (!job || job.app !== app) throw new Error('no such job');
        return deps.jobs.cancel(job.id)!;
      },

      // A turn's call reports through the turn; a session's call no turn
      // follows reports to the session here.
      'tool.progress': async (p, call) => {
        const output = str(p.output, 'output');
        if (call?.onOutput) call.onOutput(output);
        else if (call?.context.session && call.context.call) {
          deps.bus.emit({
            type: 'run.output',
            session: call.context.session,
            callId: call.context.call,
            output,
          });
        }
        return null;
      },

      'sessions.list': async () => {
        needs('sessions');
        return deps.store
          .list()
          .filter((s) => s.app === app || startedHere(s))
          .map((s) => ({
            id: s.id,
            app: s.app,
            title: s.title,
            createdAt: s.createdAt,
            updatedAt: s.updatedAt,
          }));
      },

      'sessions.open': async (p) => {
        needs('sessions');
        const summary = ownSession(str(p.id, 'id'));
        const entries = (await deps.store.entries(summary.id)) ?? [];
        return { id: summary.id, title: summary.title, entries };
      },

      'sessions.create': async (p, call) => {
        needs('sessions');
        mutating(call);
        const target = creatableIn(p.app);
        const agentName = typeof p.agent === 'string' && p.agent ? p.agent : 'agent';
        const agent = deps.catalogue.agentOf(target, agentName);
        if (typeof agent === 'string') throw new Error(agent);
        const project = typeof p.project === 'string' && p.project ? p.project : null;
        const refusal = project && deps.projects.fileRefusal(project, target, agentName);
        if (refusal) throw new Error(refusal);
        const id = await deps.store.create({
          app: target,
          appVersion: agent.version,
          agent: agentName,
          ...(project && { project }),
          startedBy: principal,
          by: principal,
          origin: 'app',
        });
        if (typeof p.title === 'string' && p.title.trim()) {
          deps.bus.emit({
            type: 'entry',
            entry: await deps.store.append(
              id,
              { type: 'session.title', title: p.title.trim().slice(0, 200) },
              { by: principal, origin: 'app' },
            ),
          });
        }
        if (typeof p.model === 'string' && p.model) {
          if (!deps.models.card(p.model)) throw new Error(`no model "${p.model}" in the catalogue`);
          deps.bus.emit({
            type: 'entry',
            entry: await deps.store.append(
              id,
              { type: 'session.settings', model: p.model },
              { by: principal, origin: 'app' },
            ),
          });
        }
        deps.bus.emit({ type: 'session.changed', session: id });
        if (typeof p.message === 'string' && p.message.trim()) {
          const parts: UserPart[] = [{ kind: 'text', text: p.message }];
          await deps.turns.post(id, { parts, by: principal, origin: 'app' });
        }
        return { id };
      },

      'sessions.send': async (p, call) => {
        needs('sessions');
        mutating(call);
        const summary = ownSession(str(p.id, 'id'));
        const text = str(p.text, 'text');
        if (!text.trim()) throw new Error('the message is empty');
        await deps.turns.post(summary.id, {
          parts: [{ kind: 'text', text }],
          by: principal,
          origin: 'app',
        });
        return null;
      },

      'sessions.wait': async (p) => {
        needs('sessions');
        const summary = ownSession(str(p.id, 'id'));
        return deps.turns.wait(summary.id);
      },

      'apps.list': async () =>
        deps.catalogue
          .records()
          .filter((r) => r.state === 'enabled')
          .map((r) => ({
            id: r.id,
            name: r.manifest.name,
            description: r.manifest.description,
            icon: r.manifest.icon ? perScheme(r.manifest.icon) : null,
            agent: r.manifest.agent !== undefined,
            capabilities: r.manifest.capabilities?.tools ?? [],
          })),

      'projects.list': async (p) => {
        const target = creatableIn(p.app);
        return deps.projects
          .list(target)
          .map((r) => ({ id: r.id, name: r.name, folder: r.folder }));
      },

      'models.effective': async (p) => {
        needs('models');
        const target = creatableIn(p.app);
        const kind = str(p.kind, 'kind') as ModelKind;
        if (!MODEL_KINDS.includes(kind))
          throw new Error(`"kind" is one of ${MODEL_KINDS.join(', ')}`);
        const agent = deps.catalogue.record(target)?.manifest.agent;
        return deps.models.effective(kind, {
          app: target,
          ...(agent?.model.kind === kind && { agent }),
        });
      },

      'models.for': async (p) => {
        needs('models');
        const target = creatableIn(p.app);
        const record = deps.catalogue.record(target);
        if (!record?.manifest.agent) throw new Error(`${target} has no agent`);
        return deps.models
          .cards()
          .filter((c) => c.kind === 'chat' && typeof deps.models.usableChat(c.id) !== 'string')
          .map((c) => ({ id: c.id, name: c.label, provider: c.provider }));
      },

      'capabilities.search': async (p) => {
        needs('catalogue');
        const queries = Array.isArray(p.queries)
          ? p.queries.filter((q) => typeof q === 'string')
          : [];
        if (queries.length === 0) throw new Error('"queries" names at least one query');
        return deps.capabilities.search(
          app,
          queries,
          typeof p.limit === 'number' ? p.limit : undefined,
        ).text;
      },

      // A call made inside a running call runs under it, in its
      // conversation and at its level, and the outer call's time stands
      // still meanwhile; a call the backend makes on its own is a root
      // outside any conversation.
      'capabilities.call': async (p, call) => {
        needs('catalogue');
        const id = str(p.id, 'id');
        const name = str(p.name, 'name');
        const input = asObject(p.input ?? {});
        const controller = new AbortController();
        const invocation = call
          ? deps.dispatcher.nested(call.callId, app, 'app', controller.signal)
          : deps.dispatcher.root(app, 'app', controller.signal);
        if (!invocation) throw new Error('the call this request was made in has ended');
        capabilityCalls.set(id, controller);
        try {
          const settling = deps.dispatcher.callNamed(invocation, name, input);
          const settled = await (call ? call.deadline.hold(settling) : settling);
          if (settled.isError) {
            const words = settled.content.map((c) => (c.kind === 'text' ? c.text : '')).join('\n');
            throw new Error(words || `${name} reported an error`);
          }
          return {
            content: settled.content,
            ...(settled.structured && { structured: settled.structured }),
          };
        } finally {
          capabilityCalls.delete(id);
        }
      },

      'capabilities.cancel': async (p) => {
        capabilityCalls.get(str(p.id, 'id'))?.abort();
        return null;
      },

      'settings.get': async () => deps.settings.values(app),

      ask: async (p, call) => {
        const kind = str(p.kind, 'kind');
        const declared = manifest.contributes?.asks?.find((a) => a.kind === kind);
        if (!declared) throw denied(`the manifest declares no ask "${kind}"`);
        if (!call?.context.session || !call.context.turn) {
          throw new Error('an app question is raised from inside a tool call');
        }
        const summary = deps.store.summary(call.context.session);
        if (!summary) throw new Error(`no such session ${call.context.session}`);
        const resolution = await call.deadline.hold(
          deps.asks.ask({
            session: summary.id,
            authoritySession: summary.authoritySession,
            turn: call.context.turn,
            callId: call.callId,
            kind: `app:${app}/${kind}`,
            principal,
            chain: [principal],
            facts: { title: declared.title, text: str(p.text, 'text').slice(0, 1500) },
            options: [{ id: 'done', label: 'Done' }],
            origin: call.context.origin,
            signal: call.signal,
          }),
        );
        return { allow: resolution.allow, ...(resolution.option && { option: resolution.option }) };
      },

      'surface.command': async (p, call) => {
        needs('surface');
        if (!call?.flags) throw denied('surface.command runs inside a tool call');
        const op = str(p.op, 'op');
        // Showing the page reaches no network, so any tool may ask for it.
        if (op !== 'show') outbound(call);
        const { id: _id, ...answer } = await deps.surface.dispatch(
          call,
          app,
          op,
          asObject(p.args ?? {}),
        );
        return answer;
      },

      'readers.register': async (p) => {
        needs('readers');
        const format = str(p.format, 'format');
        if (!manifest.contributes?.formats?.some((f) => f.id === format)) {
          throw new Error(`the manifest declares no format "${format}"`);
        }
        deps.readers.register(app, format);
        return null;
      },

      'readers.unregister': async (p) => {
        needs('readers');
        deps.readers.unregister(app, str(p.format, 'format'));
        return null;
      },
    };

    return async (method: string, params: unknown, callId?: string): Promise<unknown> => {
      const handler = handlers[method as keyof ChannelToCore] as
        ((p: unknown, call: RunningCall | null) => Promise<unknown>) | undefined;
      if (!handler) throw denied(`no method ${method}`);
      const call = deps.hosts.callOf(running, callId);
      return handler(asObject(params), call);
    };
  };
}

/** The app's key-value store, `app-data/<id>/store.json`: empty while the
 *  file does not exist, and refused with its path when it does not parse,
 *  rather than read as empty and overwritten. */
async function readStore(dataDir: string): Promise<Record<string, unknown>> {
  const file = join(dataDir, 'store.json');
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw e;
  }
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch (e) {
    throw new Error(`${file} does not parse (${e instanceof Error ? e.message : String(e)})`);
  }
}

async function writeStore(dataDir: string, data: Record<string, unknown>): Promise<void> {
  await mkdir(dataDir, { recursive: true });
  await atomicWrite(join(dataDir, 'store.json'), `${JSON.stringify(data, null, 2)}\n`);
}

/** One value of the store, for the channel and the realm's store routes. */
export async function storeGet(dataDir: string, key: string): Promise<unknown> {
  return (await readStore(dataDir))[key] ?? null;
}

export async function storeSet(dataDir: string, key: string, value: unknown): Promise<void> {
  const data = await readStore(dataDir);
  data[key] = value;
  await writeStore(dataDir, data);
}

export async function storeDelete(dataDir: string, key: string): Promise<void> {
  const data = await readStore(dataDir);
  delete data[key];
  await writeStore(dataDir, data);
}
