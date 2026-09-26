/**
 * `hearthscale fsck`: the person-run check and repair of a data root.
 * Runs alone, never beside the daemon. It repairs each log's tail, checks
 * every line, every `seq`, every parent and every call's result, rebuilds
 * `index.db` from the logs, and reports asset rows without bytes, bytes
 * without rows, references to sessions that no longer exist, and folders
 * and files attached to sessions that are gone from disk. The asset
 * registry is never rebuilt: a missing row or missing bytes is reported,
 * not swept.
 */
import { existsSync } from 'node:fs';
import { readdir, readFile, rm, stat, truncate } from 'node:fs/promises';
import { join } from 'node:path';
import type { Entry } from '@hearthscale/contract';
import { describeHolder } from '../boot/discovery.ts';
import { DataRootBusyError, acquireDataRootLock } from '../boot/lock.ts';
import { AssetStore } from '../session/assets.ts';
import { SessionStore } from '../session/store/store.ts';

export async function fsck(dataRoot: string): Promise<void> {
  if (!existsSync(join(dataRoot, 'format.json'))) {
    throw new Error(`${dataRoot} is not a Hearthscale data root`);
  }
  let lock;
  try {
    lock = acquireDataRootLock(join(dataRoot, 'hearthp.lock'), await describeHolder(dataRoot));
  } catch (e) {
    if (e instanceof DataRootBusyError) {
      throw new Error(`${e.message.slice('data-root-busy: '.length)}; stop it before fsck runs`);
    }
    throw e;
  }
  const problems: string[] = [];
  const repairs: string[] = [];
  const flag = (s: string) => problems.push(s);
  try {
    const sessionsDir = join(dataRoot, 'sessions');
    const dirs = existsSync(sessionsDir)
      ? (await readdir(sessionsDir, { withFileTypes: true })).filter((d) => d.isDirectory())
      : [];
    const seqs = new Map<number, string>();
    const sessions = new Set<string>();
    let entries = 0;
    for (const dir of dirs) {
      const id = dir.name;
      if (id.endsWith('.deleting')) {
        await rm(join(sessionsDir, id), { recursive: true, force: true });
        repairs.push(`${id}: an interrupted delete finished`);
        continue;
      }
      sessions.add(id);
      const file = join(sessionsDir, id, 'session.jsonl');
      let text: string;
      try {
        text = await readFile(file, 'utf8');
      } catch {
        flag(`${id}: session.jsonl is missing`);
        continue;
      }
      // A torn last line is the mark of a crash mid-append; the log is cut
      // back to its last whole line.
      const lastNewline = text.lastIndexOf('\n');
      if (text.length > 0 && !text.endsWith('\n')) {
        await truncate(file, Buffer.byteLength(text.slice(0, lastNewline + 1)));
        text = text.slice(0, lastNewline + 1);
        repairs.push(`${id}: a torn last line was cut`);
      }
      const lines = text.split('\n').filter(Boolean);
      const parsed: Entry[] = [];
      for (const [i, line] of lines.entries()) {
        try {
          parsed.push(JSON.parse(line) as Entry);
        } catch {
          flag(`${id}: line ${i + 1} does not parse`);
        }
      }
      if (parsed[0]?.type !== 'session.created')
        flag(`${id}: the first line is not session.created`);
      const ids = new Set<string>();
      let last = 0;
      for (const entry of parsed) {
        entries += 1;
        if (entry.seq <= last) flag(`${id}: seq ${entry.seq} does not increase`);
        last = Math.max(last, entry.seq);
        const holder = seqs.get(entry.seq);
        if (holder) flag(`${id}: seq ${entry.seq} is also in ${holder}`);
        seqs.set(entry.seq, id);
        if (ids.has(entry.id)) flag(`${id}: entry id ${entry.id} is reused`);
        ids.add(entry.id);
        if ('parent' in entry && entry.parent !== null && !ids.has(entry.parent)) {
          flag(`${id}: entry ${entry.id} names a parent ${entry.parent} that is not before it`);
        }
      }
      const finished = new Set(parsed.flatMap((e) => (e.type === 'turn.finished' ? [e.turn] : [])));
      const results = new Set(parsed.flatMap((e) => (e.type === 'tool.result' ? [e.callId] : [])));
      for (const entry of parsed) {
        if (
          entry.type === 'call.prepared' &&
          finished.has(entry.turn) &&
          !results.has(entry.callId)
        ) {
          flag(`${id}: call ${entry.callId} (${entry.name}) has no result although its turn ended`);
        }
        if (entry.type === 'session.roots') {
          for (const root of entry.attached) {
            if (!existsSync(root.path)) {
              const what = root.kind === 'file' ? 'file' : 'folder';
              flag(`${id}: the attached ${what} ${root.path} is gone`);
            }
          }
        }
      }
    }

    // The index is derived: it is rebuilt from the logs it describes.
    for (const suffix of ['', '-wal', '-shm']) {
      await rm(join(dataRoot, `index.db${suffix}`), { force: true });
    }
    const store = new SessionStore(sessionsDir, join(dataRoot, 'index.db'), join(dataRoot, 'seq'));
    await store.init();
    store.close();
    repairs.push(`index.db rebuilt for ${sessions.size} sessions`);

    const assets = new AssetStore(dataRoot);
    let rows = 0;
    for (const asset of assets.all()) {
      rows += 1;
      if (!existsSync(assets.path(asset.id))) flag(`asset ${asset.id}: the row has no bytes`);
      for (const reference of asset.references) {
        if (reference.owner.kind === 'session' && !sessions.has(reference.owner.id)) {
          flag(
            `asset ${asset.id}: a reference names the session ${reference.owner.id}, which is gone`,
          );
        }
      }
    }
    const assetsDir = join(dataRoot, 'assets');
    if (existsSync(assetsDir)) {
      for (const shard of await readdir(assetsDir)) {
        if (!/^[0-9a-f]{2}$/.test(shard)) continue;
        for (const name of await readdir(join(assetsDir, shard))) {
          if (!assets.get(name))
            flag(`asset ${name}: the bytes have no row; the next boot removes them`);
        }
      }
    }
    assets.close();

    const seqFile = join(dataRoot, 'seq');
    const ceiling = Number((await readFile(seqFile, 'utf8').catch(() => '0')).trim()) || 0;
    const highest = Math.max(0, ...seqs.keys());
    if (highest > ceiling)
      flag(`the seq file's ceiling ${ceiling} is below the highest entry seq ${highest}`);

    const bytes = (await stat(join(dataRoot, 'sessions')).catch(() => null)) ? sessions.size : 0;
    console.log(`fsck: ${bytes} sessions, ${entries} entries, ${rows} assets, root ${dataRoot}`);
    for (const r of repairs) console.log(`REPAIRED ${r}`);
    if (problems.length === 0) console.log('clean');
    else {
      for (const p of problems) console.log(`PROBLEM ${p}`);
      process.exitCode = 1;
    }
  } finally {
    lock.release();
  }
}
