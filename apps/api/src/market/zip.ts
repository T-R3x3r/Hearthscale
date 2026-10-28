import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { createInflateRaw } from 'node:zlib';
import { archiveFilter, PACKAGE_LIMITS } from '@hearthscale/contract';

/** The files the scan reads as text: code, manifests, sheets, documents. */
const TEXT = /\.(m?js|cjs|json|css|html?|svg|md|txt|map)$/i;

/** A release zip as the scan reads it: every file's name and the bytes it
 *  unpacks to, and the bytes of each text file whole. */
export interface Archive {
  names: string[];
  sizes: Map<string, number>;
  texts: Map<string, Uint8Array>;
}

/**
 * A release zip on disk read as the platform's installer reads it: every
 * entry the central directory lists, by its name read as UTF-8, one entry
 * at a time. Every entry passes `archiveFilter` with the package limits, and
 * an entry whose bytes are another length than it declares is refused, so
 * the scan reads every byte the installer writes; a text file is kept, any
 * other file is only inflated and counted, so a large package costs no
 * memory. Throws with the first problem.
 */
export async function readZip(path: string): Promise<Archive> {
  const file = await open(path, 'r');
  try {
    const { size: length } = await file.stat();
    const read = async (at: number, size: number) => {
      if (at < 0 || at + size > length) throw new Error('the archive is cut short');
      const bytes = Buffer.alloc(size);
      await file.read(bytes, 0, size, at);
      return bytes;
    };

    const tailStart = Math.max(0, length - 22 - 0xffff - 20);
    const tail = await read(tailStart, length - tailStart);
    let end = tail.length - 22;
    while (end >= 0 && tail.readUInt32LE(end) !== 0x06054b50) end -= 1;
    if (end < 0) throw new Error('the file is not a zip archive');
    let count = tail.readUInt16LE(end + 10);
    let directorySize = tail.readUInt32LE(end + 12);
    let directoryAt = tail.readUInt32LE(end + 16);
    if (end >= 20 && tail.readUInt32LE(end - 20) === 0x07064b50) {
      const record = await read(Number(tail.readBigUInt64LE(end - 12)), 56);
      if (record.readUInt32LE(0) !== 0x06064b50) throw new Error('the archive is cut short');
      count = Number(record.readBigUInt64LE(32));
      directorySize = Number(record.readBigUInt64LE(40));
      directoryAt = Number(record.readBigUInt64LE(48));
    }
    const directory = await read(directoryAt, directorySize);

    const filter = archiveFilter(PACKAGE_LIMITS);
    const decoder = new TextDecoder();
    const archive: Archive = { names: [], sizes: new Map(), texts: new Map() };
    let at = 0;
    for (let i = 0; i < count; i++) {
      if (at + 46 > directory.length || directory.readUInt32LE(at) !== 0x02014b50) {
        throw new Error('the archive is cut short');
      }
      const compression = directory.readUInt16LE(at + 10);
      let size = directory.readUInt32LE(at + 20);
      let originalSize = directory.readUInt32LE(at + 24);
      let local = directory.readUInt32LE(at + 42);
      const nameLength = directory.readUInt16LE(at + 28);
      const extraLength = directory.readUInt16LE(at + 30);
      if (at + 46 + nameLength + extraLength > directory.length) {
        throw new Error('the archive is cut short');
      }
      const name = decoder.decode(directory.subarray(at + 46, at + 46 + nameLength));
      for (let field = at + 46 + nameLength; field + 4 <= at + 46 + nameLength + extraLength;) {
        const fieldLength = directory.readUInt16LE(field + 2);
        if (directory.readUInt16LE(field) === 0x0001) {
          let value = field + 4;
          const wide = (narrow: number) => {
            if (narrow !== 0xffffffff) return narrow;
            value += 8;
            return Number(directory.readBigUInt64LE(value - 8));
          };
          originalSize = wide(originalSize);
          size = wide(size);
          local = wide(local);
        }
        field += 4 + fieldLength;
      }
      at += 46 + nameLength + extraLength + directory.readUInt16LE(at + 32);

      filter({ name, size, originalSize, compression });
      const header = await read(local, 30);
      if (header.readUInt32LE(0) !== 0x04034b50) {
        throw new Error(`the archive is cut short at "${name}"`);
      }
      const start = local + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
      if (start + size > length) throw new Error(`the archive is cut short at "${name}"`);
      if (name.endsWith('/')) continue;
      const keep = TEXT.test(name);
      let bytes: Uint8Array | null = null;
      if (compression === 0) {
        if (keep) bytes = await read(start, size);
      } else if (compression === 8) {
        bytes = await inflated(path, name, start, size, originalSize, keep);
      } else {
        throw new Error(
          `"${name}" is compressed with method ${compression}; the scan reads stored and deflated entries`,
        );
      }
      archive.names.push(name);
      archive.sizes.set(name, originalSize);
      if (bytes) archive.texts.set(name, bytes);
    }
    return archive;
  } finally {
    await file.close();
  }
}

/** One deflated entry inflated as it streams from the disk: its bytes when
 *  they are kept, after a check that it unpacks to exactly the length it
 *  declares. */
async function inflated(
  path: string,
  name: string,
  start: number,
  size: number,
  declared: number,
  keep: boolean,
): Promise<Uint8Array | null> {
  const parts: Buffer[] = [];
  let unpacked = 0;
  const count = async (source: AsyncIterable<Buffer>) => {
    for await (const chunk of source) {
      unpacked += chunk.length;
      if (unpacked > declared) {
        throw new Error(`"${name}" unpacks to more than the ${declared} bytes it declares`);
      }
      if (keep) parts.push(chunk);
    }
  };
  if (size > 0) {
    try {
      await pipeline(
        createReadStream(path, { start, end: start + size - 1 }),
        createInflateRaw(),
        count,
      );
    } catch (e) {
      if (e instanceof Error && e.message.startsWith(`"${name}"`)) throw e;
      throw new Error(`"${name}" does not inflate: ${(e as Error).message}`);
    }
  }
  if (unpacked !== declared) {
    throw new Error(`"${name}" unpacks to ${unpacked} bytes and declares ${declared}`);
  }
  return keep ? Buffer.concat(parts) : null;
}
