/**
 * The recorded web pages of a run, served on this computer's loopback
 * port: each trial serves the `site/` folder of its task at the root,
 * and keeps the forms its pages send. A task's prompt reaches the pages
 * through `{web}`, which the bench replaces with the site's address.
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
};

/** A form a page sent: its path and its fields. */
export interface Received {
  path: string;
  fields: Record<string, string>;
}

export interface Site {
  /** `http://127.0.0.1:<port>`, with no slash at the end. */
  origin: string;
  /** The host the trial's apps are granted: `127.0.0.1:<port>`. */
  host: string;
  /** Serves a task's `site/` folder from now on, and forgets the forms
   *  the last one received. */
  serve(dir: string): void;
  /** The forms the pages sent since `serve`. */
  received(): Received[];
  close(): Promise<void>;
}

/** The file a path names inside the folder: `index.html` for a folder,
 *  the path with `.html` for a page named without it; null for none. */
export function fileOf(root: string, path: string): string | null {
  const inside = normalize(join(root, decodeURIComponent(path)));
  if (inside !== root && !inside.startsWith(root + sep)) return null;
  for (const candidate of [inside, join(inside, 'index.html'), `${inside}.html`]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

export async function startSite(): Promise<Site> {
  let root = '';
  let received: Received[] = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://site');
    if (req.method === 'POST') {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')));
      req.on('end', () => {
        const fields = Object.fromEntries(new URLSearchParams(body));
        received.push({ path: url.pathname, fields });
        const thanks = fileOf(root, `${url.pathname}/sent`);
        res.writeHead(thanks ? 200 : 204, thanks ? { 'content-type': TYPES['.html']! } : {});
        if (thanks) createReadStream(thanks).pipe(res);
        else res.end();
      });
      return;
    }
    const file = root ? fileOf(root, url.pathname) : null;
    if (!file) {
      res.writeHead(404, { 'content-type': TYPES['.html']! });
      res.end('<!doctype html><title>Not found</title><h1>Not found</h1>');
      return;
    }
    res.writeHead(200, {
      'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    });
    createReadStream(file).pipe(res);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${port}`,
    host: `127.0.0.1:${port}`,
    serve(dir) {
      root = normalize(dir);
      received = [];
    },
    received: () => received,
    close: () => new Promise<void>((done) => server.close(() => done())),
  };
}
