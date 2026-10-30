/**
 * The network and the storage of views. Every view runs on its app's
 * origin, `hs-view://<app>.view`: its sandbox proxy loads as
 * `hs-view://proxy.<app>.view/sandbox.html?view=<id>` and frames the
 * view's first document, `hs-view://<app>.view/view.html?view=<id>`; no
 * app id holds a dot, so no app takes another's host, and the last label
 * is never a number, which the URL parser would read as an address. The
 * proxy's host lies under the view's, so Chromium counts both one site and
 * keeps an app's proxy and view in one process, while the two origins
 * differ and the view does not reach into its proxy. Both answers carry
 * the view's content
 * security policy as a header: the daemon's origin for scripts, styles,
 * pictures, fonts and media, the app's own package files and the bytes
 * of the assets its views read for its fetches,
 * WebAssembly, workers from `blob:`, and the hosts its app declares; the proxy frames only its view's origin. A
 * request filter on every session that frames views is the enforcement
 * that holds whatever policy a document carries: a request from inside a
 * view reaches the pages of its own app, the daemon's origin for those
 * resources and the hosts the view's app declares, and nothing else; a
 * request of no frame, such as one of a worker a view shares, goes as the
 * origin its headers name, so one of a view's app reaches the hosts that
 * app's views reach, and the window's own navigation goes. The
 * offline switch, a preference of this client, takes every declared host
 * away from every view at once. The views of one app share the browser
 * storage of its origin; `hs-view://<app>.view/forget.html` clears it from
 * inside, when `AppStorage` says the app is gone.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type BrowserWindow,
  type OnBeforeRequestListenerDetails,
  type OnBeforeSendHeadersListenerDetails,
  type Session,
  type WebFrameMain,
} from 'electron';
import {
  APP_ID_PATTERN,
  policyCovers,
  type ViewPermission,
  type ViewPolicy,
} from '@hearthscale/contract';
import type { AppStorage } from './app-storage.ts';
import type { Daemon } from './daemon.ts';
import { answer } from './window-channels.ts';

const SCHEME = 'hs-view';

/** What a view reaches while no host is declared, or while offline. */
const NOTHING: ViewPolicy = {
  connectDomains: [],
  resourceDomains: [],
  frameDomains: [],
  permissions: [],
};

/** The schemes of a request whose headers name its origin. */
const NETWORK = new Set(['http:', 'https:', 'ws:', 'wss:']);

/** The request types a view loads from the daemon's origin. */
const FROM_DAEMON = new Set(['script', 'stylesheet', 'image', 'font', 'media']);

/** The daemon's routes that answer with no token, the only ones a view
 *  loads: the kit every view loads, and the pictures of each app's
 *  package. */
const OPEN_ROUTES = /^\/(ui|apps\/[^/]+\/ui)\//;

/** The pages of a view: its sandbox proxy, and its first document. */
type ViewPage = 'sandbox.html' | 'view.html';

/** The origin an app's views run on. */
function originOf(app: string): string {
  return `${SCHEME}://${app}.view`;
}

/** The app whose views a host serves, and whether it is their proxy's:
 *  `<app>.view` or `proxy.<app>.view`; null for any other host. */
function hostOf(host: string): { app: string; proxy: boolean } | null {
  const labels = host.split('.');
  const proxy = labels.length === 3 && labels[0] === 'proxy';
  if (labels.at(-1) !== 'view' || (labels.length !== 2 && !proxy)) return null;
  const app = labels.at(-2)!;
  return APP_ID_PATTERN.test(app) ? { app, proxy } : null;
}

/** The app whose views run on an origin or at an address of it,
 *  `hs-view://<app>.view`; null for a view's proxy and any other. */
export function viewAppOf(origin: string): string | null {
  if (!origin.startsWith(`${SCHEME}://`) || !URL.canParse(origin)) return null;
  const host = hostOf(new URL(origin).hostname);
  return host && !host.proxy ? host.app : null;
}

/** The app whose views' storage an address clears, or null for any other
 *  address. */
function forgetOf(url: string): string | null {
  if (!url.startsWith(`${SCHEME}://`)) return null;
  const parsed = new URL(url);
  const host = hostOf(parsed.hostname);
  return host && !host.proxy && parsed.pathname === '/forget.html' ? host.app : null;
}

/** The view and its page an address names, or null for any other
 *  address. */
function viewOf(url: string): { app: string; view: string; page: ViewPage } | null {
  if (!url.startsWith(`${SCHEME}://`)) return null;
  const parsed = new URL(url);
  const view = parsed.searchParams.get('view');
  const host = hostOf(parsed.hostname);
  if (!view || !host) return null;
  const page = host.proxy ? 'sandbox.html' : 'view.html';
  if (parsed.pathname !== `/${page}`) return null;
  return { app: host.app, view, page };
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

/** The daemon's address of an app's own package files, which its views
 *  fetch and stream. */
function assetsOf(daemon: string, app: string): string {
  return `${daemon}/apps/${app}/ui/assets/`;
}

/** The daemon's address under which an app's views read the bytes of the
 *  assets their conversations or their app hold and of the files of the
 *  app's data folder, each by its own instance. */
function assetBytesOf(daemon: string, app: string): string {
  return `${daemon}/apps/${app}/views/`;
}

/** The policy header of a view's page: it reaches the kit, its app's own
 *  package files, the bytes of the assets it reads and the hosts its
 *  policy names. */
function policyHeader(daemon: string, app: string, policy: ViewPolicy): string {
  const resources = policy.resourceDomains.join(' ');
  const listed = (sources: string[]) => (sources.length > 0 ? sources.join(' ') : "'none'");
  const assets = `${assetsOf(daemon, app)} ${assetBytesOf(daemon, app)}`;
  return [
    "default-src 'none'",
    `script-src 'unsafe-inline' 'wasm-unsafe-eval' ${daemon} ${resources}`,
    `style-src 'unsafe-inline' ${daemon} ${resources}`,
    `img-src ${daemon} data: blob: ${resources}`,
    `font-src ${daemon} data: ${resources}`,
    `media-src ${daemon} data: blob: ${resources}`,
    `connect-src ${assets} ${policy.connectDomains.join(' ')}`,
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
  /** The device capabilities each app's views may use, as the policy its
   *  last proxy loaded with names them. */
  private readonly permissions = new Map<string, ViewPermission[]>();
  private offline: boolean;
  private readonly file: string;

  constructor(
    private readonly options: {
      daemon: Daemon;
      window: BrowserWindow;
      /** The folder of the design system's pages of views. */
      pages: string;
      /** The client's own data folder, which keeps the offline switch. */
      dataDir: string;
      /** The apps whose views ran here. */
      storage: AppStorage;
    },
  ) {
    this.file = join(options.dataDir, 'views.json');
    this.offline = this.readOffline();
    answer('hs:views:offline', () => this.offline);
    answer('hs:views:set-offline', async (_event, on: unknown) => {
      if (typeof on !== 'boolean') return;
      this.offline = on;
      await writeFile(this.file, JSON.stringify({ offline: on }));
    });
  }

  private readOffline(): boolean {
    try {
      return (
        (JSON.parse(readFileSync(this.file, 'utf8')) as { offline?: unknown }).offline === true
      );
    } catch {
      return false;
    }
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

  /** The device capabilities an app's views may use: the ones its
   *  manifest declares; none before one of its views loaded. */
  declared(app: string): readonly ViewPermission[] {
    return this.permissions.get(app) ?? [];
  }

  /** What any view of an app reaches now: what a worker the app's views
   *  share reaches. */
  private appReach(app: string): ViewPolicy[] {
    return [...this.policies.keys()]
      .filter((key) => key.startsWith(`${app}\n`))
      .map((key) => this.reach(app, key.slice(app.length + 1)));
  }

  /** Serves the views' proxy on a session and holds every request of the
   *  views it frames to their policy. */
  serve(session: Session): void {
    session.protocol.handle(SCHEME, (request) => this.proxy(request));
    session.webRequest.onBeforeRequest((details, callback) =>
      callback({ cancel: !this.admits(details) }),
    );
    session.webRequest.onBeforeSendHeaders((details, callback) =>
      callback({ cancel: !this.admitsUnframed(details), requestHeaders: details.requestHeaders }),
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
    const client = this.options.daemon.windowClient();
    if (!named) return new Response('not here', { status: 404 });
    if (!daemon || !client) return new Response('the platform is not running', { status: 503 });
    const key = `${named.app}\n${named.view}`;
    if (named.page === 'sandbox.html') {
      const policy = await client.views.policy(named.app, named.view).catch(() => null);
      if (!policy) return new Response('no such view', { status: 404 });
      this.policies.set(key, policy);
      this.permissions.set(named.app, policy.permissions);
    } else {
      if (!this.policies.has(key)) return new Response('no such view', { status: 404 });
      await this.options.storage.remember(named.app);
    }
    const html = await readFile(join(this.options.pages, named.page), 'utf8');
    const reach = this.reach(named.app, named.view);
    const header =
      named.page === 'sandbox.html'
        ? policyHeader(daemon, named.app, { ...reach, frameDomains: [originOf(named.app)] })
        : policyHeader(daemon, named.app, reach);
    return new Response(html, {
      headers: {
        'content-type': 'text/html',
        'cache-control': 'no-store',
        'content-security-policy': header,
      },
    });
  }

  /** Whether a request may go: anything of a frame outside a view, and
   *  from inside one the pages of its own app, the daemon's resources, its
   *  app's own package files and the bytes of its assets by any request
   *  but a frame's, and the declared hosts. A request of no frame goes as the window's own navigation, and
   *  over the network on to its headers, which name its origin. */
  private admits(details: OnBeforeRequestListenerDetails): boolean {
    if (!details.frame) {
      if (details.resourceType === 'mainFrame') {
        return details.webContentsId === this.options.window.webContents.id;
      }
      return NETWORK.has(new URL(details.url).protocol);
    }
    const view = viewAbove(details.frame);
    if (!view) return true;
    const url = new URL(details.url);
    if (url.protocol === `${SCHEME}:`) return viewOf(details.url)?.app === view.app;
    if (url.protocol === 'data:' || url.protocol === 'blob:') return true;
    const daemon = this.daemonOrigin();
    if (url.origin === daemon) {
      return (
        (FROM_DAEMON.has(details.resourceType) && OPEN_ROUTES.test(url.pathname)) ||
        (details.resourceType !== 'subFrame' &&
          (url.href.startsWith(assetsOf(daemon, view.app)) ||
            url.href.startsWith(assetBytesOf(daemon, view.app))))
      );
    }
    const sources = sourcesFor(this.reach(view.app, view.view), details.resourceType);
    return sources.some((source) => policyCovers(source, url.origin));
  }

  /** Whether a request of no frame may go once its headers name its
   *  origin: one of a view's app reaches the hosts its views reach, and
   *  any other, or one with no origin, reaches nothing. A request of a
   *  frame, and the window's own navigation, were decided before. */
  private admitsUnframed(details: OnBeforeSendHeadersListenerDetails): boolean {
    if (details.frame || details.resourceType === 'mainFrame') return true;
    const origin = Object.entries(details.requestHeaders).find(
      ([name]) => name.toLowerCase() === 'origin',
    )?.[1];
    if (!origin?.startsWith(`${SCHEME}://`)) return false;
    const host = hostOf(new URL(origin).hostname);
    if (!host || host.proxy) return false;
    const url = new URL(details.url);
    if (url.origin === this.daemonOrigin()) return false;
    return this.appReach(host.app).some((policy) =>
      sourcesFor(policy, details.resourceType).some((source) => policyCovers(source, url.origin)),
    );
  }
}
