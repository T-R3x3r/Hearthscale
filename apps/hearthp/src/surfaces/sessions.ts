/**
 * The session routes: create, list, read, the events a surface posts into
 * a session, the folders and files attached to it, the leaf, the filing
 * and the delete. Session ids are UUIDs minted here; anything else in
 * `:id` never reaches the store.
 */
import { Hono } from 'hono';
import { stream } from 'hono/streaming';
import { basename, isAbsolute, relative, resolve, sep } from 'node:path';
import { stat } from 'node:fs/promises';
import type {
  Budget,
  Entry,
  PrincipalRef,
  Session,
  SessionEvent,
  SessionRoot,
  UserPart,
} from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { HostSupervisor } from '../apps/hosts.ts';
import type { AuthorityLog } from '../authority/log.ts';
import { conversationOwner, type Fence } from '../env/fence.ts';
import type { GrantStore } from '../authority/grants.ts';
import { fileHandle, folderHandle, resolveIn, rootHolds } from '../session/roots.ts';
import type { AssetStore } from '../session/assets.ts';
import { forkSession } from '../session/fork.ts';
import type { ProjectStore } from '../projects/projects.ts';
import type { Surface } from '../surface/surface.ts';
import { Refusal, ownApp, refusing, scoped, type Variables } from '../authority/principals.ts';
import { STORAGE_FLOOR_BYTES, freeBytes } from '../boot/storage.ts';
import type { ModelRegistry } from '../models/registry.ts';
import type { EventBus } from '../session/bus.ts';
import type { SessionRecord, SessionStore } from '../session/store/store.ts';
import type { Processes } from '../harness/processes.ts';
import type { Programs } from '../harness/programs.ts';
import type { TurnRunner } from '../session/turn.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SessionRoutesOptions {
  store: SessionStore;
  apps: AppCatalogue;
  hosts: HostSupervisor;
  models: ModelRegistry;
  turns: TurnRunner;
  bus: EventBus;
  dataRoot: string;
  grants: GrantStore;
  authority: AuthorityLog;
  assets: AssetStore;
  projects: ProjectStore;
  surface: Surface;
  programs: Programs;
  processes: Processes;
  fence: Fence;
}

/** The parts of a posted message, checked: text, attachments the
 *  session holds a reference to, and the files and skills it names. */
function checkParts(value: unknown, session: string, assets: AssetStore): UserPart[] {
  if (!Array.isArray(value) || value.length === 0)
    throw new Refusal('invalid', 'parts is required');
  const parts: UserPart[] = [];
  for (const part of value as {
    kind?: unknown;
    text?: unknown;
    asset?: unknown;
    name?: unknown;
    root?: unknown;
    path?: unknown;
  }[]) {
    if (part?.kind === 'text' && typeof part.text === 'string') {
      parts.push({ kind: 'text', text: part.text });
      continue;
    }
    if (
      part?.kind === 'asset' &&
      typeof part.asset === 'string' &&
      typeof part.name === 'string' &&
      part.name
    ) {
      const asset = assets.get(part.asset);
      if (!asset || !assets.held(part.asset, { kind: 'session', id: session })) {
        throw new Refusal('invalid', `this session holds no attachment ${part.asset}`);
      }
      parts.push({ kind: 'asset', asset: part.asset, name: part.name, mediaType: asset.mediaType });
      continue;
    }
    if (part?.kind === 'file' && typeof part.root === 'string' && typeof part.path === 'string') {
      parts.push({ kind: 'file', root: part.root, path: part.path });
      continue;
    }
    if (part?.kind === 'skill' && typeof part.name === 'string' && part.name) {
      parts.push({ kind: 'skill', name: part.name });
      continue;
    }
    throw new Refusal(
      'invalid',
      'a part is { kind: "text", text }, { kind: "asset", asset, name }, { kind: "file", root, path } or { kind: "skill", name }',
    );
  }
  if (!parts.some((p) => p.kind !== 'text' || p.text.trim())) {
    throw new Refusal('invalid', 'the message has no text, no attachment, no file and no skill');
  }
  return parts;
}

/** The budget a body asks for, against the one in force: a whole number
 *  above zero per field, null lifts a cap where lifting is allowed, and a
 *  realm may only lower. `lift` allows null on a person's own change. */
function checkBudget(value: unknown, current: Budget, realm: boolean, lift = false): Budget {
  if (value === undefined) return current;
  if (!value || typeof value !== 'object') throw new Refusal('invalid', 'budget is an object');
  const asked = value as { tokens?: unknown; rounds?: unknown };
  const next: Budget = { ...current };
  for (const field of ['tokens', 'rounds'] as const) {
    const v = asked[field];
    if (v === undefined) continue;
    if (v === null) {
      if (realm || !lift) throw new Refusal('invalid', `${field} cannot be lifted here`);
      delete next[field];
      continue;
    }
    if (typeof v !== 'number' || !Number.isInteger(v) || v <= 0)
      throw new Refusal('invalid', `${field} is a whole number above zero`);
    const limit = current[field];
    if (realm && (limit === undefined || v > limit))
      throw new Refusal('invalid', `a realm may only lower ${field}`);
    next[field] = v;
  }
  return next;
}

export function sessionRoutes(options: SessionRoutesOptions): Hono<{ Variables: Variables }> {
  const { store, apps, models, turns, bus } = options;
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface', 'realm'));

  const emitEntry = (entry: Entry) => bus.emit({ type: 'entry', entry });
  /** A session as the routes answer it: with its agent's name and the card
   *  its next turn runs on. */
  const present = (record: SessionRecord): Session => {
    const agent = apps.agentOf(record.app, record.agent);
    return {
      ...record,
      agentName: apps.agentName(record.app, record.agent),
      effective:
        typeof agent === 'string'
          ? { card: null, reason: agent }
          : models.effective('chat', {
              app: record.app,
              agent: agent.agent,
              session: record.model ?? null,
            }),
    };
  };
  const presentId = (id: string): Session => present(store.summary(id)!);
  /** The files and skills a message names, checked against what the
   *  session reaches now: a file or a folder that exists inside one of
   *  its roots, by a path relative to the root, and a skill its agent
   *  carries. */
  const checkNamed = async (id: string, parts: UserPart[]): Promise<void> => {
    if (!parts.some((p) => p.kind === 'file' || p.kind === 'skill')) return;
    const reach = await turns.reachOf(id);
    if (typeof reach === 'string') throw new Refusal('refused', reach);
    for (const part of parts) {
      if (part.kind === 'skill' && !reach.skills.some((s) => s.name === part.name)) {
        throw new Refusal('invalid', `this conversation's agent carries no skill "${part.name}"`);
      }
      if (part.kind !== 'file') continue;
      if (isAbsolute(part.path) || part.path.startsWith('~')) {
        throw new Refusal('invalid', `the path of a file is relative to its root: ${part.path}`);
      }
      const resolved = resolveIn(reach.roots, part.root, part.path);
      if (typeof resolved === 'string') throw new Refusal('invalid', resolved);
      if ('outside' in resolved || !(await stat(resolved.path).catch(() => null))) {
        throw new Refusal('invalid', `nothing is at ${part.path} in the root ${part.root}`);
      }
    }
  };
  /** Adds a root to the session's attached roots, durably, as the
   *  person's act; one with the same handle is replaced. The fence is
   *  given the root ahead of the session's next command. */
  const attach = async (
    id: string,
    attached: SessionRoot[],
    root: SessionRoot,
    by: PrincipalRef,
  ): Promise<void> => {
    emitEntry(
      await store.append(
        id,
        {
          type: 'session.roots',
          attached: [...attached.filter((r) => r.handle !== root.handle), root],
        },
        { by, origin: 'user', fsync: true },
      ),
    );
    await options.authority.append(by, { type: 'root.attached', session: id, path: root.path });
    bus.emit({ type: 'session.changed', session: id });
    turns.readyCommands(id);
  };
  /** The session a route names, which a realm reaches only for its own app. */
  const own = (c: { get(key: 'caller'): Variables['caller'] }, id: string) => {
    const summary = store.summary(id);
    if (!summary) throw new Refusal('not-found', 'no such session');
    ownApp(c.get('caller'), summary.app);
    return summary;
  };
  /** A project a session of this app's agent is filed in, checked. */
  const checkProject = (project: unknown, appId: string, agentKey: string): string => {
    if (typeof project !== 'string' || !project)
      throw new Refusal('invalid', 'project names one of the app’s projects');
    const refusal = options.projects.fileRefusal(project, appId, agentKey);
    if (refusal) {
      const own = options.projects.get(project)?.app === appId;
      throw new Refusal(own ? 'invalid' : 'not-found', refusal);
    }
    return project;
  };

  /** Deletes a session, the helpers it started, the grants its tree
   *  held and the folders the fence kept for it. */
  const removeSession = async (id: string, by: PrincipalRef): Promise<void> => {
    const app = store.summary(id)?.app;
    for (const doomed of [id, ...store.helpers(id).map((s) => s.id)]) {
      await turns.stop(doomed);
      turns.forget(doomed);
      await options.programs.forget(doomed);
      await options.processes.forget(doomed);
      // Only the app that holds the conversation, and the one that
      // started it, hear that it is gone.
      const summary = store.summary(doomed);
      const told = new Set([
        summary?.app,
        summary?.startedBy?.kind === 'app' ? summary.startedBy.id : undefined,
      ]);
      await store.delete(doomed);
      await options.assets.releaseAll({ kind: 'session', id: doomed });
      bus.emit({ type: 'session.deleted', id: doomed });
      for (const holder of told)
        if (holder) options.hosts.event(holder, 'session.deleted', { id: doomed });
    }
    const dropped = await options.grants.dropSession(id);
    for (const grant of dropped) {
      await options.authority.append(by, { type: 'grant.revoked', grant });
    }
    if (dropped.length > 0) bus.emit({ type: 'grant.changed' });
    if (app) options.fence.forget(conversationOwner(app, id));
  };

  // `/:id/*` covers `/:id` as well.
  app.use('/:id/*', async (c, next) => {
    if (!UUID.test(c.req.param('id'))) throw new Refusal('not-found', 'no such session');
    return next();
  });

  app.post('/', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      app?: unknown;
      agent?: unknown;
      title?: unknown;
      message?: unknown;
      budget?: unknown;
      project?: unknown;
    };
    if (typeof body.app !== 'string' || !body.app) throw new Refusal('invalid', 'app is required');
    ownApp(c.get('caller'), body.app);
    if (body.agent !== undefined && (typeof body.agent !== 'string' || !body.agent))
      throw new Refusal('invalid', 'agent names one of the app’s agents');
    const agentKey = typeof body.agent === 'string' ? body.agent : 'agent';
    const project =
      body.project === undefined ? null : checkProject(body.project, body.app, agentKey);
    const agent = apps.agentOf(body.app, agentKey);
    if (typeof agent === 'string') throw new Refusal('refused', agent);
    const by = c.get('caller').principal;
    const origin = c.get('caller').scope === 'realm' ? 'realm' : 'user';
    // A budget in the body narrows the manifest's; a realm may not widen
    // it, and a manifest with no limit gives a realm none to set.
    const budget = checkBudget(body.budget, agent.agent.budget ?? {}, origin === 'realm');
    const id = await store.create({
      app: body.app,
      appVersion: agent.version,
      agent: agentKey,
      budget,
      ...(project && { project }),
      by,
      origin,
    });
    // The files and skills a message names are checked against the new
    // session's reach; a refused message takes the session with it.
    let parts: UserPart[] | null = null;
    if (body.message !== undefined) {
      try {
        parts = checkParts((body.message as { parts?: unknown })?.parts, id, options.assets);
        await checkNamed(id, parts);
      } catch (e) {
        await removeSession(id, by);
        throw e;
      }
    }
    if (typeof body.title === 'string' && body.title.trim()) {
      emitEntry(
        await store.append(
          id,
          { type: 'session.title', title: body.title.trim().slice(0, 200) },
          { by, origin },
        ),
      );
    }
    bus.emit({ type: 'session.changed', session: id });
    if (parts) await turns.post(id, { parts, by, origin });
    return c.json(presentId(id), 201);
  });

  app.get('/', (c) => {
    const parent = c.req.query('spawnedBy');
    const caller = c.get('caller');
    const appId = caller.scope === 'realm' ? caller.realm.app : c.req.query('app');
    return c.json(
      store
        .list({
          ...(appId && { app: appId }),
          archived: c.req.query('archived') === 'true',
          ...(parent !== undefined && { spawnedBy: parent === '' ? null : parent }),
        })
        .map(present),
    );
  });

  app.delete('/', scoped('surface'), async (c) => {
    const appId = c.req.query('app');
    if (!appId) throw new Refusal('invalid', 'app is required');
    const doomed = store.listAll({ app: appId });
    for (const row of doomed) await removeSession(row.id, c.get('caller').principal);
    return c.json({ deleted: doomed.length });
  });

  app.get('/:id', (c) => c.json(present(own(c, c.req.param('id')))));

  // The transcript, one JSON entry per line: a bounded response whatever
  // the session's size. `?path=leaf` narrows to the current branch and
  // `?after=<seq>` to the increment a client is missing.
  app.get('/:id/entries', async (c) => {
    const id = c.req.param('id');
    own(c, id);
    if (c.get('caller').scope === 'surface')
      options.surface.noteReader(id, c.get('caller').attachment);
    const entries =
      c.req.query('path') === 'leaf' ? await store.leafPath(id) : await store.entries(id);
    if (!entries) throw new Refusal('not-found', 'no such session');
    const after = Number(c.req.query('after'));
    const chosen = Number.isFinite(after) ? entries.filter((e) => e.seq > after) : entries;
    c.header('content-type', 'application/x-ndjson');
    return stream(c, async (body) => {
      for (const entry of chosen) await body.write(`${JSON.stringify(entry)}\n`);
    });
  });

  /** Stops one program of a session, from its row. */
  app.post('/:id/cells/:cell/stop', async (c) => {
    const id = c.req.param('id');
    own(c, id);
    const cell = options.programs.cellOf(id, Number(c.req.param('cell')));
    if (!cell || cell.outcome) {
      throw new Refusal('not-found', 'no such program runs in this conversation');
    }
    await options.programs.stop(cell, 'stopped by the person');
    return c.json({ stopped: true });
  });

  /** Stops one command that runs in the background, from its row. */
  app.post('/:id/processes/:process/stop', async (c) => {
    const id = c.req.param('id');
    own(c, id);
    const proc = options.processes.procOf(id, Number(c.req.param('process')));
    if (!proc || proc.end) {
      throw new Refusal('not-found', 'no such command runs in this conversation');
    }
    await options.processes.stop(proc, 'stopped by the person');
    return c.json({ stopped: true });
  });

  app.post('/:id/events', async (c) => {
    const id = c.req.param('id');
    const summary = own(c, id);
    const event = (await c.req.json().catch(() => ({}))) as Partial<SessionEvent> &
      Record<string, unknown>;
    const by: PrincipalRef = c.get('caller').principal;
    const origin = c.get('caller').scope === 'realm' ? 'realm' : 'user';
    if (event.type === 'user.interrupt') {
      const turn = turns.interrupt(id);
      // The Stop of a conversation stops its helpers' running turns too.
      const helpers = store.helpers(id).filter((h) => turns.interrupt(h.id)).length;
      const programs = await options.programs.stopSession(id, 'stopped by the person');
      if (!turn && helpers === 0 && programs === 0) {
        throw new Refusal('invalid', 'nothing is running');
      }
      return c.json({ interrupted: true });
    }
    if (event.type === 'user.budget') {
      const next = checkBudget(
        { tokens: event.tokens, rounds: event.rounds },
        summary.budget,
        origin === 'realm',
        true,
      );
      emitEntry(await store.append(id, { type: 'session.budget', ...next }, { by, origin }));
      bus.emit({ type: 'session.changed', session: id });
      return c.json({ budget: next });
    }
    if (event.type !== 'user.message')
      throw new Refusal('invalid', 'the event is user.message, user.interrupt or user.budget');
    const parts = checkParts(event.parts, id, options.assets);
    await checkNamed(id, parts);
    const agent = apps.agentOf(summary.app, summary.agent);
    if (typeof agent === 'string') throw new Refusal('refused', agent);
    if ((await freeBytes(options.dataRoot)) < STORAGE_FLOOR_BYTES) {
      throw new Refusal('storage.full', 'the disk is below the 500 MB free-space floor');
    }
    if (!turns.isRunning(id)) {
      const leaf = await store.leaf(id);
      if (event.expectedLeaf !== undefined && event.expectedLeaf !== leaf) {
        return c.json({ error: 'stale-leaf', message: 'the branch moved', leaf }, 409);
      }
      if (typeof event.model === 'string') {
        if (!models.card(event.model))
          throw new Refusal('invalid', `no model "${event.model}" in the catalogue`);
        if (summary.model !== event.model) {
          emitEntry(
            await store.append(
              id,
              { type: 'session.settings', model: event.model },
              { by, origin },
            ),
          );
        }
      }
    }
    const outcome = await turns.post(id, { parts, by, origin });
    if (c.get('caller').scope === 'surface')
      options.surface.noteMessage(id, c.get('caller').attachment);
    bus.emit({ type: 'session.changed', session: id });
    return c.json({ [outcome]: true }, 202);
  });

  // A fold now, on the person's request, with an optional focus for the
  // summariser; the answer says whether it folded, and the fold or its
  // failure arrives as an entry too.
  app.post('/:id/compact', async (c) => {
    const id = c.req.param('id');
    own(c, id);
    const body = (await c.req.json().catch(() => ({}))) as { focus?: unknown };
    if (body.focus !== undefined && typeof body.focus !== 'string')
      throw new Refusal('invalid', 'focus is text');
    const focus = typeof body.focus === 'string' ? body.focus.slice(0, 500) : undefined;
    const result = await turns.compact(id, focus, c.req.raw.signal);
    if (result === 'turn-running') throw new Refusal('turn-running', 'a turn is running');
    if (result.folded) bus.emit({ type: 'session.changed', session: id });
    return c.json(result);
  });

  // The prompt as the next turn will send it: every layer's text and
  // cost, the tool costs, the prefix hash and the context estimate.
  app.get('/:id/harness', async (c) => {
    const id = c.req.param('id');
    own(c, id);
    const view = await turns.harness(id);
    if (typeof view === 'string') throw new Refusal('refused', view);
    return c.json(view);
  });

  // The fork carries the folders and files attached to the session, so
  // the files its messages name still resolve.
  app.post('/:id/fork', async (c) => {
    const id = c.req.param('id');
    own(c, id);
    const body = (await c.req.json().catch(() => ({}))) as { leaf?: unknown };
    if (body.leaf !== undefined && (typeof body.leaf !== 'string' || !body.leaf))
      throw new Refusal('invalid', 'leaf names an entry');
    const leaf = typeof body.leaf === 'string' ? body.leaf : null;
    const forked = await refusing('invalid', () =>
      forkSession({ store, assets: options.assets }, id, leaf, c.get('caller').principal),
    );
    for (const root of store.summary(forked)?.roots ?? []) {
      await options.authority.append(c.get('caller').principal, {
        type: 'root.attached',
        session: forked,
        path: root.path,
      });
    }
    bus.emit({ type: 'session.changed', session: forked });
    return c.json(presentId(forked), 201);
  });

  // A folder the person picked joins the session's roots; the picker was
  // the consent, so no card is raised. The data root, a deny-read folder
  // and a path that leaves itself through a link are refused.
  app.post('/:id/roots', scoped('surface'), async (c) => {
    const id = c.req.param('id');
    const state = await store.open(id);
    if (!state) throw new Refusal('not-found', 'no such session');
    const body = (await c.req.json().catch(() => ({}))) as { path?: unknown; mode?: unknown };
    if (typeof body.path !== 'string' || !body.path.trim())
      throw new Refusal('invalid', 'path is required');
    const { mode } = body;
    if (mode !== 'read' && mode !== 'read-write')
      throw new Refusal('invalid', 'mode is read or read-write');
    const path = resolve(body.path);
    const info = await stat(path).catch(() => null);
    if (!info?.isDirectory()) throw new Refusal('invalid', `${path} is not a folder`);
    const refusal = await options.grants.fileRefusal(path);
    if (refusal) throw new Refusal('refused', refusal);
    await attach(
      id,
      state.roots,
      { handle: folderHandle(path), path, mode, kind: 'folder' },
      c.get('caller').principal,
    );
    return c.json(presentId(id));
  });

  // A file the person chose in the shell, answered as the part a message
  // names it by: inside a read-write root of the session, that root and
  // the path in it; anywhere else, a root of its own that holds this one
  // file, read and write. The choice was the consent, so no card is
  // raised; a file a grant may not cover is refused. A realm's bridge
  // sends only the path of a file the person dropped, pasted or picked.
  app.post('/:id/files', async (c) => {
    const id = c.req.param('id');
    own(c, id);
    const state = await store.open(id);
    if (!state) throw new Refusal('not-found', 'no such session');
    const body = (await c.req.json().catch(() => ({}))) as { path?: unknown };
    if (typeof body.path !== 'string' || !isAbsolute(body.path))
      throw new Refusal('invalid', 'path is the absolute path of a file');
    const path = resolve(body.path);
    const info = await stat(path).catch(() => null);
    if (!info) throw new Refusal('invalid', `${path} does not exist`);
    if (info.isDirectory()) {
      throw new Refusal(
        'invalid',
        `${path} is a folder; a folder is attached to the conversation as a root`,
      );
    }
    const reach = await turns.reachOf(id);
    if (typeof reach === 'string') throw new Refusal('refused', reach);
    const within = reach.roots
      .filter((r) => r.mode === 'read-write' && rootHolds(r, path))
      .sort((a, b) => b.path.length - a.path.length)[0];
    let part: Extract<UserPart, { kind: 'file' }>;
    if (within && within.kind !== 'file') {
      part = {
        kind: 'file',
        root: within.handle,
        path: relative(within.path, path).split(sep).join('/'),
      };
    } else if (within) {
      part = { kind: 'file', root: within.handle, path: basename(within.path) };
    } else {
      const refusal = await options.grants.fileRefusal(path);
      if (refusal) throw new Refusal('refused', refusal);
      const root: SessionRoot = {
        handle: fileHandle(path),
        path,
        mode: 'read-write',
        kind: 'file',
      };
      await attach(id, state.roots, root, c.get('caller').principal);
      part = { kind: 'file', root: root.handle, path: basename(path) };
    }
    return c.json(part);
  });

  app.post('/:id/leaf', async (c) => {
    const id = c.req.param('id');
    own(c, id);
    if (turns.isRunning(id)) throw new Refusal('turn-running', 'a turn is running');
    const body = (await c.req.json().catch(() => ({}))) as { to?: unknown; expectedLeaf?: unknown };
    if (body.to !== null && typeof body.to !== 'string')
      throw new Refusal('invalid', 'to is an entry id or null');
    const current = await store.leaf(id);
    if (body.expectedLeaf !== undefined && body.expectedLeaf !== current) {
      return c.json({ error: 'stale-leaf', message: 'the branch moved', leaf: current }, 409);
    }
    if (body.to !== null && !(await store.entryExists(id, body.to)))
      throw new Refusal('not-found', 'no such entry');
    emitEntry(
      await store.append(
        id,
        { type: 'session.leaf', to: body.to },
        { by: c.get('caller').principal, origin: 'user' },
      ),
    );
    bus.emit({ type: 'session.changed', session: id });
    return c.json({ leaf: body.to });
  });

  // A title appends a title entry; any filing field appends one complete
  // filing entry over the current values; a model appends a settings
  // entry.
  app.patch('/:id', scoped('surface'), async (c) => {
    const id = c.req.param('id');
    const summary = store.summary(id);
    if (!summary) throw new Refusal('not-found', 'no such session');
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const by = c.get('caller').principal;
    const filing = ['project', 'pinned', 'archived', 'rank'].some((k) => k in body);
    if (body.title === undefined && body.model === undefined && !filing) {
      throw new Refusal('invalid', 'nothing to change');
    }
    // Every field is checked before any is written, so a refused patch
    // changes nothing.
    if (body.title !== undefined && (typeof body.title !== 'string' || !body.title.trim()))
      throw new Refusal('invalid', 'title is a non-empty string');
    if (
      body.model !== undefined &&
      body.model !== null &&
      (typeof body.model !== 'string' || !models.card(body.model))
    ) {
      throw new Refusal('invalid', `no model "${String(body.model)}" in the catalogue`);
    }
    let filed: { project: string | null; pinned: boolean; archived: boolean; rank: number } | null =
      null;
    if (filing) {
      const project = body.project === undefined ? (summary.project ?? null) : body.project;
      const pinned = body.pinned === undefined ? summary.pinned : body.pinned;
      const archived = body.archived === undefined ? summary.archived : body.archived;
      const rank = body.rank === undefined ? summary.rank : body.rank;
      if (
        (project !== null && typeof project !== 'string') ||
        typeof pinned !== 'boolean' ||
        typeof archived !== 'boolean' ||
        typeof rank !== 'number' ||
        !Number.isFinite(rank)
      ) {
        throw new Refusal('invalid', 'project, pinned, archived or rank has the wrong type');
      }
      if (body.project !== undefined && project !== null) {
        checkProject(project, summary.app, summary.agent);
      }
      filed = { project, pinned, archived, rank };
    }
    if (typeof body.title === 'string') {
      emitEntry(
        await store.append(
          id,
          { type: 'session.title', title: body.title.trim().slice(0, 200) },
          { by, origin: 'user' },
        ),
      );
    }
    if (body.model !== undefined) {
      emitEntry(
        await store.append(
          id,
          { type: 'session.settings', model: body.model as string | null },
          { by, origin: 'user' },
        ),
      );
    }
    if (filed) {
      const { archived } = filed;
      emitEntry(
        await store.append(id, { type: 'session.filing', ...filed }, { by, origin: 'user' }),
      );
      if (filed.project !== (summary.project ?? null)) turns.readyCommands(id);
      // The helpers a session started follow it into the archive and out.
      if (archived !== summary.archived) {
        for (const helper of store.helpers(id)) {
          if (helper.archived === archived) continue;
          emitEntry(
            await store.append(
              helper.id,
              {
                type: 'session.filing',
                project: helper.project ?? null,
                pinned: helper.pinned,
                archived,
                rank: helper.rank,
              },
              { by, origin: 'user' },
            ),
          );
          bus.emit({ type: 'session.changed', session: helper.id });
        }
      }
    }
    bus.emit({ type: 'session.changed', session: id });
    return c.json(presentId(id));
  });

  app.delete('/:id', scoped('surface'), async (c) => {
    const id = c.req.param('id');
    if (!store.summary(id)) throw new Refusal('not-found', 'no such session');
    await removeSession(id, c.get('caller').principal);
    return c.json({ deleted: true });
  });

  return app;
}
