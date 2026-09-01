/**
 * One session's file on disk: `sessions/<id>/session.jsonl`, one JSON
 * object per line, UTF-8, `\n` terminated. Line 1 is the header. Append
 * uses no held handle and no per-entry fsync (0.22 ms measured; fsync
 * still leaves the directory entry unsynced); the header line and its
 * directory are fsynced at creation, so a session that exists in the
 * index exists on disk.
 */
import { closeSync, fsyncSync, openSync, writeSync } from 'node:fs';
import { appendFile, mkdir, open, readFile, truncate } from 'node:fs/promises';
import { join } from 'node:path';
import type { SessionEntry, SessionHeader } from '@hearthscale/contract';

/** A header on another format major: refused with a visible error, the
 *  file left untouched — the one loud break. */
export class SessionVersionError extends Error {
  constructor(id: string, v: unknown) {
    super(`session ${id} is format v${String(v)}; this build reads v1`);
    this.name = 'SessionVersionError';
  }
}

export interface OpenedLog {
  header: SessionHeader;
  entries: SessionEntry[];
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

/** Creates the session folder, its `files/` and the header line, fsyncing
 *  the file and the directory. */
export async function createLog(dir: string, header: SessionHeader): Promise<number> {
  await mkdir(join(dir, 'files'), { recursive: true });
  const line = JSON.stringify(header) + '\n';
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
  const trailing = start < raw.length ? { start, end: raw.length } : null;

  if (lines.length === 0) throw new Error(`session file ${path} has no header line`);
  const header = JSON.parse(
    raw.subarray(lines[0].start, lines[0].end).toString('utf8'),
  ) as SessionHeader;
  if (header.type !== 'session') throw new Error(`session file ${path} has no header line`);
  if (header.v !== 1) throw new SessionVersionError(header.id, header.v);

  const entries: SessionEntry[] = [];
  const offsets: number[] = [];
  const lengths: number[] = [];
  let skippedLines = 0;
  /** End of the last line that parsed as a complete entry. */
  let knownGood = lines[0].end;

  for (let i = 1; i < lines.length; i++) {
    const { start, end } = lines[i];
    let parsed: SessionEntry | null = null;
    try {
      const candidate = JSON.parse(raw.subarray(start, end).toString('utf8')) as SessionEntry;
      if (typeof candidate.id === 'string' && typeof candidate.seq === 'number') parsed = candidate;
    } catch {
      parsed = null;
    }
    if (parsed) {
      entries.push(parsed);
      offsets.push(start);
      lengths.push(end - start);
      knownGood = end;
    } else {
      skippedLines++;
    }
  }

  // Anything past the last good line — a torn line, or bytes with no
  // newline — is the tail a crash left; cut it.
  const tail = raw.length - knownGood;
  const torn = trailing !== null || knownGood < (lines.at(-1)?.end ?? knownGood);
  let truncatedBytes = 0;
  if (torn && tail > 0) {
    await truncate(path, knownGood);
    truncatedBytes = tail;
  }

  return {
    header,
    entries,
    offsets,
    lengths,
    bytes: knownGood,
    truncatedBytes,
    skippedLines,
  };
}

/** Appends one entry line; returns its byte offset and length. The caller
 *  tracks the file size — the last known-good offset a failed append
 *  truncates back to. */
export async function appendLine(
  dir: string,
  entry: SessionEntry,
  offset: number,
): Promise<{ offset: number; bytes: number }> {
  const line = JSON.stringify(entry) + '\n';
  await appendFile(sessionFilePath(dir), line, { flag: 'a' });
  return { offset, bytes: Buffer.byteLength(line) };
}

/** Reads one entry back by its recorded byte range — a positioned read,
 *  never the whole file, so global-cursor replay stays one range scan
 *  plus byte-range reads. */
export async function readEntryAt(
  dir: string,
  offset: number,
  bytes: number,
): Promise<SessionEntry> {
  const file = await open(sessionFilePath(dir), 'r');
  try {
    const buffer = Buffer.alloc(bytes);
    await file.read(buffer, 0, bytes, offset);
    return JSON.parse(buffer.toString('utf8')) as SessionEntry;
  } finally {
    await file.close();
  }
}
