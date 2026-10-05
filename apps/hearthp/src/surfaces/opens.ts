/**
 * What a window opens in an app's surface. `POST /opens` takes a file by
 * its absolute path on this machine and finds the view surface of an app
 * that may run whose `opens` names the file's extension; the file reaches
 * that view as an `OpenedFile`, whose address only the host resolves,
 * through `Opens.fileOf`. `POST /opens/link` checks a link
 * `hearthscale://open?app=<id>&surface=<id>&path=<address>` and answers
 * the surface it opens. `POST /opens/picked` gives an app the files the
 * person picked for it in the system's dialog. A path in the deny-read set
 * opens in no app below Bypass all permissions.
 */
import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { basename, extname, isAbsolute, resolve } from 'node:path';
import { Hono } from 'hono';
import type { FileOpen, LinkOpen, Manifest, OpenedFile } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { LevelStore } from '../authority/levels.ts';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import { samePath } from '../tools/paths.ts';
import { NOT_A_FILE, deniedFor, reading, refuseDenied } from './panel-path.ts';

/** The scheme of an opened file's address. */
export const FILE_SCHEME = 'hearthscale-file://';

interface OpensOptions {
  apps: AppCatalogue;
  levels: LevelStore;
  denyRead: string[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The surface a link or a window may open: one its manifest places in
 *  the rail or in a tab. */
function tabbedSurface(manifest: Manifest, id: string) {
  return manifest.surfaces?.find(
    (s) => s.id === id && (s.placements.includes('rail') || s.placements.includes('tab')),
  );
}

export class Opens {
  /** The files opened while the daemon runs, by the id in their address;
   *  one app opening one path keeps one address. */
  private readonly files = new Map<string, { path: string; app: string }>();

  constructor(private readonly options: OpensOptions) {}

  /** The file an opened file's address names, and the app it was opened
   *  in; null for an address this daemon did not give. */
  fileOf(resourceUri: string): { path: string; app: string } | null {
    if (!resourceUri.startsWith(FILE_SCHEME)) return null;
    return this.files.get(resourceUri.slice(FILE_SCHEME.length)) ?? null;
  }

  /** Opens a file in the surface that opens its extension, in the named
   *  app when several apps open it. */
  async open(body: unknown): Promise<FileOpen> {
    const { apps, levels, denyRead } = this.options;
    if (!isObject(body) || typeof body.path !== 'string' || !isAbsolute(body.path)) {
      throw new Refusal('invalid', 'the body is { path, app? } with an absolute path');
    }
    if (body.app !== undefined && typeof body.app !== 'string') {
      throw new Refusal('invalid', 'app is an app id');
    }
    const path = resolve(body.path);
    const extension = extname(path).toLowerCase();
    const openers = apps.records().flatMap((record) => {
      if (apps.runnable(record.id) !== null) return [];
      const surface = record.manifest.surfaces?.find(
        (s) => s.kind === 'view' && s.opens?.includes(extension),
      );
      return surface ? [{ app: record.id, name: record.manifest.name, surface: surface.id }] : [];
    });
    const named = body.app;
    if (named === undefined && openers.length > 1) {
      throw new Refusal(
        'invalid',
        `several apps open ${extension} files: ${openers.map((o) => `${o.name} (${o.app})`).join(', ')}; name one in app`,
      );
    }
    const opener = named === undefined ? openers[0] : openers.find((o) => o.app === named);
    if (named !== undefined && !opener) {
      throw new Refusal('invalid', `${named} is no app that opens ${extension || 'such'} files`);
    }
    if (opener) refuseDenied(path, deniedFor(opener.app, levels, denyRead));
    const info = await reading('file', () => stat(path));
    if (!info.isFile()) throw new Refusal('invalid', NOT_A_FILE);
    if (!opener) return { app: null };
    const file: OpenedFile = {
      name: basename(path),
      resourceUri: this.addressOf(opener.app, path),
    };
    return { app: opener.app, surface: opener.surface, file };
  }

  /** Files the person picked for an app, each as a file opened in that
   *  app; a path in the deny-read set is refused below Bypass all
   *  permissions. */
  async picked(body: unknown): Promise<OpenedFile[]> {
    const { apps, levels, denyRead } = this.options;
    if (
      !isObject(body) ||
      typeof body.app !== 'string' ||
      !Array.isArray(body.paths) ||
      !body.paths.every((p): p is string => typeof p === 'string' && isAbsolute(p))
    ) {
      throw new Refusal('invalid', 'the body is { app, paths } with absolute paths');
    }
    const app = body.app;
    const refused = apps.runnable(app);
    if (refused) throw new Refusal('refused', refused);
    const files: OpenedFile[] = [];
    for (const raw of body.paths) {
      const path = resolve(raw);
      refuseDenied(path, deniedFor(app, levels, denyRead));
      const info = await reading('file', () => stat(path));
      if (!info.isFile()) throw new Refusal('invalid', NOT_A_FILE);
      files.push({ name: basename(path), resourceUri: this.addressOf(app, path) });
    }
    return files;
  }

  /** The surface a `hearthscale://open` link opens, checked against the
   *  apps that may run. */
  link(body: unknown): LinkOpen {
    let url: URL;
    try {
      url = new URL(isObject(body) && typeof body.url === 'string' ? body.url : '');
    } catch {
      throw new Refusal('invalid', 'the body is { url } with a hearthscale://open link');
    }
    const app = url.searchParams.get('app');
    const surface = url.searchParams.get('surface');
    const path = url.searchParams.get('path');
    if (url.protocol !== 'hearthscale:' || url.hostname !== 'open' || !app || !surface) {
      throw new Refusal('invalid', 'the link is hearthscale://open?app=<id>&surface=<id>&path=');
    }
    if (path !== null && !path.startsWith('/')) {
      throw new Refusal('invalid', 'the path of a link starts with /');
    }
    const manifest = this.options.apps.manifest(app);
    if (!manifest) throw new Refusal('not-found', `no app "${app}" is installed`);
    if (!tabbedSurface(manifest, surface)) {
      throw new Refusal('not-found', `${manifest.name} places no surface "${surface}" in a tab`);
    }
    const refused = this.options.apps.runnable(app);
    if (refused) throw new Refusal('refused', refused);
    return { app, surface, ...(path !== null && { path }) };
  }

  /** The address of a path opened in an app: the one it has, or a new
   *  one. */
  private addressOf(app: string, path: string): string {
    for (const [id, file] of this.files) {
      if (file.app === app && samePath(file.path, path)) return `${FILE_SCHEME}${id}`;
    }
    const id = randomUUID();
    this.files.set(id, { path, app });
    return `${FILE_SCHEME}${id}`;
  }
}

export function openRoutes(opens: Opens): Hono<{ Variables: Variables }> {
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface'));
  app.post('/', async (c) => c.json(await opens.open(await c.req.json().catch(() => null))));
  app.post('/link', async (c) => c.json(opens.link(await c.req.json().catch(() => null))));
  app.post('/picked', async (c) =>
    c.json(await opens.picked(await c.req.json().catch(() => null))),
  );
  return app;
}
