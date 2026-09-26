/**
 * Serving a file's bytes: the media type by extension, and the body of the
 * whole file or of the one range a `Range` header names, so a player seeks
 * and a PDF viewer reads page by page.
 */
import { createReadStream } from 'node:fs';
import { extname } from 'node:path';
import { Readable } from 'node:stream';
import type { Context } from 'hono';

const TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.htm': 'text/html',
  '.json': 'application/json',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
  '.pdf': 'application/pdf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.ogv': 'video/ogg',
  '.woff2': 'font/woff2',
};

export function mediaTypeOf(name: string): string {
  return TYPES[extname(name).toLowerCase()] ?? 'application/octet-stream';
}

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
