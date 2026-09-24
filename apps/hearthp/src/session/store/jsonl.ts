/**
 * One session's file on disk: `sessions/<id>/session.jsonl`, one JSON
 * entry per line, UTF-8, `\n` terminated. Line 1 is the `session.created`
 * entry, fsynced with its directory at creation, so a session that exists
 * in the index exists on disk. Later appends are fsynced where the
 * caller's write order requires it.
 */
import { closeSync, fsyncSync, openSync, writeSync } from 'node:fs';
import { appendFile, mkdir, open, readFile, truncate } from 'node:fs/promises';
import { join } from 'node:path';
import type { Entry } from '@hearthscale/contract';

export interface OpenedLog {
  entries: Entry[];
  /** Byte offset of each entry line's start, aligned with `entries`. */
  offsets: number[];
  /** Bytes each entry line occupies including its newline. */
  lengths: number[];
  /** Total file bytes after any tail repair. */
  bytes: number;
  /** Bytes a torn tail cost, 0 when the file was whole. */
  truncatedBytes: number;
  /** Interior lines that did not parse and were skipped. */
  skippedLines: number;
}

export function sessionFilePath(dir: string): string {
  return join(dir, 'session.jsonl');
}

/** Creates the session folder and its first line, fsyncing the file and
 *  the directory. Answers the bytes written. */
export async function createLog(dir: string, first: Entry): Promise<number> {
  await mkdir(dir, { recursive: true });
  const line = JSON.stringify(first) + '\n';
  const fd = openSync(sessionFilePath(dir), 'w');
  writeSync(fd, line);
  fsyncSync(fd);
  closeSync(fd);
  const dirFd = openSync(dir, 'r');
  try {
    fsyncSync(dirFd);
  } catch {
    // Windows refuses fsync on directory handles; the file fsync stands.
  }
  closeSync(dirFd);
  return Buffer.byteLength(line);
}

/**
 * Reads a session file with the tail scan: a crash can leave NUL bytes on
 * NTFS, so the reader walks back to the last byte offset where a complete
 * line parses and carries `id` and `seq`, and truncates there. Interior
 * unparseable lines are skipped and counted.
 */
export async function openLog(dir: string): Promise<OpenedLog> {
  const path = sessionFilePath(dir);
  const raw = await readFile(path);

  // Split on newlines by byte offset so offsets survive multi-byte text.
  const lines: { start: number; end: number }[] = [];
  let start = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === 0x0a) {
      lines.push({ start, end: i + 1 });
      start = i + 1;
    }
  }
  const trailing = start < raw.length;

  const entries: Entry[] = [];
  const offsets: number[] = [];
  const lengths: number[] = [];
  let skippedLines = 0;
  /** End of the last line that parsed as a complete entry. */
  let knownGood = 0;
  for (const line of lines) {
    let parsed: Entry | null = null;
    try {
      const candidate = JSON.parse(raw.subarray(line.start, line.end).toString('utf8')) as Entry;
      if (typeof candidate.id === 'string' && typeof candidate.seq === 'number') parsed = candidate;
    } catch {
      parsed = null;
    }
    if (parsed) {
      entries.push(parsed);
      offsets.push(line.start);
      lengths.push(line.end - line.start);
      knownGood = line.end;
    } else {
      skippedLines++;
    }
  }
  if (entries[0]?.type !== 'session.created') {
    throw new Error(`${path} does not start with a session.created entry`);
  }

  // Anything past the last good line, a torn line or bytes with no
  // newline, is the tail a crash left; cut it.
  const tail = raw.length - knownGood;
  const torn = trailing || knownGood < (lines.at(-1)?.end ?? knownGood);
  let truncatedBytes = 0;
  if (torn && tail > 0) {
    await truncate(path, knownGood);
    truncatedBytes = tail;
  }
  return { entries, offsets, lengths, bytes: knownGood, truncatedBytes, skippedLines };
}

/** Appends one entry line, fsynced when asked; answers its byte length. */
export async function appendLine(dir: string, entry: Entry, fsync: boolean): Promise<number> {
  const line = JSON.stringify(entry) + '\n';
  if (fsync) {
    const file = await open(sessionFilePath(dir), 'a');
    try {
      await file.write(line);
      await file.sync();
    } finally {
      await file.close();
    }
  } else {
    await appendFile(sessionFilePath(dir), line);
  }
  return Buffer.byteLength(line);
}

/** Reads one entry back by its recorded byte range: a positioned read,
 *  never the whole file, so replay from the index stays one range scan
 *  plus byte-range reads. */
export async function readEntryAt(dir: string, offset: number, bytes: number): Promise<Entry> {
  const file = await open(sessionFilePath(dir), 'r');
  try {
    const buffer = Buffer.alloc(bytes);
    await file.read(buffer, 0, bytes, offset);
    return JSON.parse(buffer.toString('utf8')) as Entry;
  } finally {
    await file.close();
  }
}
