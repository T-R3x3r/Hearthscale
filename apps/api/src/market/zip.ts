import { inflateRawSync } from 'node:zlib';
import { archiveFilter } from '@hearthscale/contract';

/**
 * A release zip read as the platform's installer reads it: every entry the
 * central directory lists, by its name read as UTF-8, with the bytes it
 * stores or inflates. Every entry passes `archiveFilter`, and an entry whose
 * bytes are another length than it declares is refused, so the scan reads
 * every byte the installer writes. Throws with the first problem.
 */
export function unzip(bytes: Uint8Array): Record<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (at: number) => view.getUint16(at, true);
  const u32 = (at: number) => view.getUint32(at, true);
  const u64 = (at: number) => Number(view.getBigUint64(at, true));
  const within = (at: number, length: number) => {
    if (at < 0 || at + length > bytes.length) throw new Error('the archive is cut short');
  };

  let end = bytes.length - 22;
  while (end >= 0 && end >= bytes.length - 22 - 0xffff && u32(end) !== 0x06054b50) end -= 1;
  if (end < 0 || end < bytes.length - 22 - 0xffff) throw new Error('the file is not a zip archive');
  let count = u16(end + 10);
  let at = u32(end + 16);
  if (end >= 20 && u32(end - 20) === 0x07064b50) {
    const record = u64(end - 12);
    within(record, 56);
    if (u32(record) !== 0x06064b50) throw new Error('the archive is cut short');
    count = u64(record + 32);
    at = u64(record + 48);
  }

  const filter = archiveFilter();
  const decoder = new TextDecoder();
  const files: Record<string, Uint8Array> = Object.create(null);
  for (let i = 0; i < count; i++) {
    within(at, 46);
    if (u32(at) !== 0x02014b50) throw new Error('the archive is cut short');
    const compression = u16(at + 10);
    let size = u32(at + 20);
    let originalSize = u32(at + 24);
    let local = u32(at + 42);
    const nameLength = u16(at + 28);
    const extraLength = u16(at + 30);
    within(at + 46, nameLength + extraLength);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    for (let field = at + 46 + nameLength; field + 4 <= at + 46 + nameLength + extraLength;) {
      const fieldLength = u16(field + 2);
      if (u16(field) === 0x0001) {
        let value = field + 4;
        const wide = (narrow: number) => {
          if (narrow !== 0xffffffff) return narrow;
          within(value, 8);
          value += 8;
          return u64(value - 8);
        };
        originalSize = wide(originalSize);
        size = wide(size);
        local = wide(local);
      }
      field += 4 + fieldLength;
    }
    at += 46 + nameLength + extraLength + u16(at + 32);

    filter({ name, size, originalSize, compression });
    within(local, 30);
    if (u32(local) !== 0x04034b50) throw new Error(`the archive is cut short at "${name}"`);
    const start = local + 30 + u16(local + 26) + u16(local + 28);
    within(start, size);
    const stored = bytes.subarray(start, start + size);
    if (compression === 0) {
      files[name] = stored.slice();
    } else if (compression === 8) {
      let unpacked: Uint8Array;
      try {
        unpacked = inflateRawSync(stored, { maxOutputLength: Math.max(1, originalSize) });
      } catch (e) {
        throw new Error(
          (e as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE'
            ? `"${name}" unpacks to more than the ${originalSize} bytes it declares`
            : `"${name}" does not inflate: ${(e as Error).message}`,
        );
      }
      if (unpacked.length !== originalSize) {
        throw new Error(
          `"${name}" unpacks to ${unpacked.length} bytes and declares ${originalSize}`,
        );
      }
      files[name] = unpacked;
    } else {
      throw new Error(
        `"${name}" is compressed with method ${compression}; the scan reads stored and deflated entries`,
      );
    }
  }
  return files;
}
