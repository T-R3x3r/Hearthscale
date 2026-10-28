import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { createInflateRaw } from 'node:zlib';
import { archiveFilter, PACKAGE_LIMITS } from '@hearthscale/contract';

/** A release zip as the scan reads it: every file's name and the bytes it
 *  unpacks to, and the bytes of any file, read from the disk when asked. */
export interface Archive {
  names: string[];
  sizes: Map<string, number>;
  read(name: string): Promise<Uint8Array>;
}

/** Where one entry's bytes lie in the archive, and how they are stored. */
interface Entry {
  start: number;
  size: number;
  originalSize: number;
  compression: number;
}

/** The 32-bit value of a size or an offset that a zip64 field carries. */
const WIDE = 0xffffffff;

/**
 * A release zip on disk read as the platform's installer reads it: every
 * entry the central directory lists, by its name read as UTF-8, one entry
 * at a time. Every entry passes `archiveFilter` with the package limits, and
 * an entry whose bytes are another length than it declares is refused, so
 * the scan reads every byte the installer writes. A zip64 field holds
 * exactly the values whose 32-bit fields call for it, so no reader can
 * take another size or offset from it. Every file is inflated and counted
 * here and kept nowhere, so a large package costs no memory. Throws with
 * the first problem.
 */
export async function readZip(path: string): Promise<Archive> {
  const file = await open(path, 'r');
  const entries = new Map<string, Entry>();
  const archive: Archive = {
    names: [],
    sizes: new Map(),
    read: async (name) => {
      const entry = entries.get(name);
      if (!entry) throw new Error(`the package holds no ${name}`);
      return (await unpacked(path, name, entry, true))!;
    },
  };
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
    let at = 0;
    for (let i = 0; i < count; i++) {
      if (at + 46 > directory.length || directory.readUInt32LE(at) !== 0x02014b50) {
        throw new Error('the archive is cut short');
      }
      const compression = directory.readUInt16LE(at + 10);
      let size = directory.readUInt32LE(at + 20);
      let originalSize = directory.readUInt32LE(at + 24);
      let local = directory.readUInt32LE(at + 42);
      const disk = directory.readUInt16LE(at + 34);
      const nameLength = directory.readUInt16LE(at + 28);
      const extraLength = directory.readUInt16LE(at + 30);
      if (at + 46 + nameLength + extraLength > directory.length) {
        throw new Error('the archive is cut short');
      }
      const name = decoder.decode(directory.subarray(at + 46, at + 46 + nameLength));
      for (let field = at + 46 + nameLength; field + 4 <= at + 46 + nameLength + extraLength;) {
        const fieldLength = directory.readUInt16LE(field + 2);
        if (directory.readUInt16LE(field) === 0x0001) {
          const wide = [originalSize, size, local].filter((v) => v === WIDE).length;
          if (fieldLength !== wide * 8 + (disk === 0xffff ? 4 : 0)) {
            throw new Error(`"${name}" has a zip64 field that its sizes do not call for`);
          }
          let value = field + 4;
          const widened = (narrow: number) => {
            if (narrow !== WIDE) return narrow;
            value += 8;
            return Number(directory.readBigUInt64LE(value - 8));
          };
          originalSize = widened(originalSize);
          size = widened(size);
          local = widened(local);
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
      if (compression !== 0 && compression !== 8) {
        throw new Error(
          `"${name}" is compressed with method ${compression}; the scan reads stored and deflated entries`,
        );
      }
      const entry = { start, size, originalSize, compression };
      await unpacked(path, name, entry, false);
      entries.set(name, entry);
      archive.names.push(name);
      archive.sizes.set(name, originalSize);
    }
    return archive;
  } finally {
    await file.close();
  }
}

/** One entry's bytes as they stream from the disk, inflated where they
 *  are deflated, after a check that they unpack to exactly the length the
 *  entry declares; the bytes when they are kept. */
async function unpacked(
  path: string,
  name: string,
  entry: Entry,
  keep: boolean,
): Promise<Uint8Array | null> {
  const parts: Buffer[] = [];
  let count = 0;
  const counted = async (source: AsyncIterable<Buffer>) => {
    for await (const chunk of source) {
      count += chunk.length;
      if (count > entry.originalSize) {
        throw new Error(
          `"${name}" unpacks to more than the ${entry.originalSize} bytes it declares`,
        );
      }
      if (keep) parts.push(chunk);
    }
  };
  if (entry.size > 0) {
    const stream = createReadStream(path, {
      start: entry.start,
      end: entry.start + entry.size - 1,
    });
    try {
      if (entry.compression === 8) {
        await pipeline(stream, createInflateRaw(), counted);
      } else {
        await pipeline(stream, counted);
      }
    } catch (e) {
      if (e instanceof Error && e.message.startsWith(`"${name}"`)) throw e;
      throw new Error(`"${name}" does not inflate: ${(e as Error).message}`);
    }
  }
  if (count !== entry.originalSize) {
    throw new Error(`"${name}" unpacks to ${count} bytes and declares ${entry.originalSize}`);
  }
  return keep ? Buffer.concat(parts) : null;
}
