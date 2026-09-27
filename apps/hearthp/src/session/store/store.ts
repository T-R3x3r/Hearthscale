/**
 * The session store over the append-only log: every durable fact is one
 * numbered entry in `sessions/<id>/session.jsonl`, the disposable index
 * answers lists, cursors and open turns, and nothing rewrites history.
 * One writer per data root; the caller serialises appends per session.
 */
import { existsSync } from 'node:fs';
import { readdir, rename, rm, stat, truncate } from 'node:fs/promises';
import { join } from 'node:path';
import type {
  Budget,
  Entry,
  Origin,
  PrincipalRef,
  Session,
  SessionRoot,
  StopReason,
} from '@hearthscale/contract';
import { isTreeEntry } from '@hearthscale/contract';
import { shortId, uuidv7 } from './ids.ts';
import { SessionIndex, type EntryRow, type ListOptions, type SessionRow } from './index.ts';
import { appendLine, createLog, openLog, readEntryAt, sessionFilePath } from './jsonl.ts';
import { Sequence } from './seq.ts';

type Created = Extract<Entry, { type: 'session.created' }>;
type Definition = Extract<Entry, { type: 'session.definition' }>;
export type Described = Extract<Entry, { type: 'asset.described' }>;
type Folded = Extract<Entry, { type: 'compaction.folded' }>;
export type Cleared = Extract<Entry, { type: 'compaction.cleared' }>;

/** One session as the store holds it in memory. */
export interface Loaded {
  created: Created;
  entries: Entry[];
  byId: Map<string, Entry>;
  bytes: number;
  leaf: string | null;
  title: string;
  /** Whether a `session.title` entry named the session. */
  titled: boolean;
  preview: string;
  model: string | null;
  filing: { project: string | null; pinned: boolean; archived: boolean; rank: number } | null;
  definition: Definition | null;
  budget: Budget;
  openTurn: string | null;
  /** The asks of the open turn without an answer. */
  openAsks: Set<string>;
  lastTurn: { id: string; stopReason: StopReason } | null;
  /** The usage the log holds, and the loop requests it holds. */
  spent: { tokens: number; rounds: number };
  /** The folders attached to the session by `session.roots` entries. */
  roots: SessionRoot[];
  /** Every path a completed call read or wrote, for the overwrite rule. */
  readPaths: Set<string>;
  /** The newest description of each image, by asset id. */
  descriptions: Map<string, Described>;
  /** The newest fold and the newest clearing watermark. */
  fold: Folded | null;
  cleared: Cleared | null;
  /** The programs that run now: a started cell without its end, by cell. */
  cells: Map<number, string>;
  /** The commands that run in the background now, by process. */
  processes: Map<number, string>;
}

/** What the store remembers about a session for the process's life,
 *  whether or not its transcript is resident. */
interface Marks {
  /** Appends are refused after one failed; the file was truncated back to
   *  its last known-good offset. */
  frozen: boolean;
}

/** How long a transcript stays resident after its last read or append. */
const SESSION_IDLE_MS = 120_000;

type Envelope = 'seq' | 'id' | 'at' | 'session' | 'by' | 'origin';

/** An entry as a caller appends it: the store assigns the envelope. */
export type Draft = {
  [K in Entry['type']]: Omit<Extract<Entry, { type: K }>, Envelope>;
}[Entry['type']];

export interface AppendOptions {
  by: PrincipalRef;
  origin: Origin;
  /** Fsync the line before answering: the write order of turns and calls
   *  needs it before anything the line promises runs. */
  fsync?: boolean;
}

export interface CreateOptions {
  app: string;
  appVersion: string;
  agent: string;
  budget: Budget;
  project?: string;
  startedBy?: PrincipalRef;
  forkedFrom?: { session: string; leaf: string };
  /** A helper: the `spawn_agent` call that started it and the root of its tree. */
  spawnedBy?: { session: string; callId: string; parentLeaf: string | null };
  authoritySession?: string;
  by: PrincipalRef;
  origin: Origin;
}

export class SessionStore {
  private readonly index: SessionIndex;
  private readonly seq: Sequence;
  private readonly loaded = new Map<string, Loaded>();
  /** What a session's tree has reserved right now, from the budgets. */
  reservedOf: (id: string) => number = () => 0;
  private readonly marks = new Map<string, Marks>();
  private readonly lastOpened = new Map<string, number>();

  constructor(
    private readonly root: string,
    indexFile: string,
    seqFile: string,
  ) {
    this.index = new SessionIndex(indexFile);
    this.seq = new Sequence(seqFile);
  }

  currentSeq(): number {
    return this.seq.current();
  }

  /** Boot: sweep interrupted deletes, then reconcile the index against
   *  the files, re-reading only the ones whose size differs. */
  async init(): Promise<void> {
    await this.sweepDeleting();
    await this.reconcile();
  }

  private async sweepDeleting(): Promise<void> {
    for (const n of await readdir(this.root, { withFileTypes: true })) {
      if (n.isDirectory() && n.name.endsWith('.deleting')) {
        await rm(join(this.root, n.name), { recursive: true, force: true });
      }
    }
  }

  private async reconcile(): Promise<void> {
    const dirs = (await readdir(this.root, { withFileTypes: true })).filter((n) => n.isDirectory());
    const known = new Map(this.index.all().map((row) => [row.id, row]));
    for (const dir of dirs) {
      const id = dir.name;
      try {
        const size = (await stat(sessionFilePath(join(this.root, id)))).size;
        const row = known.get(id);
        known.delete(id);
        if (!row || row.bytes !== size) await this.reindex(id);
      } catch (e) {
        console.warn(`session ${id}: ${e instanceof Error ? e.message : e}`);
      }
      // Yield between files so listeners answer while the rebuild runs.
      await new Promise((resolve) => setImmediate(resolve));
    }
    // Rows whose folder is gone describe nothing.
    for (const id of known.keys()) this.index.delete(id);
  }

  /** Re-reads one session file into the index and the cache. A cut tail
   *  becomes a `repair.tail` entry naming the loss. */
  private async reindex(id: string): Promise<void> {
    const dir = this.dir(id);
    const opened = await openLog(dir);
    const state = buildState(opened.entries, opened.bytes);
    this.loaded.set(id, state);
    this.index.replaceEntries(
      id,
      opened.entries.map((entry, i) => ({
        seq: entry.seq,
        session: id,
        offset: opened.offsets[i]!,
        bytes: opened.lengths[i]!,
      })),
    );
    this.index.upsertSession(this.row(id, state));
    if (opened.truncatedBytes > 0 || opened.skippedLines > 0) {
      await this.append(
        id,
        { type: 'repair.tail', cut: opened.truncatedBytes, skipped: opened.skippedLines },
        { by: { kind: 'core' }, origin: 'user' },
      );
    }
  }

  private dir(id: string): string {
    return join(this.root, id);
  }

  /** The title a session shows: its own, or while a fork has none, the
   *  title of the session it was forked from. */
  private titleOf(state: Loaded): string {
    const source = state.created.forkedFrom?.session;
    if (state.titled || !source) return state.title;
    return this.index.get(source)?.title ?? state.title;
  }

  private row(id: string, state: Loaded): SessionRow {
    const last = state.entries.at(-1);
    const created = state.created;
    return {
      id,
      app: created.app,
      appVersion: created.appVersion,
      agent: created.agent,
      title: this.titleOf(state),
      preview: state.preview,
      model: state.model,
      createdAt: created.at,
      updatedAt: last?.at ?? created.at,
      entries: state.entries.length,
      bytes: state.bytes,
      lastSeq: last?.seq ?? 0,
      leaf: state.leaf,
      forkedFrom: created.forkedFrom?.session ?? null,
      spawnedBy: created.spawnedBy?.session ?? null,
      spawnedByCall: created.spawnedBy?.callId ?? null,
      authoritySession: created.authoritySession,
      startedBy: created.startedBy ?? null,
      project: filedProject(state),
      pinned: state.filing?.pinned ?? false,
      archived: state.filing?.archived ?? false,
      rank: state.filing?.rank ?? Date.parse(created.at),
      openTurn: state.openTurn,
      waiting: state.openAsks.size > 0,
      lastTurn: state.lastTurn,
      budget: state.budget,
      spent: state.spent,
      roots: state.roots,
      cells: [...state.cells].map(([cell, callId]) => ({ cell, callId })),
      processes: [...state.processes].map(([process, callId]) => ({ process, callId })),
    };
  }

  async create(options: CreateOptions): Promise<string> {
    const id = uuidv7();
    const first: Created = {
      type: 'session.created',
      seq: this.seq.allocate(),
      id: shortId(),
      at: new Date().toISOString(),
      session: id,
      by: options.by,
      origin: options.origin,
      app: options.app,
      appVersion: options.appVersion,
      agent: options.agent,
      authoritySession: options.authoritySession ?? id,
      ...(options.project && { project: options.project }),
      ...(options.startedBy && { startedBy: options.startedBy }),
      ...(options.forkedFrom && { forkedFrom: options.forkedFrom }),
      ...(options.spawnedBy && { spawnedBy: options.spawnedBy }),
    };
    const bytes = await createLog(this.dir(id), first);
    const state = buildState([first], bytes);
    state.budget = options.budget;
    this.loaded.set(id, state);
    this.lastOpened.set(id, Date.now());
    this.index.recordAppend(this.row(id, state), { seq: first.seq, session: id, offset: 0, bytes });
    if (Object.keys(options.budget).length > 0) {
      await this.append(
        id,
        { type: 'session.budget', ...options.budget },
        {
          by: options.by,
          origin: options.origin,
        },
      );
    }
    return id;
  }

  list(options?: ListOptions): SessionRecord[] {
    return this.index.list(options).map((row) => this.toSession(row));
  }

  private toSession(row: SessionRow): SessionRecord {
    return toSession(row, this.reservedOf(row.id), this.heldCalls.has(row.id));
  }

  /** The calls of open turns that wait for a window to run their surface
   *  command, by session; the session reads `requires_action` while any
   *  does. The wait is in memory: a restart settles the call. */
  private readonly heldCalls = new Map<string, Set<string>>();

  holdCall(id: string, callId: string): void {
    const held = this.heldCalls.get(id) ?? new Set<string>();
    held.add(callId);
    this.heldCalls.set(id, held);
  }

  releaseCall(id: string, callId: string): void {
    const held = this.heldCalls.get(id);
    if (!held) return;
    held.delete(callId);
    if (held.size === 0) this.heldCalls.delete(id);
  }

  /** The helpers a session started and theirs, archived or not. */
  helpers(id: string): SessionRecord[] {
    const out: SessionRecord[] = [];
    for (let i = -1; i < out.length; i++) {
      const parent = i === -1 ? id : out[i]!.id;
      out.push(
        ...this.list({ spawnedBy: parent }),
        ...this.list({ spawnedBy: parent, archived: true }),
      );
    }
    return out;
  }

  summary(id: string): SessionRecord | null {
    const row = this.index.get(id);
    return row ? this.toSession(row) : null;
  }

  /** The sessions whose log holds an open turn: what the boot recovery
   *  reads before turns are admitted. */
  openTurns(): SessionRow[] {
    return this.index.openTurns();
  }

  async open(id: string): Promise<Loaded | null> {
    this.lastOpened.set(id, Date.now());
    const cached = this.loaded.get(id);
    if (cached) return cached;
    if (!this.index.get(id)) return null;
    await this.reindex(id);
    return this.loaded.get(id) ?? null;
  }

  private markOf(id: string): Marks {
    let marks = this.marks.get(id);
    if (!marks) {
      marks = { frozen: false };
      this.marks.set(id, marks);
    }
    return marks;
  }

  /** Drops the transcripts nobody has opened for `SESSION_IDLE_MS`, except
   *  those named busy; the next open re-reads the file. */
  evictIdle(busy: Set<string>): void {
    const cutoff = Date.now() - SESSION_IDLE_MS;
    for (const [id, at] of this.lastOpened) {
      if (busy.has(id) || at > cutoff) continue;
      this.loaded.delete(id);
      this.lastOpened.delete(id);
    }
  }

  async entries(id: string): Promise<Entry[] | null> {
    const state = await this.open(id);
    return state ? [...state.entries] : null;
  }

  /**
   * Appends one entry, assigning the envelope. Tree entries carry the
   * parent the caller chose. On a failed append the session freezes and
   * the file is truncated back to its last known-good offset: a full disk
   * is a state, not a crash.
   */
  async append<D extends Draft>(
    id: string,
    draft: D,
    options: AppendOptions,
  ): Promise<Extract<Entry, { type: D['type'] }>> {
    const state = await this.open(id);
    if (!state) throw new Error(`no session ${id}`);
    const marks = this.markOf(id);
    if (marks.frozen) throw new Error('storage.full');
    const entry = {
      ...draft,
      seq: this.seq.allocate(),
      id: shortId(),
      at: new Date().toISOString(),
      session: id,
      by: options.by,
      origin: options.origin,
    } as unknown as Entry;
    let bytes: number;
    try {
      bytes = await appendLine(this.dir(id), entry, options.fsync === true);
    } catch (e) {
      marks.frozen = true;
      await truncate(sessionFilePath(this.dir(id)), state.bytes).catch(() => {});
      throw e;
    }
    const offset = state.bytes;
    state.entries.push(entry);
    state.byId.set(entry.id, entry);
    state.bytes += bytes;
    applyEntry(state, entry);
    this.index.recordAppend(this.row(id, state), { seq: entry.seq, session: id, offset, bytes });
    return entry as Extract<Entry, { type: D['type'] }>;
  }

  /** The current leaf's chain, root first: what the model and the
   *  transcript follow. */
  async leafPath(id: string): Promise<Entry[]> {
    const state = await this.open(id);
    if (!state) throw new Error(`no session ${id}`);
    return pathTo(state, state.leaf);
  }

  async leaf(id: string): Promise<string | null> {
    const state = await this.open(id);
    if (!state) throw new Error(`no session ${id}`);
    return state.leaf;
  }

  async entryExists(id: string, entryId: string): Promise<boolean> {
    const state = await this.open(id);
    return state?.byId.has(entryId) ?? false;
  }

  /** Delete removes the index row first, renames the folder, then removes
   *  it; an interrupted delete resumes at the next start. */
  async delete(id: string): Promise<void> {
    this.index.delete(id);
    this.loaded.delete(id);
    this.marks.delete(id);
    this.lastOpened.delete(id);
    const dir = this.dir(id);
    if (!existsSync(dir)) return;
    const doomed = `${dir}.deleting`;
    await rename(dir, doomed);
    await rm(doomed, { recursive: true, force: true });
  }

  /** Byte-range replay rows for `GET /events?after=`. */
  replayAfter(seq: number, limit: number): EntryRow[] {
    return this.index.entriesAfter(seq, limit);
  }

  async readReplayEntry(row: EntryRow): Promise<Entry> {
    return readEntryAt(this.dir(row.session), row.offset, row.bytes);
  }

  close(): void {
    this.index.close();
  }
}

function buildState(entries: Entry[], bytes: number): Loaded {
  const created = entries[0];
  if (created?.type !== 'session.created') throw new Error('a session starts with session.created');
  const state: Loaded = {
    created,
    entries: [],
    byId: new Map(),
    bytes,
    leaf: null,
    title: 'New session',
    titled: false,
    preview: '',
    model: null,
    filing: null,
    definition: null,
    budget: {},
    openTurn: null,
    openAsks: new Set(),
    lastTurn: null,
    spent: { tokens: 0, rounds: 0 },
    roots: [],
    readPaths: new Set(),
    descriptions: new Map(),
    fold: null,
    cleared: null,
    cells: new Map(),
    processes: new Map(),
  };
  for (const entry of entries) {
    state.entries.push(entry);
    state.byId.set(entry.id, entry);
    applyEntry(state, entry);
  }
  return state;
}

/** Folds one entry into the derived state: the leaf, the title, the
 *  preview, the model choice, the definition, the open turn. */
function applyEntry(state: Loaded, entry: Entry): void {
  if (isTreeEntry(entry)) state.leaf = entry.id;
  switch (entry.type) {
    case 'session.leaf':
      state.leaf = entry.to;
      break;
    case 'session.title':
      state.title = entry.title;
      state.titled = true;
      break;
    case 'session.filing':
      state.filing = {
        project: entry.project,
        pinned: entry.pinned,
        archived: entry.archived,
        rank: entry.rank,
      };
      break;
    case 'session.settings':
      if (entry.model !== undefined) state.model = entry.model;
      break;
    case 'session.definition':
      state.definition = entry;
      break;
    case 'session.budget':
      state.budget = {
        ...(entry.tokens && { tokens: entry.tokens }),
        ...(entry.rounds && { rounds: entry.rounds }),
      };
      break;
    case 'session.roots':
      state.roots = entry.attached;
      break;
    case 'turn.started':
      state.openTurn = entry.turn;
      state.openAsks.clear();
      break;
    case 'turn.finished':
      if (state.openTurn === entry.turn) state.openTurn = null;
      state.openAsks.clear();
      state.lastTurn = { id: entry.turn, stopReason: entry.stopReason };
      break;
    case 'agent.message':
      state.spent.rounds += 1;
      if (entry.usage) state.spent.tokens += entry.usage.input + entry.usage.output;
      break;
    case 'consent.decision':
      if (entry.usage) state.spent.tokens += entry.usage.input + entry.usage.output;
      break;
    case 'ask.opened':
      state.openAsks.add(entry.ask.id);
      break;
    case 'ask.closed':
      state.openAsks.delete(entry.ask);
      break;
    case 'tool.result':
      for (const path of entry.read ?? []) state.readPaths.add(pathKey(path));
      for (const path of entry.wrote ?? []) state.readPaths.add(pathKey(path));
      if (entry.usage) state.spent.tokens += entry.usage.input + entry.usage.output;
      break;
    case 'asset.described':
      state.descriptions.set(entry.asset, entry);
      if (entry.usage) state.spent.tokens += entry.usage.input + entry.usage.output;
      break;
    case 'compaction.folded':
      state.fold = entry;
      if (entry.usage) state.spent.tokens += entry.usage.input + entry.usage.output;
      break;
    case 'compaction.cleared':
      state.cleared = entry;
      break;
    case 'cell.started':
      state.cells.set(entry.cell, entry.callId);
      break;
    case 'cell.ended':
      state.cells.delete(entry.cell);
      break;
    case 'process.started':
      state.processes.set(entry.process, entry.callId);
      break;
    case 'process.ended':
      state.processes.delete(entry.process);
      break;
    case 'user.message': {
      if (!state.preview) {
        const text = entry.parts
          .map((p) => (p.kind === 'text' ? p.text : ''))
          .join(' ')
          .trim();
        if (text) state.preview = text.slice(0, 200);
      }
      break;
    }
  }
}

/** The form a path is remembered in: Windows paths compare
 *  case-insensitively. */
export function pathKey(path: string): string {
  return process.platform === 'win32' ? path.toLowerCase() : path;
}

/** The project a session is filed in: the newest filing's, where one
 *  was written, else the one it was created in; null for none. */
export function filedProject(state: Loaded): string | null {
  return state.filing ? state.filing.project : (state.created.project ?? null);
}

export function pathTo(state: Loaded, leaf: string | null): Entry[] {
  if (!leaf) return [];
  const path: Entry[] = [];
  let cursor: string | null = leaf;
  while (cursor) {
    const entry = state.byId.get(cursor);
    if (!entry || !isTreeEntry(entry)) break;
    path.push(entry);
    cursor = entry.parent;
  }
  return path.reverse();
}

/** `held` says a call of the open turn waits for a window to run its
 *  surface command. */
/** A session as the log and the index know it; the routes add what the
 *  installed app and the models say about it. */
export type SessionRecord = Omit<Session, 'agentName' | 'effective'>;

function toSession(row: SessionRow, reserved: number, held: boolean): SessionRecord {
  return {
    id: row.id,
    app: row.app,
    appVersion: row.appVersion,
    agent: row.agent,
    ...(row.project && { project: row.project }),
    ...(row.startedBy && { startedBy: row.startedBy }),
    title: row.title,
    preview: row.preview,
    ...(row.model && { model: row.model }),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    status: row.openTurn ? (row.waiting || held ? 'requires_action' : 'running') : 'idle',
    ...(row.lastTurn && !row.openTurn && { stopReason: row.lastTurn.stopReason }),
    leaf: row.leaf,
    entries: row.entries,
    bytes: row.bytes,
    pinned: row.pinned,
    archived: row.archived,
    rank: row.rank,
    ...(row.forkedFrom && { forkedFrom: row.forkedFrom }),
    ...(row.spawnedBy && { spawnedBy: row.spawnedBy }),
    ...(row.spawnedByCall && { spawnedByCall: row.spawnedByCall }),
    authoritySession: row.authoritySession,
    budget: row.budget,
    spent: { ...row.spent, reserved },
    roots: row.roots,
    ...(row.lastTurn && { lastTurn: row.lastTurn }),
    cells: row.cells,
    processes: row.processes,
  };
}
