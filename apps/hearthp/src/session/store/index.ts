/**
 * The disposable `node:sqlite` index: derived, deletable, rebuildable. It
 * has a `format` constant and no schema version; a mismatch deletes the
 * file and rebuilds it, and there is no `ALTER TABLE` path, ever. The
 * record is the log; this only answers "which sessions", "where is seq N"
 * and "which sessions have an open turn" without parsing every file.
 */
import { rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type {
  Budget,
  PrincipalRef,
  SessionCell,
  SessionProcess,
  SessionRoot,
  StopReason,
} from '@hearthscale/contract';

const FORMAT = 5;

/** One session's row: the derived facts the list and the boot recovery
 *  read without opening the log. */
export interface SessionRow {
  id: string;
  app: string;
  appVersion: string;
  agent: string;
  title: string;
  preview: string;
  model: string | null;
  createdAt: string;
  updatedAt: string;
  entries: number;
  bytes: number;
  lastSeq: number;
  leaf: string | null;
  forkedFrom: string | null;
  spawnedBy: string | null;
  /** The call of the parent's that started this session. */
  spawnedByCall: string | null;
  authoritySession: string;
  startedBy: PrincipalRef | null;
  project: string | null;
  pinned: boolean;
  archived: boolean;
  rank: number;
  /** The turn with a `turn.started` and no `turn.finished`, or null. */
  openTurn: string | null;
  /** Whether the open turn waits on a card. */
  waiting: boolean;
  lastTurn: { id: string; stopReason: StopReason } | null;
  budget: Budget;
  spent: { tokens: number; rounds: number };
  roots: SessionRoot[];
  /** The programs that run now. */
  cells: SessionCell[];
  /** The commands that run in the background now. */
  processes: SessionProcess[];
}

export interface EntryRow {
  seq: number;
  session: string;
  offset: number;
  bytes: number;
}

export interface ListOptions {
  app?: string;
  archived?: boolean;
  /** A parent id lists its children; `null` lists every child; absent
   *  lists top-level sessions only. */
  spawnedBy?: string | null;
}

export class SessionIndex {
  private db: DatabaseSync;

  constructor(private readonly file: string) {
    this.db = this.openOrRecreate();
  }

  private openOrRecreate(): DatabaseSync {
    let candidate: DatabaseSync | null = null;
    try {
      candidate = new DatabaseSync(this.file);
      candidate.exec('PRAGMA journal_mode = WAL');
      candidate.exec('PRAGMA synchronous = NORMAL');
      const row = candidate.prepare(`SELECT value FROM meta WHERE key = 'format'`).get() as
        { value?: number } | undefined;
      if (row?.value === FORMAT) return candidate;
      throw new Error('format mismatch');
    } catch {
      // The handle must drop before the file can, or the delete answers
      // EBUSY on Windows.
      try {
        candidate?.close();
      } catch {
        // Never opened, or already closed.
      }
      for (const suffix of ['', '-wal', '-shm']) rmSync(this.file + suffix, { force: true });
      const db = new DatabaseSync(this.file);
      db.exec('PRAGMA journal_mode = WAL');
      db.exec('PRAGMA synchronous = NORMAL');
      db.exec(`
        CREATE TABLE meta (key TEXT PRIMARY KEY, value INTEGER) STRICT;
        CREATE TABLE session (
          id TEXT PRIMARY KEY,
          app TEXT NOT NULL,
          app_version TEXT NOT NULL,
          agent TEXT NOT NULL,
          title TEXT NOT NULL,
          preview TEXT NOT NULL,
          model TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          entries INTEGER NOT NULL,
          bytes INTEGER NOT NULL,
          last_seq INTEGER NOT NULL,
          leaf TEXT,
          forked_from TEXT,
          spawned_by TEXT,
          spawned_by_call TEXT,
          authority_session TEXT NOT NULL,
          started_by TEXT,
          project TEXT,
          pinned INTEGER NOT NULL,
          archived INTEGER NOT NULL,
          rank REAL NOT NULL,
          open_turn TEXT,
          waiting INTEGER NOT NULL,
          last_turn TEXT,
          budget TEXT NOT NULL,
          spent TEXT NOT NULL,
          roots TEXT NOT NULL,
          cells TEXT NOT NULL,
          processes TEXT NOT NULL
        ) STRICT;
        CREATE INDEX session_app_order ON session (app, archived, pinned, rank);
        CREATE INDEX session_open_turn ON session (open_turn);
        CREATE TABLE entry (
          seq INTEGER PRIMARY KEY,
          session TEXT NOT NULL,
          offset INTEGER NOT NULL,
          bytes INTEGER NOT NULL
        ) STRICT;
        CREATE INDEX entry_session ON entry (session);
      `);
      db.prepare(`INSERT INTO meta (key, value) VALUES ('format', ?)`).run(FORMAT);
      return db;
    }
  }

  upsertSession(row: SessionRow): void {
    this.db
      .prepare(
        `INSERT INTO session (id, app, app_version, agent, title, preview, model, created_at, updated_at,
           entries, bytes, last_seq, leaf, forked_from, spawned_by, spawned_by_call, authority_session,
           started_by, project, pinned, archived, rank, open_turn, waiting, last_turn, budget, spent,
           roots, cells, processes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           app = excluded.app, app_version = excluded.app_version, agent = excluded.agent,
           title = excluded.title, preview = excluded.preview, model = excluded.model,
           updated_at = excluded.updated_at, entries = excluded.entries, bytes = excluded.bytes,
           last_seq = excluded.last_seq, leaf = excluded.leaf, forked_from = excluded.forked_from,
           spawned_by = excluded.spawned_by, spawned_by_call = excluded.spawned_by_call,
           authority_session = excluded.authority_session,
           started_by = excluded.started_by, project = excluded.project, pinned = excluded.pinned,
           archived = excluded.archived, rank = excluded.rank, open_turn = excluded.open_turn,
           waiting = excluded.waiting, last_turn = excluded.last_turn, budget = excluded.budget,
           spent = excluded.spent, roots = excluded.roots, cells = excluded.cells,
           processes = excluded.processes`,
      )
      .run(
        row.id,
        row.app,
        row.appVersion,
        row.agent,
        row.title,
        row.preview,
        row.model,
        row.createdAt,
        row.updatedAt,
        row.entries,
        row.bytes,
        row.lastSeq,
        row.leaf,
        row.forkedFrom,
        row.spawnedBy,
        row.spawnedByCall,
        row.authoritySession,
        row.startedBy ? JSON.stringify(row.startedBy) : null,
        row.project,
        row.pinned ? 1 : 0,
        row.archived ? 1 : 0,
        row.rank,
        row.openTurn,
        row.waiting ? 1 : 0,
        row.lastTurn ? JSON.stringify(row.lastTurn) : null,
        JSON.stringify(row.budget),
        JSON.stringify(row.spent),
        JSON.stringify(row.roots),
        JSON.stringify(row.cells),
        JSON.stringify(row.processes),
      );
  }

  /** One appended entry and its session row, one transaction. */
  recordAppend(row: SessionRow, entry: EntryRow): void {
    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(`INSERT OR REPLACE INTO entry (seq, session, offset, bytes) VALUES (?, ?, ?, ?)`)
        .run(entry.seq, entry.session, entry.offset, entry.bytes);
      this.upsertSession(row);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  replaceEntries(session: string, entries: EntryRow[]): void {
    this.db.exec('BEGIN');
    try {
      this.db.prepare(`DELETE FROM entry WHERE session = ?`).run(session);
      const insert = this.db.prepare(
        `INSERT OR REPLACE INTO entry (seq, session, offset, bytes) VALUES (?, ?, ?, ?)`,
      );
      for (const e of entries) insert.run(e.seq, e.session, e.offset, e.bytes);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  /** Archived sessions are listed only when asked for; the order is the
   *  sidebar's: pinned first, then the manual rank, highest first. */
  list(options?: ListOptions): SessionRow[] {
    const where: string[] = ['archived = ?'];
    const args: (string | number)[] = [options?.archived ? 1 : 0];
    if (options?.spawnedBy === undefined) where.push('spawned_by IS NULL');
    else if (options.spawnedBy === null) where.push('spawned_by IS NOT NULL');
    else {
      where.push('spawned_by = ?');
      args.push(options.spawnedBy);
    }
    if (options?.app) {
      where.push('app = ?');
      args.push(options.app);
    }
    const rows = this.db
      .prepare(`SELECT * FROM session WHERE ${where.join(' AND ')} ORDER BY pinned DESC, rank DESC`)
      .all(...args) as Record<string, unknown>[];
    return rows.map(toRow);
  }

  /** Every row, whatever its filing: the boot reconcile and the recovery
   *  read this. */
  all(): SessionRow[] {
    const rows = this.db.prepare(`SELECT * FROM session`).all() as Record<string, unknown>[];
    return rows.map(toRow);
  }

  /** The sessions whose turn was open when the log was last written. */
  openTurns(): SessionRow[] {
    const rows = this.db
      .prepare(`SELECT * FROM session WHERE open_turn IS NOT NULL`)
      .all() as Record<string, unknown>[];
    return rows.map(toRow);
  }

  get(id: string): SessionRow | null {
    const row = this.db.prepare(`SELECT * FROM session WHERE id = ?`).get(id) as
      Record<string, unknown> | undefined;
    return row ? toRow(row) : null;
  }

  delete(id: string): void {
    this.db.exec('BEGIN');
    try {
      this.db.prepare(`DELETE FROM entry WHERE session = ?`).run(id);
      this.db.prepare(`DELETE FROM session WHERE id = ?`).run(id);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  /** The replay scan behind `GET /events?after=`. */
  entriesAfter(seq: number, limit: number): EntryRow[] {
    return this.db
      .prepare(`SELECT seq, session, offset, bytes FROM entry WHERE seq > ? ORDER BY seq LIMIT ?`)
      .all(seq, limit) as unknown as EntryRow[];
  }

  close(): void {
    this.db.close();
  }
}

function toRow(row: Record<string, unknown>): SessionRow {
  return {
    id: row.id as string,
    app: row.app as string,
    appVersion: row.app_version as string,
    agent: row.agent as string,
    title: row.title as string,
    preview: row.preview as string,
    model: (row.model as string | null) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    entries: Number(row.entries),
    bytes: Number(row.bytes),
    lastSeq: Number(row.last_seq),
    leaf: (row.leaf as string | null) ?? null,
    forkedFrom: (row.forked_from as string | null) ?? null,
    spawnedBy: (row.spawned_by as string | null) ?? null,
    spawnedByCall: (row.spawned_by_call as string | null) ?? null,
    authoritySession: row.authority_session as string,
    startedBy: row.started_by ? (JSON.parse(row.started_by as string) as PrincipalRef) : null,
    project: (row.project as string | null) ?? null,
    pinned: row.pinned === 1,
    archived: row.archived === 1,
    rank: Number(row.rank),
    openTurn: (row.open_turn as string | null) ?? null,
    waiting: row.waiting === 1,
    lastTurn: row.last_turn
      ? (JSON.parse(row.last_turn as string) as { id: string; stopReason: StopReason })
      : null,
    budget: JSON.parse(row.budget as string) as Budget,
    spent: JSON.parse(row.spent as string) as { tokens: number; rounds: number },
    roots: JSON.parse(row.roots as string) as SessionRoot[],
    cells: JSON.parse(row.cells as string) as SessionCell[],
    processes: JSON.parse(row.processes as string) as SessionProcess[],
  };
}
