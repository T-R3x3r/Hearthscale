/**
 * The content-addressed asset store: bytes under `<data>/assets/<xx>/<sha256>`,
 * fanned out by the hash's first two characters, and the authoritative
 * registry `<data>/assets.db` beside them, with one reference per owner. The core is the sole writer. Publication writes
 * bytes to a partial file, hashes while writing, fsyncs, renames into
 * place, and commits the row and the first reference in one transaction
 * before it answers. Cleanup runs at boot and after a release that leaves
 * zero references, serialised with publication. Missing bytes for a
 * referenced asset are a storage error, never grounds for a sweep.
 */
import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdir, open, readdir, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Asset, AssetOwner } from '@hearthscale/contract';

const FORMAT = 1;

/** Quotas in bytes: per session, per app outside sessions, per data root. */
const SESSION_QUOTA = 256 * 1024 * 1024;
const APP_QUOTA = 256 * 1024 * 1024;
const ROOT_QUOTA = 2 * 1024 * 1024 * 1024;

const SHA256 = /^[0-9a-f]{64}$/;

export class AssetStore {
  private readonly db: DatabaseSync;
  private readonly dir: string;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(dataRoot: string) {
    this.dir = join(dataRoot, 'assets');
    this.db = new DatabaseSync(join(dataRoot, 'assets.db'));
    this.db.exec('PRAGMA journal_mode = WAL');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value INTEGER) STRICT;
      CREATE TABLE IF NOT EXISTS assets (
        id TEXT PRIMARY KEY,
        bytes INTEGER NOT NULL,
        media_type TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS asset_refs (
        asset_id TEXT NOT NULL REFERENCES assets (id),
        owner_kind TEXT NOT NULL,
        owner_id TEXT NOT NULL,
        name TEXT,
        PRIMARY KEY (asset_id, owner_kind, owner_id)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS asset_refs_owner ON asset_refs (owner_kind, owner_id);
    `);
    const format = this.db.prepare(`SELECT value FROM meta WHERE key = 'format'`).get() as
      { value: number } | undefined;
    if (format === undefined) {
      this.db.prepare(`INSERT INTO meta (key, value) VALUES ('format', ?)`).run(FORMAT);
    } else if (format.value !== FORMAT) {
      throw new Error(`assets.db is format ${format.value}; this daemon reads format ${FORMAT}`);
    }
  }

  async init(): Promise<void> {
    await mkdir(join(this.dir, '.partial'), { recursive: true });
    await this.sweep();
  }

  /** The path of an asset's bytes. */
  path(id: string): string {
    return join(this.dir, id.slice(0, 2), id);
  }

  /** Every asset the registry holds, for the person-run check. */
  all(): Asset[] {
    const rows = this.db.prepare(`SELECT id FROM assets`).all() as { id: string }[];
    return rows.map((r) => this.get(r.id)!);
  }

  /** The assets an owner holds a reference to. */
  ownedBy(owner: AssetOwner): Asset[] {
    const rows = this.db
      .prepare(`SELECT asset_id FROM asset_refs WHERE owner_kind = ? AND owner_id = ?`)
      .all(owner.kind, owner.id) as { asset_id: string }[];
    return rows.map((r) => this.get(r.asset_id)!);
  }

  get(id: string): Asset | null {
    if (!SHA256.test(id)) return null;
    const row = this.db.prepare(`SELECT id, bytes, media_type FROM assets WHERE id = ?`).get(id) as
      { id: string; bytes: number; media_type: string } | undefined;
    if (!row) return null;
    const refs = this.db
      .prepare(`SELECT owner_kind, owner_id, name FROM asset_refs WHERE asset_id = ?`)
      .all(id) as { owner_kind: AssetOwner['kind']; owner_id: string; name: string | null }[];
    return {
      id: row.id,
      bytes: Number(row.bytes),
      mediaType: row.media_type,
      references: refs.map((r) => ({
        owner: { kind: r.owner_kind, id: r.owner_id },
        ...(r.name !== null && { name: r.name }),
      })),
    };
  }

  /** Whether an owner holds a reference to the asset. */
  held(id: string, owner: AssetOwner): boolean {
    const row = this.db
      .prepare(`SELECT 1 FROM asset_refs WHERE asset_id = ? AND owner_kind = ? AND owner_id = ?`)
      .get(id, owner.kind, owner.id);
    return row !== undefined;
  }

  /** The bytes an owner's references hold, counted once per owner. */
  ownerBytes(owner: AssetOwner): number {
    const row = this.db
      .prepare(
        `SELECT COALESCE(SUM(a.bytes), 0) AS total FROM asset_refs r JOIN assets a ON a.id = r.asset_id
         WHERE r.owner_kind = ? AND r.owner_id = ?`,
      )
      .get(owner.kind, owner.id) as { total: number };
    return Number(row.total);
  }

  private totalBytes(): number {
    const row = this.db.prepare(`SELECT COALESCE(SUM(bytes), 0) AS total FROM assets`).get() as {
      total: number;
    };
    return Number(row.total);
  }

  /** Publishes bytes for an owner. Answers the asset, or throws in words
   *  when a quota would be crossed. Bytes already held are not written
   *  twice; the owner's reference is added. */
  publish(data: Uint8Array, mediaType: string, owner: AssetOwner, name?: string): Promise<Asset> {
    const run = async (): Promise<Asset> => {
      const id = createHash('sha256').update(data).digest('hex');
      const known = this.get(id);
      const quota = owner.kind === 'session' ? SESSION_QUOTA : APP_QUOTA;
      const counted = known && this.held(id, owner) ? 0 : data.byteLength;
      if (this.ownerBytes(owner) + counted > quota) {
        throw new Error(
          `the ${owner.kind}'s assets would exceed ${Math.round(quota / 1024 / 1024)} MB`,
        );
      }
      if (!known && this.totalBytes() + data.byteLength > ROOT_QUOTA) {
        throw new Error('the assets of this data root would exceed 2 GB');
      }
      if (!known) {
        const partial = join(this.dir, '.partial', randomBytes(8).toString('hex'));
        const handle = await open(partial, 'w');
        try {
          await handle.writeFile(data);
          await handle.sync();
        } finally {
          await handle.close();
        }
        await mkdir(join(this.dir, id.slice(0, 2)), { recursive: true });
        await rename(partial, this.path(id));
      }
      this.db.exec('BEGIN');
      try {
        if (!known) {
          this.db
            .prepare(`INSERT INTO assets (id, bytes, media_type) VALUES (?, ?, ?)`)
            .run(id, data.byteLength, mediaType);
        }
        this.db
          .prepare(
            `INSERT OR REPLACE INTO asset_refs (asset_id, owner_kind, owner_id, name) VALUES (?, ?, ?, ?)`,
          )
          .run(id, owner.kind, owner.id, name ?? null);
        this.db.exec('COMMIT');
      } catch (e) {
        this.db.exec('ROLLBACK');
        throw e;
      }
      return this.get(id)!;
    };
    const next = this.chain.then(run, run);
    this.chain = next.catch(() => {});
    return next;
  }

  /** Drops one owner's reference; the bytes go when none is left. */
  release(id: string, owner: AssetOwner): Promise<void> {
    const run = async () => {
      this.db
        .prepare(`DELETE FROM asset_refs WHERE asset_id = ? AND owner_kind = ? AND owner_id = ?`)
        .run(id, owner.kind, owner.id);
      await this.sweep();
    };
    const next = this.chain.then(run, run);
    this.chain = next.catch(() => {});
    return next;
  }

  /** Drops every reference an owner held. */
  releaseAll(owner: AssetOwner): Promise<void> {
    const run = async () => {
      this.db
        .prepare(`DELETE FROM asset_refs WHERE owner_kind = ? AND owner_id = ?`)
        .run(owner.kind, owner.id);
      await this.sweep();
    };
    const next = this.chain.then(run, run);
    this.chain = next.catch(() => {});
    return next;
  }

  /** Unlinks the bytes of every asset without a reference, then its row,
   *  and removes a file no row names. */
  private async sweep(): Promise<void> {
    const orphans = this.db
      .prepare(
        `SELECT id FROM assets WHERE NOT EXISTS (SELECT 1 FROM asset_refs WHERE asset_id = assets.id)`,
      )
      .all() as { id: string }[];
    for (const { id } of orphans) {
      await rm(this.path(id), { force: true });
      this.db.prepare(`DELETE FROM assets WHERE id = ?`).run(id);
    }
    for (const shard of await readdir(this.dir)) {
      if (!/^[0-9a-f]{2}$/.test(shard)) continue;
      for (const name of await readdir(join(this.dir, shard))) {
        if (!SHA256.test(name) || this.get(name)) continue;
        await rm(join(this.dir, shard, name), { force: true });
      }
    }
    for (const name of await readdir(join(this.dir, '.partial'))) {
      const file = join(this.dir, '.partial', name);
      const age = Date.now() - (await stat(file)).mtimeMs;
      // A partial file older than an hour belongs to no publication in
      // progress.
      if (age > 3_600_000) await rm(file, { force: true });
    }
  }

  close(): void {
    this.db.close();
  }
}
