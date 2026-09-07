/**
 * The disposable `node:sqlite` index: derived, deletable, rebuildable. It
 * has a `format` constant and no schema version — a mismatch deletes the
 * file and rebuilds it, and there is no `ALTER TABLE` path, ever. The
 * record is the log; this only answers "which sessions" and "where is
 * seq N" without parsing every file.
 */
import { rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { SessionSummary } from '@hearthscale/contract';

const FORMAT = 3;

export interface SessionRow extends SessionSummary {
  lastSeq: number;
}

export interface EntryRow {
  seq: number;
  session: string;
  offset: number;
  bytes: number;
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
      for (const suffix of ['', '-wal', '-shm']) {
        rmSync(this.file + suffix, { force: true });
      }
      const db = new DatabaseSync(this.file);
      db.exec('PRAGMA journal_mode = WAL');
      db.exec('PRAGMA synchronous = NORMAL');
      db.exec(`
        CREATE TABLE meta (key TEXT PRIMARY KEY, value INTEGER) STRICT;
        CREATE TABLE session (
          id TEXT PRIMARY KEY,
          app TEXT NOT NULL,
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
          project TEXT,
          pinned INTEGER NOT NULL,
          archived INTEGER NOT NULL,
          rank REAL NOT NULL
        ) STRICT;
        CREATE INDEX session_app_updated ON session (app, updated_at);
        CREATE INDEX session_updated ON session (updated_at);
        CREATE INDEX session_app_order ON session (app, archived, pinned, rank);
        CREATE TABLE entry (
          seq INTEGER PRIMARY KEY,
          session TEXT NOT NULL,
          offset INTEGER NOT NULL,
          bytes INTEGER NOT NULL
        ) STRICT;
      `);
      db.prepare(`INSERT INTO meta (key, value) VALUES ('format', ?)`).run(FORMAT);
      return db;
    }
  }

  upsertSession(row: SessionRow): void {
    this.db
      .prepare(
        `INSERT INTO session (id, app, title, preview, model, created_at, updated_at, entries, bytes, last_seq, leaf, forked_from, spawned_by, project, pinned, archived, rank)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           app = excluded.app, title = excluded.title, preview = excluded.preview,
           model = excluded.model, updated_at = excluded.updated_at,
           entries = excluded.entries, bytes = excluded.bytes,
           last_seq = excluded.last_seq, leaf = excluded.leaf,
           forked_from = excluded.forked_from, spawned_by = excluded.spawned_by,
           project = excluded.project,
           pinned = excluded.pinned, archived = excluded.archived, rank = excluded.rank`,
      )
      .run(
        row.id,
        row.app,
        row.title,
        row.preview,
        row.model ?? null,
        row.createdAt,
        row.updatedAt,
        row.entries,
        row.bytes,
        row.lastSeq,
        row.leaf,
        row.forkedFrom ?? null,
        row.spawnedBy ?? null,
        row.project,
        row.pinned ? 1 : 0,
        row.archived ? 1 : 0,
        row.rank,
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
   *  sidebar's — pinned first, then the manual rank, highest first. A
   *  spawned session is listed only when a parent is named, or `null`
   *  asks for every one of them. */
  list(options?: {
    app?: string;
    updatedAfter?: string;
    archived?: boolean;
    spawnedBy?: string | null;
  }): SessionRow[] {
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
    if (options?.updatedAfter) {
      where.push('updated_at > ?');
      args.push(options.updatedAfter);
    }
    const rows = this.db
      .prepare(`SELECT * FROM session WHERE ${where.join(' AND ')} ORDER BY pinned DESC, rank DESC`)
      .all(...args) as Record<string, unknown>[];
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

  /** The replay scan behind `GET /event?after=`. */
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
    title: row.title as string,
    preview: row.preview as string,
    model: (row.model as string | null) ?? undefined,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    entries: Number(row.entries),
    bytes: Number(row.bytes),
    lastSeq: Number(row.last_seq),
    leaf: (row.leaf as string | null) ?? null,
    forkedFrom: (row.forked_from as string | null) ?? undefined,
    spawnedBy: (row.spawned_by as string | null) ?? undefined,
    project: (row.project as string | null) ?? null,
    pinned: row.pinned === 1,
    archived: row.archived === 1,
    rank: Number(row.rank),
  };
}
