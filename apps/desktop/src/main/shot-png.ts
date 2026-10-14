/**
 * The verification hook's encoder, a worker thread: it writes a window
 * capture as a PNG off the main process's thread, which routes the
 * window's input and would stall for as long as an encode takes. Each
 * message carries the capture's BGRA pixels, its size and the file; the
 * worker answers once the file is written.
 */
import { writeFile } from 'node:fs/promises';
import { parentPort } from 'node:worker_threads';
import { crc32, deflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function chunk(type: string, data: Buffer): Buffer {
  const typed = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(typed.length + 8);
  out.writeUInt32BE(data.length, 0);
  typed.copy(out, 4);
  out.writeUInt32BE(crc32(typed), typed.length + 4);
  return out;
}

parentPort!.on(
  'message',
  async (shot: { width: number; height: number; pixels: Uint8Array; path: string }) => {
    const { width, height, pixels, path } = shot;
    const row = width * 4;
    // Each row of RGBA pixels follows the byte of its filter, none.
    const raw = Buffer.alloc((row + 1) * height);
    for (let y = 0; y < height; y++) {
      const to = y * (row + 1) + 1;
      const from = y * row;
      for (let x = 0; x < row; x += 4) {
        raw[to + x] = pixels[from + x + 2]!;
        raw[to + x + 1] = pixels[from + x + 1]!;
        raw[to + x + 2] = pixels[from + x]!;
        raw[to + x + 3] = pixels[from + x + 3]!;
      }
    }
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header[8] = 8;
    header[9] = 6;
    const png = Buffer.concat([
      SIGNATURE,
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(raw, { level: 3 })),
      chunk('IEND', Buffer.alloc(0)),
    ]);
    await writeFile(path, png).catch(() => undefined);
    parentPort!.postMessage(null);
  },
);
