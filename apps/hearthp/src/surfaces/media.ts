/**
 * Serving a file's bytes: the body of the whole file or of the one range a
 * `Range` header names, so a player seeks and a PDF viewer reads page by
 * page.
 */
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import type { Context } from 'hono';

/** The whole file, or the one range a `Range` header names, as the
 *  answer's body; the caller sets the type. A range past the end answers
 *  416 with the size. */
export function rangedBody(c: Context, path: string, size: number): Response {
  c.header('accept-ranges', 'bytes');
  if (size === 0) {
    c.header('content-length', '0');
    return c.body(null);
  }
  const range = c.req.header('range')?.match(/^bytes=(\d*)-(\d*)$/);
  let start = 0;
  let end = size - 1;
  if (range) {
    if (range[1]) start = Number(range[1]);
    if (range[2]) end = Number(range[2]);
    if (!range[1] && range[2]) {
      start = Math.max(0, size - Number(range[2]));
      end = size - 1;
    }
    if (start > end || end >= size) {
      c.header('content-range', `bytes */${size}`);
      return c.body(null, 416);
    }
  }
  c.header('content-length', String(end - start + 1));
  if (range) {
    c.header('content-range', `bytes ${start}-${end}/${size}`);
    c.status(206);
  }
  return c.body(Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream);
}
