/**
 * The files that answer before any token: the pictures an app's package
 * serves by fixed names, the design system's build every view loads, and
 * the MCP Apps SDK's browser build every view imports.
 */
import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { Hono, type Context } from 'hono';
import { APP_ID_PATTERN, mediaTypeOf } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { isInside } from '../tools/paths.ts';

export interface PublicRoutesOptions {
  apps: AppCatalogue;
  /** The design system's build: `ui.css` and the fonts it names. */
  uiDir: string;
  /** The MCP Apps SDK's browser build, served as `/ui/mcp-apps.js`. */
  sdkPath: string;
}

/** A file under a folder, resolved and confined; null for one outside. */
export async function fileUnder(root: string, name: string): Promise<Buffer | null> {
  if (name.includes('..') || name.includes('\0')) return null;
  try {
    const base = await realpath(root);
    const target = await realpath(join(base, name));
    if (!isInside(target, base)) return null;
    return await readFile(target);
  } catch {
    return null;
  }
}

/** A file's bytes with its type and a tag of its content; a request that
 *  already holds the tag is answered 304. */
function tagged(c: Context, bytes: Buffer, name: string, headers: Record<string, string> = {}) {
  const etag = `"${createHash('sha256').update(bytes).digest('hex').slice(0, 32)}"`;
  if (c.req.header('if-none-match') === etag) return c.body(null, 304);
  return c.body(new Uint8Array(bytes), 200, {
    'content-type': mediaTypeOf(name),
    ...headers,
    etag,
  });
}

export function publicRoutes(options: PublicRoutesOptions): Hono {
  const { apps } = options;
  const app = new Hono();

  // The fixed names an app's package serves, tagged by their content, so
  // a picture crosses the wire once per version.
  app.get('/apps/:id/ui/*', async (c) => {
    const id = c.req.param('id');
    const dir = APP_ID_PATTERN.test(id) ? apps.dir(id) : null;
    if (!dir) return c.json({ error: 'not-found', message: 'no such app' }, 404);
    const name = decodeURIComponent(c.req.path.slice(`/apps/${id}/ui/`.length));
    const allowed = name === 'icon.svg' || name === 'icon.png' || name.startsWith('assets/');
    const bytes = allowed ? await fileUnder(dir, name) : null;
    if (!bytes) return c.json({ error: 'not-found', message: 'no such file' }, 404);
    return tagged(c, bytes, name);
  });

  // The design system's build and the MCP Apps SDK's browser build, into
  // every view.
  app.get('/ui/*', async (c) => {
    const name = decodeURIComponent(c.req.path.slice('/ui/'.length));
    const served = name.endsWith('.css') || name.endsWith('.woff2');
    const bytes =
      name === 'mcp-apps.js'
        ? await readFile(options.sdkPath).catch(() => null)
        : served
          ? await fileUnder(options.uiDir, name)
          : null;
    if (!bytes) return c.json({ error: 'not-found', message: 'no such file' }, 404);
    return tagged(c, bytes, name, { 'cache-control': 'no-cache' });
  });

  return app;
}
