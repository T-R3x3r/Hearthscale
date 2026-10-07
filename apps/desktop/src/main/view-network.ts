/**
 * The network and the storage of views. Every view runs on its app's
 * origin, `hs-view://view.<app>`: its sandbox proxy loads as
 * `hs-view://proxy.view.<app>/sandbox.html?view=<id>` and frames the
 * view's first document, `hs-view://view.<app>/view.html?view=<id>`; no
 * app id holds a dot, so no app takes either host. The proxy's host lies
 * under the view's, so Chromium counts both one site and keeps an app's
 * proxy and view in one process, while the two origins differ and the
 * view does not reach into its proxy. Both answers carry the view's content
 * security policy as a header: the daemon's origin for scripts, styles,
 * pictures, fonts and media, WebAssembly, workers from `blob:`, and the
 * hosts its app declares; the proxy frames only its view's origin. A
 * request filter on every session that frames views is the enforcement
 * that holds whatever policy a document carries: a request from inside a
 * view reaches the pages of its own app, the daemon's origin for those
 * resources and the hosts the view's app declares, and nothing else. The
 * offline switch, a preference of this client, takes every declared host
 * away from every view at once. The views of one app share the browser
 * storage of its origin, kept under the window's own page, where no
 * session call clears one origin's storage. The client keeps the apps
 * whose views ran here; for each one the platform no longer holds as an
 * app or a connector, the window frames `hs-view://view.<app>/forget.html`,
 * which clears that storage from inside, and the client then forgets the
 * app.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ipcMain,
  type BrowserWindow,
  type OnBeforeRequestListenerDetails,
  type Session,
  type WebFrameMain,
} from 'electron';
import { APP_ID_PATTERN, policyCovers, type ViewPolicy } from '@hearthscale/contract';
import type { Daemon } from './daemon.ts';

const SCHEME = 'hs-view';

/** What a view reaches while no host is declared, or while offline. */
const NOTHING: ViewPolicy = {
  connectDomains: [],
  resourceDomains: [],
  frameDomains: [],
  permissions: [],
};

/** The request types a view loads from the daemon's origin. */
const FROM_DAEMON = new Set(['script', 'stylesheet', 'image', 'font', 'media']);

/** The pages of a view: its sandbox proxy, and its first document. */
type ViewPage = 'sandbox.html' | 'view.html';

/** The start of the host of an app's views, and of their proxies. */
const VIEWS = 'view.';
const PROXIES = 'proxy.view.';

/** The origin an app's views run on. */
function originOf(app: string): string {
  return `${SCHEME}://${VIEWS}${app}`;
}

/** The app whose views' storage an address clears, or null for any other
 *  address. */
function forgetOf(url: string): string | null {
  if (!url.startsWith(`${SCHEME}://`)) return null;
  const parsed = new URL(url);
  const app = parsed.hostname.slice(VIEWS.length);
  const named = parsed.hostname.startsWith(VIEWS) && parsed.pathname === '/forget.html';
  return named && APP_ID_PATTERN.test(app) ? app : null;
}

/** The view and its page an address names, or null for any other
 *  address. */
function viewOf(url: string): { app: string; view: string; page: ViewPage } | null {
  if (!url.startsWith(`${SCHEME}://`)) return null;
  const parsed = new URL(url);
  const view = parsed.searchParams.get('view');
  if (!view) return null;
  const host = parsed.hostname;
  const proxy = host.startsWith(PROXIES);
  if (!proxy && !host.startsWith(VIEWS)) return null;
  const app = host.slice(proxy ? PROXIES.length : VIEWS.length);
  const page = proxy ? 'sandbox.html' : 'view.html';
  if (!APP_ID_PATTERN.test(app) || parsed.pathname !== `/${page}`) return null;
  return { app, view, page };
}

/** Whether an address is a view's sandbox proxy. */
export function isViewProxy(url: string): boolean {
  return viewOf(url)?.page === 'sandbox.html';
}

/** The view that holds a frame: the frame itself, or the nearest ancestor
 *  that is a page of a view. */
function viewAbove(frame: WebFrameMain | null | undefined): { app: string; view: string } | null {
  for (let at = frame; at; at = at.parent) {
    const view = viewOf(at.url);
    if (view) return view;
  }
  return null;
}

/** The sources of a policy a request of one type is held to. */
function sourcesFor(policy: ViewPolicy, type: string): string[] {
  if (type === 'xhr' || type === 'webSocket' || type === 'ping') return policy.connectDomains;
  if (type === 'subFrame') return policy.frameDomains;
  return policy.resourceDomains;
}

/** The policy header of a view's page. */
function policyHeader(daemon: string, policy: ViewPolicy): string {
  const resources = policy.resourceDomains.join(' ');
  const listed = (sources: string[]) => (sources.length > 0 ? sources.join(' ') : "'none'");
  return [
    "default-src 'none'",
    `script-src 'unsafe-inline' 'wasm-unsafe-eval' ${daemon} ${resources}`,
    `style-src 'unsafe-inline' ${daemon} ${resources}`,
    `img-src ${daemon} data: blob: ${resources}`,
    `font-src ${daemon} data: ${resources}`,
    `media-src ${daemon} data: blob: ${resources}`,
    `connect-src ${listed(policy.connectDomains)}`,
    'worker-src blob:',
    `frame-src ${listed(policy.frameDomains)}`,
    "form-action 'none'",
  ]
    .map((directive) => directive.trimEnd())
    .join('; ');
}

export class ViewNetwork {
  /** The policy each view's proxy loaded with, by app and view. */
  private readonly policies = new Map<string, ViewPolicy>();
  private offline: boolean;
  /** The apps whose views ran in this client, whose origins may hold
   *  browser storage. */
  private readonly ran: Set<string>;
  private readonly file: string;
  private saving: Promise<void> = Promise.resolve();

  constructor(
    private readonly options: {
      daemon: Daemon;
      window: BrowserWindow;
      /** The folder of the design system's pages of views. */
      pages: string;
      /** The client's own data folder, which keeps the offline switch and
       *  the apps whose views ran. */
      dataDir: string;
    },
  ) {
    this.file = join(options.dataDir, 'views.json');
    const kept = this.read();
    this.offline = kept.offline;
    this.ran = new Set(kept.ran);
    ipcMain.handle('hs:views:offline', () => this.offline);
    ipcMain.handle('hs:views:set-offline', async (event, on: unknown) => {
      if (event.sender !== options.window.webContents || typeof on !== 'boolean') return;
      this.offline = on;
      await this.save();
    });
    ipcMain.handle('hs:views:removed', (event) =>
      event.sender === options.window.webContents ? this.removed() : [],
    );
    ipcMain.handle('hs:views:forgotten', async (event, app: unknown) => {
      if (event.sender !== options.window.webContents || typeof app !== 'string') return;
      if (this.ran.delete(app)) await this.save();
    });
  }

  private read(): { offline: boolean; ran: string[] } {
    try {
      const kept = JSON.parse(readFileSync(this.file, 'utf8')) as {
        offline?: unknown;
        ran?: unknown;
      };
      const ran = Array.isArray(kept.ran) ? kept.ran : [];
      return {
        offline: kept.offline === true,
        ran: ran.filter((id): id is string => typeof id === 'string' && APP_ID_PATTERN.test(id)),
      };
    } catch {
      return { offline: false, ran: [] };
    }
  }

  /** Writes the switch and the apps whose views ran, one write after the
   *  other. */
  private save(): Promise<void> {
    const written = this.saving.then(() =>
      writeFile(this.file, JSON.stringify({ offline: this.offline, ran: [...this.ran] })),
    );
    this.saving = written.catch(() => undefined);
    return written;
  }

  /** The apps whose views ran here and that the platform holds no more,
   *  as an app or a connector. */
  private async removed(): Promise<string[]> {
    const client = this.options.daemon.windowClient(this.options.window.webContents);
    if (!client || this.ran.size === 0) return [];
    const [apps, connectors] = await Promise.all([client.apps.list(), client.connectors.list()]);
    const held = new Set([...apps.map((a) => a.id), ...connectors.map((c) => c.config.id)]);
    return [...this.ran].filter((app) => !held.has(app));
  }

  private daemonOrigin(): string | null {
    const state = this.options.daemon.current();
    return state.kind === 'running' ? state.url : null;
  }

  /** What a view reaches now: its app's policy, or nothing while offline. */
  private reach(app: string, view: string): ViewPolicy {
    const policy = this.policies.get(`${app}\n${view}`) ?? NOTHING;
    return this.offline ? { ...NOTHING, permissions: policy.permissions } : policy;
  }

  /** Serves the views' proxy on a session and holds every request of the
   *  views it frames to their policy. */
  serve(session: Session): void {
    session.protocol.handle(SCHEME, (request) => this.proxy(request));
    session.webRequest.onBeforeRequest((details, callback) =>
      callback({ cancel: !this.admits(details) }),
    );
  }

  /** The proxy document of one view, which reads the view's policy from
   *  the platform and frames the view's origin and nothing else; or the
   *  view's first document, under the policy its proxy loaded with. Each
   *  carries the view's policy as its header. Or the page that clears the
   *  storage of an app's views, which runs its own script and nothing
   *  else. */
  private async proxy(request: Request): Promise<Response> {
    if (forgetOf(request.url)) {
      return new Response(await readFile(join(this.options.pages, 'forget.html'), 'utf8'), {
        headers: {
          'content-type': 'text/html',
          'cache-control': 'no-store',
          'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'",
        },
      });
    }
    const named = viewOf(request.url);
    const daemon = this.daemonOrigin();
    const client = this.options.daemon.windowClient(this.options.window.webContents);
    if (!named) return new Response('not here', { status: 404 });
    if (!daemon || !client) return new Response('the platform is not running', { status: 503 });
    const key = `${named.app}\n${named.view}`;
    if (named.page === 'sandbox.html') {
      const policy = await client.views.policy(named.app, named.view).catch(() => null);
      if (!policy) return new Response('no such view', { status: 404 });
      this.policies.set(key, policy);
    } else {
      if (!this.policies.has(key)) return new Response('no such view', { status: 404 });
      if (!this.ran.has(named.app)) {
        this.ran.add(named.app);
        await this.save();
      }
    }
    const html = await readFile(join(this.options.pages, named.page), 'utf8');
    const reach = this.reach(named.app, named.view);
    const header =
      named.page === 'sandbox.html'
        ? policyHeader(daemon, { ...reach, frameDomains: [originOf(named.app)] })
        : policyHeader(daemon, reach);
    return new Response(html, {
      headers: {
        'content-type': 'text/html',
        'cache-control': 'no-store',
        'content-security-policy': header,
      },
    });
  }

  /** Whether a request may go: anything outside a view, and from inside
   *  one the pages of its own app, the daemon's resources and the declared
   *  hosts. */
  private admits(details: OnBeforeRequestListenerDetails): boolean {
    const view = viewAbove(details.frame);
    if (!view) return true;
    const url = new URL(details.url);
    if (url.protocol === `${SCHEME}:`) return viewOf(details.url)?.app === view.app;
    if (url.protocol === 'data:' || url.protocol === 'blob:') return true;
    if (url.origin === this.daemonOrigin()) return FROM_DAEMON.has(details.resourceType);
    const sources = sourcesFor(this.reach(view.app, view.view), details.resourceType);
    return sources.some((source) => policyCovers(source, url.origin));
  }
}
