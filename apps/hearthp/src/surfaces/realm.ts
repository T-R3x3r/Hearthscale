/**
 * The documents a realm loads, answered before any token: the realm page
 * of an app by its id, the fixed names an app's package may serve, and
 * the design system's build. The page's policy lets it run its own
 * served script and the inline boot, load its own pictures and the design
 * system, and connect to nothing but this daemon; the bridge the shell's
 * preload adds is the only other thing in it.
 */
import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { Hono } from 'hono';
import type { AppCatalogue } from '../apps/catalogue.ts';

export interface RealmRoutesOptions {
  apps: AppCatalogue;
  /** The design system's build: `ui.css` and the fonts it names. */
  uiDir: string;
  /** The MCP Apps SDK's browser build, served as `/ui/mcp-apps.js`. */
  sdkPath: string;
}

const APP_ID = /^[a-z0-9][a-z0-9-]*$/;

const TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

function typeOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return (
    (dot === -1 ? undefined : TYPES[name.slice(dot).toLowerCase()]) ?? 'application/octet-stream'
  );
}

/** A file under a folder, resolved and confined; null for one outside. */
export async function fileUnder(root: string, name: string): Promise<Buffer | null> {
  if (name.includes('..') || name.includes('\0')) return null;
  try {
    const base = await realpath(root);
    const target = await realpath(join(base, name));
    if (target !== base && !target.startsWith(base + sep)) return null;
    return await readFile(target);
  } catch {
    return null;
  }
}

/** The script the realm document runs: it registers the page's
 *  renderers, draws the slot the shell names, opens the session the shell
 *  has selected in the page's chats, and loads the app's page. A chat
 *  mounted while the shell names a session opens on it. */
function bootScript(id: string): string {
  return `
  const root = document.getElementById('root');
  let dispose = null;
  let drawn = null;
  let named = null;
  const renderers = { view: null, panels: new Map() };
  const listeners = new Set();
  const chats = new Set();
  const bridge = window.hearthscale;
  const client = {
    app: bridge.app,
    view(c) { renderers.view = c; return () => { if (renderers.view === c) renderers.view = null; }; },
    panel(pid, c) { renderers.panels.set(pid, c); return () => renderers.panels.delete(pid); },
    slot(fn) { listeners.add(fn); if (drawn) fn(drawn); return () => listeners.delete(fn); },
    chat(element, options) {
      let chat = null;
      let gone = false;
      const mounted = import('/ui/realm/chat.js').then((m) => {
        if (gone) return;
        chat = m.mount(element, bridge.chat, bridge.app.id, named ? { ...options, session: named } : options || {});
        chats.add(chat);
      });
      return {
        open(session) { void mounted.then(() => chat?.open(session)); },
        dispose() { gone = true; void mounted.then(() => { chats.delete(chat); chat?.dispose(); }); },
      };
    },
    composer: bridge.composer,
    asks: {
      anchor(element) {
        if (!element) { bridge.chat.asks.anchor(null); return () => {}; }
        const report = () => { const r = element.getBoundingClientRect(); bridge.chat.asks.anchor({ x: r.x, y: r.y, width: r.width, height: r.height }); };
        const observer = new ResizeObserver(report);
        observer.observe(element);
        window.addEventListener('resize', report);
        window.addEventListener('scroll', report, true);
        report();
        return () => { observer.disconnect(); window.removeEventListener('resize', report); window.removeEventListener('scroll', report, true); bridge.chat.asks.anchor(null); };
      },
    },
    panels: bridge.panels,
    invoke: bridge.invoke,
    sessions: bridge.sessions,
    events: bridge.events,
    assets: bridge.assets,
    roots: bridge.roots,
    storage: bridge.storage,
    open: bridge.open,
    models: bridge.models,
    jobs: bridge.jobs,
    terminals: bridge.terminals,
    ready: bridge.ready,
  };
  bridge.onSlot((slot) => {
    const same = drawn && drawn.kind === slot.kind && drawn.id === slot.id && drawn.key === slot.key;
    drawn = slot;
    document.documentElement.dataset.slot = slot.kind;
    if (!same) {
      if (dispose) { try { dispose(); } catch {} dispose = null; }
      root.replaceChildren();
      const renderer = slot.kind === 'main' ? renderers.view : renderers.panels.get(slot.id);
      if (renderer) dispose = renderer(root, slot) ?? null;
    }
    if (slot.session !== undefined && slot.session !== named) {
      named = slot.session;
      for (const chat of chats) chat.open(named);
    }
    for (const fn of listeners) fn(slot);
  });
  const mod = await import('/apps/${id}/ui/ui.js');
  if (typeof mod.default === 'function') await mod.default(client);
  bridge.ready();
`;
}

export function realmRoutes(options: RealmRoutesOptions): Hono {
  const { apps } = options;
  const app = new Hono();

  // The fixed names an app's package serves, by hash of the folder's
  // page, so a bundle crosses the wire once per version.
  app.get('/apps/:id/ui/*', async (c) => {
    const id = c.req.param('id');
    const dir = APP_ID.test(id) ? apps.dir(id) : null;
    if (!dir) return c.json({ error: 'not-found', message: 'no such app' }, 404);
    const name = decodeURIComponent(c.req.path.split('/ui/')[1] ?? '');
    const allowed =
      name === 'ui.js' ||
      name === 'ui.css' ||
      name === 'icon.svg' ||
      name === 'icon.png' ||
      name.startsWith('assets/');
    const bytes = allowed ? await fileUnder(dir, name) : null;
    if (!bytes) return c.json({ error: 'not-found', message: 'no such file' }, 404);
    const etag = `"${createHash('sha256').update(bytes).digest('hex').slice(0, 32)}"`;
    if (c.req.header('if-none-match') === etag) return c.body(null, 304);
    return c.body(new Uint8Array(bytes), 200, { 'content-type': typeOf(name), etag });
  });

  // The design system's build, into every realm and view, the chat a
  // realm mounts with the chunks it splits into, and the MCP Apps SDK's
  // browser build, into every view.
  app.get('/ui/*', async (c) => {
    const name = decodeURIComponent(c.req.path.slice('/ui/'.length));
    const served =
      name.endsWith('.css') ||
      name.endsWith('.woff2') ||
      (name.startsWith('realm/') && name.endsWith('.js'));
    const bytes =
      name === 'mcp-apps.js'
        ? await readFile(options.sdkPath).catch(() => null)
        : served
          ? await fileUnder(options.uiDir, name)
          : null;
    if (!bytes) return c.json({ error: 'not-found', message: 'no such file' }, 404);
    const etag = `"${createHash('sha256').update(bytes).digest('hex').slice(0, 32)}"`;
    if (c.req.header('if-none-match') === etag) return c.body(null, 304);
    return c.body(new Uint8Array(bytes), 200, {
      'content-type': typeOf(name),
      'cache-control': 'no-cache',
      etag,
    });
  });

  // The realm document: the app's page, the design system, the boot
  // script by hash, and a policy that connects to this daemon only.
  app.get('/realm/:id', async (c) => {
    const id = c.req.param('id');
    const dir = APP_ID.test(id) ? apps.dir(id) : null;
    const manifest = apps.manifest(id);
    if (!dir || !manifest) return c.json({ error: 'not-found', message: 'no such app' }, 404);
    if (!(await fileUnder(dir, 'ui.js'))) {
      return c.json({ error: 'not-found', message: 'this app has no page' }, 404);
    }
    const boot = bootScript(id);
    const bootHash = createHash('sha256').update(boot).digest('base64');
    const csp = [
      "default-src 'none'",
      `script-src 'self' 'sha256-${bootHash}'`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "frame-src 'none'",
    ].join('; ');
    const styles = (await fileUnder(dir, 'ui.css'))
      ? `<style>@import url("/apps/${id}/ui/ui.css") layer(hs.base);</style>`
      : '';
    const html = `<!doctype html>
<html class="hs-shell hs-realm"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<title>${manifest.name}</title>
<link rel="stylesheet" href="/ui/ui.css">
${styles}
<style>@layer hs.base { html,body,#root{margin:0;height:100%;background:transparent}.hs-realm{background:var(--win)}.hs-realm[data-slot='panel']{background:transparent} }</style>
</head><body><div id="root"></div>
<script type="module">${boot}</script></body></html>`;
    return c.html(html);
  });

  return app;
}
