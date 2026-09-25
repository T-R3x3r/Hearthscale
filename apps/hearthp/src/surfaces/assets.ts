/**
 * The asset routes: an upload into a session, and the bytes of an asset
 * a reference keeps. A surface reads every session, so any asset with a
 * reference answers a surface; the bytes stream with `Range`.
 */
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { Hono } from 'hono';
import { Refusal, ownApp, scoped, type Variables } from '../authority/principals.ts';
import type { AssetStore } from '../session/assets.ts';
import type { SessionStore } from '../session/store/store.ts';
import type { TurnRunner } from '../session/turn.ts';

/** The most one upload may carry. */
const UPLOAD_MAX = 256 * 1024 * 1024;

export interface AssetRoutesOptions {
  assets: AssetStore;
  store: SessionStore;
  turns: TurnRunner;
}

export function assetRoutes(options: AssetRoutesOptions): Hono<{ Variables: Variables }> {
  const { assets, store, turns } = options;
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface', 'realm'));

  // A surface uploads into a session; a realm uploads for its app, or
  // into one of its app's sessions.
  app.post('/', async (c) => {
    const caller = c.get('caller');
    const session = c.req.query('session');
    if (session) {
      const summary = store.summary(session);
      if (!summary) throw new Refusal('not-found', 'no such session');
      ownApp(caller, summary.app);
    } else if (caller.scope !== 'realm') {
      throw new Refusal('invalid', 'session is required');
    }
    const owner = session
      ? { kind: 'session' as const, id: session }
      : { kind: 'app' as const, id: caller.realm!.app };
    const name = c.req.query('name')?.trim();
    const mediaType =
      c.req.header('content-type')?.split(';')[0]?.trim() || 'application/octet-stream';
    const length = Number(c.req.header('content-length') ?? 0);
    if (length > UPLOAD_MAX) throw new Refusal('invalid', 'an upload carries at most 256 MB');
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    if (bytes.byteLength === 0) throw new Refusal('invalid', 'the upload is empty');
    try {
      const asset = await assets.publish(bytes, mediaType, owner, name);
      return c.json(asset, 201);
    } catch (e) {
      throw new Refusal('storage.full', e instanceof Error ? e.message : String(e));
    }
  });

  // The vision model reads a picture again, ignoring what it said last
  // time; the newest description is the one the next turn carries.
  app.post('/:id/describe', scoped('surface', 'realm'), async (c) => {
    const id = c.req.param('id');
    const body = (await c.req.json().catch(() => ({}))) as { session?: unknown };
    if (typeof body.session !== 'string' || !body.session)
      throw new Refusal('invalid', 'session is required');
    const summary = store.summary(body.session);
    if (!summary) throw new Refusal('not-found', 'no such session');
    ownApp(c.get('caller'), summary.app);
    if (!assets.held(id, { kind: 'session', id: body.session }))
      throw new Refusal('not-found', 'this session holds no such asset');
    try {
      await turns.redescribe(body.session, id, c.req.raw.signal);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      throw new Refusal(message === 'turn-running' ? 'turn-running' : 'refused', message);
    }
    return c.json({ described: true });
  });

  // A realm drops its app's own reference; another owner's stays.
  app.post('/:id/release', scoped('realm'), async (c) => {
    await assets.release(c.req.param('id'), { kind: 'app', id: c.get('caller').realm!.app });
    return c.json({ released: true });
  });

  app.get('/:id', async (c) => {
    const id = c.req.param('id');
    const asset = assets.get(id);
    if (!asset || asset.references.length === 0) throw new Refusal('not-found', 'no such asset');
    const caller = c.get('caller');
    if (caller.scope === 'realm') {
      const own = caller.realm!.app;
      const reachable = asset.references.some(
        (r) =>
          (r.owner.kind === 'app' && r.owner.id === own) ||
          (r.owner.kind === 'session' && store.summary(r.owner.id)?.app === own),
      );
      if (!reachable) throw new Refusal('not-found', 'no such asset');
    }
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
