/**
 * The asset routes: an upload into a session, and the bytes of an asset
 * a reference keeps. A surface reads every session, so any asset with a
 * reference answers a surface; the bytes stream with `Range`.
 */
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { Hono } from 'hono';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import type { AssetStore } from '../session/assets.ts';
import type { SessionStore } from '../session/store/store.ts';

/** The most one upload may carry. */
const UPLOAD_MAX = 256 * 1024 * 1024;

export interface AssetRoutesOptions {
  assets: AssetStore;
  store: SessionStore;
}

export function assetRoutes(options: AssetRoutesOptions): Hono<{ Variables: Variables }> {
  const { assets, store } = options;
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface'));

  app.post('/', async (c) => {
    const session = c.req.query('session');
    if (!session) throw new Refusal('invalid', 'session is required');
    if (!store.summary(session)) throw new Refusal('not-found', 'no such session');
    const name = c.req.query('name')?.trim();
    const mediaType =
      c.req.header('content-type')?.split(';')[0]?.trim() || 'application/octet-stream';
    const length = Number(c.req.header('content-length') ?? 0);
    if (length > UPLOAD_MAX) throw new Refusal('invalid', 'an upload carries at most 256 MB');
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    if (bytes.byteLength === 0) throw new Refusal('invalid', 'the upload is empty');
    try {
      const asset = await assets.publish(bytes, mediaType, { kind: 'session', id: session }, name);
      return c.json(asset, 201);
    } catch (e) {
      throw new Refusal('storage.full', e instanceof Error ? e.message : String(e));
    }
  });

  app.get('/:id', async (c) => {
    const id = c.req.param('id');
    const asset = assets.get(id);
    if (!asset || asset.references.length === 0) throw new Refusal('not-found', 'no such asset');
    const path = assets.path(id);
    const size = (await stat(path).catch(() => null))?.size;
    if (size === undefined) throw new Refusal('unavailable', 'the asset’s bytes are missing');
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
    c.header('content-type', asset.mediaType);
    c.header('accept-ranges', 'bytes');
    c.header('content-length', String(end - start + 1));
    c.header('cache-control', 'private, max-age=31536000, immutable');
    if (range) {
      c.header('content-range', `bytes ${start}-${end}/${size}`);
      c.status(206);
    }
    const stream = Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream;
    return c.body(stream);
  });

  return app;
}
