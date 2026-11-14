/**
 * The window's side of the `hearthscale/*` extensions and
 * `openai/files/open` for the views it frames. Each view calls on a client
 * of its own, which the platform answers as the view's app on the routes
 * its app's `uses` opens; the window itself does what only it can (the
 * system's picker, the sheet the person pastes a room's ticket in, a
 * surface, one on a file or an asset the view's app hands its app, a
 * conversation, a file, or a folder of the view's app it shows)
 * and tells the view what moved: its app's conversations, projects,
 * events, jobs and rooms, the downloads of every Server's models, and its
 * own completions and terminals.
 */
import { connect, viewTransport, type SessionPatch } from '@hearthscale/client';
import {
  extensionsFor,
  mediaTypeOf,
  type CardState,
  type CompletionRequest,
  type DbParams,
  type DiscoverTask,
  type HubSort,
  type IndexSearchRequest,
  type InstallTarget,
  type ModelKind,
  type OpenedFile,
  type PlatformEvent,
  type Priority,
  type Session,
  type VcsDiffQuery,
} from '@hearthscale/contract';
import type { ExtensionView, ViewExtensions } from '@hearthscale/ui';
import { client, transport } from '../platform.ts';
import { holds } from './paths.ts';

/** What the window lends the extensions: its event stream, a surface it
 *  opens beside the tile that shows a conversation, a conversation it
 *  opens in its own app, a file it opens, and the ticket of a room the
 *  person pastes for an app, or null when the person cancels. */
interface ExtensionWindow {
  subscribe(fn: (event: PlatformEvent) => void): () => void;
  openSession(session: string): void;
  askTicket(app: string): Promise<string | null>;
  openSurface(
    app: string,
    surface: string,
    near: string | null,
    at?: { path?: string; file?: OpenedFile },
  ): string | null;
  /** Opens a file of a view's app in the person's default for its kind
   *  or in its one place, or lets the person pick among its places;
   *  answers why it did not open, or null. */
  openFile(path: string, near: string | null, app: string): Promise<string | null>;
}

/** The app each conversation belongs to, which never changes. */
const sessionApps = new Map<string, Promise<string | null>>();

/** The app a conversation belongs to; null for one that is gone. */
export function appOfSession(id: string): Promise<string | null> {
  const held = sessionApps.get(id);
  if (held) return held;
  const asked = client.sessions.get(id).then(
    (session) => session.app,
    () => {
      sessionApps.delete(id);
      return null;
    },
  );
  sessionApps.set(id, asked);
  return asked;
}

/** Notes the app of each conversation a view was told of. */
function noted(sessions: Session[]): Session[] {
  for (const session of sessions) sessionApps.set(session.id, Promise.resolve(session.app));
  return sessions;
}

/** A parameter of a call, which must be text. */
function text(params: Record<string, unknown>, key: string): string {
  const value = params[key];
  if (typeof value !== 'string' || !value) throw new Error(`"${key}" is text`);
  return value;
}

/** A parameter of a call, which is text when present. */
function maybeText(params: Record<string, unknown>, key: string): string | undefined {
  return params[key] === undefined ? undefined : text(params, key);
}

/** A parameter of a call, which must be a whole number above zero. */
function count(params: Record<string, unknown>, key: string): number {
  const value = params[key];
  if (!Number.isInteger(value) || (value as number) < 1) throw new Error(`"${key}" is a count`);
  return value as number;
}

/** The scope of a repository read a call names. */
function scopeOf(params: Record<string, unknown>): VcsDiffQuery['scope'] {
  const scope = params.scope;
  if (scope !== 'working' && scope !== 'staged' && scope !== 'branch' && scope !== 'commit') {
    throw new Error('"scope" is working, staged, branch or commit');
  }
  return scope;
}

/** A path's last segment. */
const baseNameOf = (path: string) => path.split(/[\\/]/).pop() ?? '';

/** Bytes as base64. */
function base64Of(bytes: Uint8Array): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = reader.result as string;
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('the bytes did not read'));
    reader.readAsDataURL(new Blob([bytes as Uint8Array<ArrayBuffer>]));
  });
}

/** Whether a folder or a file, at its real place, lies inside one of an
 *  app's own: a folder or a file the person gave it, its data folder, or a
 *  folder of one of its projects. Each of those is read at its real place
 *  too, so a link inside one that points out of it lies outside. */
async function ownFolder(app: string, real: string): Promise<boolean> {
  const [{ mounts }, projects] = await Promise.all([
    client.apps.environment(app),
    client.projects.list(app),
  ]);
  const roots = await Promise.all(
    [...mounts.map((m) => m.path), ...projects.map((p) => p.folder)].map(
      async (root) => (await window.hearthscale.files.stat(root))?.real,
    ),
  );
  return roots.some((root) => root !== undefined && holds(root, real));
}

/** The fields of a call that are present, among `keys`. */
function present(params: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  return Object.fromEntries(keys.filter((k) => params[k] !== undefined).map((k) => [k, params[k]]));
}

/** The extensions of the views this window frames, each view served on
 *  its own client. */
export function viewExtensions(
  host: ExtensionWindow,
): (
  view: ExtensionView,
  notify: (method: string, params: Record<string, unknown>) => void,
) => ViewExtensions {
  return (view, notify) => {
    const own = connect({ transport: viewTransport(transport, view.instance) });
    const names = (entry: (typeof view.uses)[number]) => view.uses.includes(entry);
    /** The view's completions and terminal streams, by the view's ids. */
    const completions = new Map<string, AbortController>();
    const streams = new Map<string, AbortController>();
    let closed = false;
    const tell = (method: string, params: Record<string, unknown>) => {
      if (!closed) notify(method, params);
    };

    const unsubscribe = host.subscribe((event) => {
      switch (event.type) {
        case 'session.changed':
          if (names('sessions')) {
            void appOfSession(event.session).then((app) => {
              if (app === view.app)
                tell('hearthscale/sessions/changed', { session: event.session });
            });
          }
          return;
        case 'session.deleted':
          if (names('sessions')) {
            void sessionApps.get(event.id)?.then((app) => {
              sessionApps.delete(event.id);
              if (app === view.app) tell('hearthscale/sessions/deleted', { id: event.id });
            });
          }
          return;
        case 'project.changed':
          if (names('sessions')) tell('hearthscale/sessions/projects/changed', {});
          return;
        case 'app.event':
          if (names('events') && event.app === view.app) {
            tell('hearthscale/events/event', {
              name: event.name,
              ...(event.session && { session: event.session }),
              data: event.data,
            });
          }
          return;
        case 'job.progress':
          if (names('jobs') && event.job.app === view.app) {
            tell('hearthscale/jobs/progress', { job: event.job });
          }
          return;
        case 'model.download':
          if (names('models')) tell('hearthscale/models/download', { download: event.download });
          return;
        case 'model.chosen':
          if (names('models') && event.app === view.app) {
            tell('hearthscale/models/chosen', { kind: event.kind, chosen: event.chosen });
          }
          return;
        case 'peers.changed':
          if (names('peers') && event.room.app === view.app) {
            tell('hearthscale/peers/changed', { room: event.room });
          }
          return;
        case 'peers.ended':
          if (names('peers') && event.app === view.app) {
            tell('hearthscale/peers/ended', { room: event.room });
          }
          return;
        case 'peers.message':
          if (names('peers') && event.app === view.app) {
            tell('hearthscale/peers/message', {
              room: event.room,
              from: event.from,
              data: event.data,
            });
          }
          return;
      }
    });

    /** Follows a terminal of the view until it ends or the view goes. */
    const follow = (id: string) => {
      if (streams.has(id)) return;
      const controller = new AbortController();
      streams.set(id, controller);
      void (async () => {
        try {
          for await (const frame of own.terminals.stream(id, controller.signal)) {
            tell('hearthscale/terminals/frame', { id, frame });
          }
        } catch {
          // A stream the daemon ends is the terminal gone.
        } finally {
          if (streams.get(id) === controller) streams.delete(id);
        }
      })();
    };

    const call: ViewExtensions['call'] = async (method, params) => {
      switch (method) {
        case 'hearthscale/sessions/list': {
          const spawnedBy = maybeText(params, 'spawnedBy');
          return {
            sessions: noted(
              await own.sessions.list({
                archived: params.archived === true,
                ...(spawnedBy !== undefined && { spawnedBy }),
              }),
            ),
          };
        }
        case 'hearthscale/sessions/create': {
          const message = maybeText(params, 'message');
          const session = await own.sessions.create({
            app: view.app,
            ...(present(params, ['agent', 'project', 'title']) as {
              agent?: string;
              project?: string;
              title?: string;
            }),
            ...(message !== undefined && { message: { parts: [{ kind: 'text', text: message }] } }),
          });
          return { session: noted([session])[0]! };
        }
        case 'hearthscale/sessions/update': {
          const session = await own.sessions.patch(
            text(params, 'id'),
            present(params, ['title', 'project', 'pinned', 'archived', 'rank']) as SessionPatch,
          );
          return { session: noted([session])[0]! };
        }
        case 'hearthscale/sessions/delete':
          await own.sessions.delete(text(params, 'id'));
          return {};
        case 'hearthscale/sessions/fork':
          return { session: noted([await own.sessions.fork(text(params, 'id'))])[0]! };
        case 'hearthscale/sessions/send':
          await own.sessions.post(text(params, 'id'), {
            type: 'user.message',
            parts: [{ kind: 'text', text: text(params, 'text') }],
          });
          return {};
        case 'hearthscale/sessions/entries':
          return { entries: await own.sessions.entries(text(params, 'id')) };
        case 'hearthscale/sessions/projects/list':
          return { projects: await own.projects.list() };
        case 'hearthscale/sessions/projects/create':
          return { project: await own.projects.create(view.app, text(params, 'name')) };
        case 'hearthscale/sessions/projects/update':
          return {
            project: await own.projects.patch(
              text(params, 'id'),
              present(params, ['name', 'instructions', 'rank']) as {
                name?: string;
                instructions?: string;
                rank?: number;
              },
            ),
          };
        case 'hearthscale/sessions/projects/delete':
          await own.projects.delete(text(params, 'id'));
          return {};
        case 'hearthscale/store/get':
          return { value: await own.store.get(view.app, text(params, 'key')) };
        case 'hearthscale/store/set':
          await own.store.set(view.app, text(params, 'key'), params.value ?? null);
          return {};
        case 'hearthscale/store/delete':
          await own.store.delete(view.app, text(params, 'key'));
          return {};
        case 'hearthscale/db/query':
          return {
            rows: await own.db.query(view.app, text(params, 'sql'), params.params as DbParams),
          };
        case 'hearthscale/db/exec':
          return {
            ...(await own.db.exec(view.app, text(params, 'sql'), params.params as DbParams)),
          };
        case 'hearthscale/db/batch':
          return {
            results: await own.db.batch(
              view.app,
              params.statements as { sql: string; params?: DbParams }[],
            ),
          };
        case 'hearthscale/roots/list':
          return { mounts: (await own.apps.environment(view.app)).mounts };
        case 'hearthscale/roots/request':
          return {
            mount: await window.hearthscale.views.pickRoot(
              view.app,
              text(params, 'purpose'),
              params.shape as 'folder' | 'file',
              params.mode as 'read' | 'read-write',
            ),
          };
        case 'hearthscale/fs/list':
          return { ...(await own.fs.list(text(params, 'path'), view.app)) };
        case 'hearthscale/fs/read':
          return { ...(await own.fs.read(text(params, 'path'), view.app)) };
        case 'hearthscale/fs/raw': {
          const path = text(params, 'path');
          const bytes = await own.fs.raw(path, view.app, new AbortController().signal);
          return { data: await base64Of(bytes), mediaType: mediaTypeOf(path) };
        }
        case 'hearthscale/fs/icon': {
          const path = text(params, 'path');
          if (params.folder !== true) {
            // A file's icon is its kind's, read from its name alone.
            return { icon: await window.hearthscale.files.icon(baseNameOf(path)) };
          }
          const { mounts } = await own.apps.environment(view.app);
          if (!mounts.some((mount) => holds(mount.path, path))) {
            throw new Error('This path is outside the folders and files the person gave this app.');
          }
          return { icon: await window.hearthscale.files.folderIcon(path) };
        }
        case 'hearthscale/vcs/repo':
          return { repo: await own.vcs.repo(text(params, 'path'), view.app) };
        case 'hearthscale/vcs/refs':
          return { ...(await own.vcs.refs(text(params, 'root'), view.app)) };
        case 'hearthscale/vcs/log':
          return {
            ...(await own.vcs.log(text(params, 'root'), text(params, 'base'), view.app)),
          };
        case 'hearthscale/vcs/diff': {
          const base = maybeText(params, 'base');
          const commit = maybeText(params, 'commit');
          const paths = params.paths;
          if (
            paths !== undefined &&
            (!Array.isArray(paths) || paths.some((p) => typeof p !== 'string'))
          ) {
            throw new Error('"paths" is a list of text');
          }
          return {
            ...(await own.vcs.diff(
              {
                root: text(params, 'root'),
                scope: scopeOf(params),
                ...(base !== undefined && { base }),
                ...(commit !== undefined && { commit }),
                ...(paths !== undefined && { paths: paths as string[] }),
              },
              view.app,
            )),
          };
        }
        case 'hearthscale/vcs/file': {
          const commit = maybeText(params, 'commit');
          return {
            ...(await own.vcs.file(
              {
                root: text(params, 'root'),
                scope: scopeOf(params),
                ...(commit !== undefined && { commit }),
                path: text(params, 'path'),
              },
              view.app,
            )),
          };
        }
        case 'hearthscale/models/complete': {
          const stream = text(params, 'stream');
          if (completions.has(stream)) throw new Error(`the completion "${stream}" is running`);
          const controller = new AbortController();
          completions.set(stream, controller);
          try {
            for await (const delta of own.models.complete(
              { ...(params.request as CompletionRequest), priority: params.priority as Priority },
              controller.signal,
            )) {
              tell('hearthscale/models/delta', { stream, delta });
            }
          } catch (e) {
            if (!controller.signal.aborted) throw e;
          } finally {
            completions.delete(stream);
          }
          return {};
        }
        case 'hearthscale/models/cancel':
          completions.get(text(params, 'stream'))?.abort();
          return {};
        case 'hearthscale/models/list': {
          const kind = maybeText(params, 'kind');
          const task = maybeText(params, 'task');
          const state = maybeText(params, 'state');
          return {
            ...(await own.models.cards({
              app: view.app,
              ...(kind !== undefined && { kind }),
              ...(task !== undefined && { task }),
              ...(state !== undefined && { state: state as CardState }),
            })),
          };
        }
        case 'hearthscale/models/servers':
          return { servers: await own.models.servers() };
        case 'hearthscale/models/recommended':
          return { cards: await own.models.recommended(text(params, 'kind') as ModelKind) };
        case 'hearthscale/models/discover': {
          const search = params.search;
          if (search !== undefined && typeof search !== 'string') {
            throw new Error('"search" is text');
          }
          const sort = maybeText(params, 'sort');
          return {
            repositories: await own.models.discover(text(params, 'server'), {
              task: text(params, 'task') as DiscoverTask,
              ...(search !== undefined && { search }),
              ...(sort !== undefined && { sort: sort as HubSort }),
            }),
          };
        }
        case 'hearthscale/models/repository':
          return {
            listing: await own.models.repository(text(params, 'server'), text(params, 'repo')),
          };
        case 'hearthscale/models/install':
          return {
            ...(await own.apps.installModel(view.app, params.target as InstallTarget)),
          };
        case 'hearthscale/jobs/submit': {
          const model = maybeText(params, 'model');
          return {
            job: await own.jobs.submit({
              kind: text(params, 'kind'),
              input: params.input as Record<string, unknown>,
              ...(model !== undefined && { model }),
              app: view.app,
              priority: params.priority as Priority,
            }),
          };
        }
        case 'hearthscale/jobs/get':
          return { job: await own.jobs.get(text(params, 'id')) };
        case 'hearthscale/jobs/cancel':
          return { job: await own.jobs.cancel(text(params, 'id')) };
        case 'hearthscale/terminals/open': {
          const id = text(params, 'id');
          const terminal = await own.terminals.open({
            id,
            app: view.app,
            cwd: text(params, 'cwd'),
            cols: count(params, 'cols'),
            rows: count(params, 'rows'),
          });
          follow(id);
          return { terminal };
        }
        case 'hearthscale/terminals/write':
          await own.terminals.write(text(params, 'id'), params.data as string);
          return {};
        case 'hearthscale/terminals/resize':
          await own.terminals.resize(
            text(params, 'id'),
            count(params, 'cols'),
            count(params, 'rows'),
          );
          return {};
        case 'hearthscale/terminals/close': {
          const id = text(params, 'id');
          streams.get(id)?.abort();
          await own.terminals.close(id);
          return {};
        }
        case 'hearthscale/surfaces/open': {
          const session = maybeText(params, 'session');
          const path = maybeText(params, 'path');
          const file = maybeText(params, 'file');
          const asset = maybeText(params, 'asset');
          const handed = file !== undefined || asset !== undefined;
          if (params.surface === undefined && !handed) {
            if (session === undefined || path !== undefined) {
              throw new Error(
                '"surface" names what opens; only a conversation, a file and an asset open without one',
              );
            }
            const owner = await appOfSession(session);
            if (owner === null) throw new Error(`there is no conversation "${session}"`);
            const named = maybeText(params, 'app');
            if (named !== undefined && named !== owner) {
              throw new Error(`"${session}" is no conversation of ${named}`);
            }
            host.openSession(session);
            return {};
          }
          if (session !== undefined) {
            throw new Error('a surface opens on no conversation; a conversation opens alone');
          }
          const app = maybeText(params, 'app') ?? view.app;
          if (path !== undefined && !path.startsWith('/')) throw new Error('"path" starts with /');
          if (handed) {
            if (path !== undefined)
              throw new Error('a view opens at a path or on a file, not both');
            const request = {
              app,
              ...(params.surface !== undefined && { surface: text(params, 'surface') }),
              ...(file !== undefined && { file }),
              ...(asset !== undefined && { asset }),
            };
            // The surface opens first, so a hand-off whose surface does not
            // open leaves nothing handed.
            const opened = await own.opens.check(request);
            const refused = host.openSurface(opened.app, opened.surface, view.session ?? null, {
              file: opened.file,
            });
            if (refused) throw new Error(refused);
            await own.opens.hand(request);
            return {};
          }
          const refused = host.openSurface(
            app,
            text(params, 'surface'),
            view.session ?? null,
            path === undefined ? {} : { path },
          );
          if (refused) throw new Error(refused);
          return {};
        }
        case 'hearthscale/peers/rooms':
          return { rooms: await own.peers.rooms(view.app) };
        case 'hearthscale/peers/create':
          return { room: await own.peers.open(view.app) };
        case 'hearthscale/peers/join': {
          const ticket = await host.askTicket(view.app);
          return { room: ticket === null ? null : await own.peers.join(view.app, ticket) };
        }
        case 'hearthscale/peers/send':
          await own.peers.send(view.app, text(params, 'room'), params.data ?? null);
          return {};
        case 'hearthscale/peers/leave':
          await own.peers.leave(view.app, text(params, 'room'));
          return {};
        case 'hearthscale/index/search':
          return {
            ...(await own.index.search({
              ...(present(params, ['limit', 'legs', 'place', 'phrase']) as Omit<
                IndexSearchRequest,
                'query'
              >),
              query: text(params, 'query'),
            })),
          };
        case 'openai/files/open': {
          const found = await window.hearthscale.files.stat(text(params, 'path'));
          if (!found) throw new Error('This file does not exist.');
          if (!(await ownFolder(view.app, found.real))) {
            throw new Error(
              found.dir
                ? 'This folder is outside the app’s own folders and the folders the person gave the app.'
                : 'This file is outside the app’s own folders and the folders and files the person gave the app.',
            );
          }
          if (found.dir) {
            await client.opens.system({ path: found.real, app: view.app });
            const failed = await window.hearthscale.openPath(found.real);
            if (failed) throw new Error(failed);
            return {};
          }
          const refused = await host.openFile(found.real, view.session ?? null, view.app);
          if (refused) throw new Error(refused);
          return {};
        }
      }
    };

    /** One message on the app's chat card, its text whole: the card the
     *  app's chat runs on is read first, so a card that cannot run is
     *  refused with its reason. */
    const sample: ViewExtensions['sample'] = async (request) => {
      if (!names('models')) throw new Error('the app does not name "models" in "uses"');
      const models = await client.models.list();
      const chosen = models.appEffective[view.app]?.chat ?? models.effective.chat;
      if (chosen.card === null) throw new Error(chosen.reason);
      const controller = new AbortController();
      const key = `sampling:${crypto.randomUUID()}`;
      completions.set(key, controller);
      let text = '';
      try {
        for await (const delta of own.models.complete(
          {
            messages: [
              ...(request.system ? [{ role: 'system' as const, content: request.system }] : []),
              ...request.messages.map((m) => ({ role: m.role, content: m.text })),
            ],
            sampling: {
              maxTokens: request.maxTokens,
              ...(request.temperature !== undefined && { temperature: request.temperature }),
            },
          },
          controller.signal,
        )) {
          if ('text' in delta) {
            if (!delta.reasoning) text += delta.text;
            continue;
          }
          if (delta.stop === 'error' || delta.stop === 'cancelled')
            throw new Error(delta.error ?? `the completion ended: ${delta.stop}`);
          return {
            text,
            model: chosen.card,
            stop: delta.stop === 'length' ? 'maxTokens' : 'endTurn',
          };
        }
      } finally {
        completions.delete(key);
      }
      throw new Error('the completion ended without its last frame');
    };

    /** The files the person picks for the view's app, a handoff that
     *  shows at every level. */
    const selectFiles: ViewExtensions['selectFiles'] = async ({ accept, multiple }) => {
      const extensions = accept ? extensionsFor(accept) : undefined;
      if (extensions?.length === 0) {
        throw new Error(`the host knows no file of the kinds ${accept!.join(', ')}`);
      }
      const paths = await window.hearthscale.pickFiles({
        ...(extensions && { extensions }),
        multiple,
      });
      return paths.length ? client.opens.picked({ app: view.app, paths }) : [];
    };
    const upload: ViewExtensions['upload'] = async (file) =>
      (await client.views.upload(view.instance, file)).asset;

    return {
      call,
      sample,
      selectFiles,
      upload,
      close: () => {
        closed = true;
        unsubscribe();
        for (const controller of [...completions.values(), ...streams.values()]) {
          controller.abort();
        }
      },
    };
  };
}
