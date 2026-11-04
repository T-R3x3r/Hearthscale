/**
 * The web pages of the window's tabs, each one `<webview>` on its app's
 * own partition, `persist:web-<app>`, which reaches only the hosts the app
 * declares; the main process holds the partition to them. An app's `web`
 * surface is a page that fills its tab. A view surface's tab holds a page
 * of its own under the view, which the view places in its `web` slot and
 * drives. Both lie in the stable layer, so they never move in the
 * document, both open on the address they showed last, and over a page
 * that did not load lie why and Try again, in the shell's look. The window's
 * pages register under their tabs, so the commands of the app's tools
 * reach them.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import {
  networkCovers,
  type AppRecord,
  type HostSlot,
  type HostSlotNotification,
  type WebContact,
  type WebDownload,
  type WebElement,
  type WebPageState,
} from '@hearthscale/contract';
import { Button, EmptyState, GlobeGlyph, WIDGET_STATE_MAX } from '@hearthscale/ui';
import { takesFromPages } from '../../../shared/commands.ts';
import { useShell } from './context.ts';
import type { TabHistory } from './workspace/history.ts';
import { widgetStateOf } from './workspace/widgetState.ts';

/** A tab's web page: the webview element that holds it, with the methods
 *  a view's requests and an agent's commands drive it by. */
export interface BrowserPage extends HTMLElement {
  loadURL(url: string): Promise<void>;
  getURL(): string;
  getTitle(): string;
  executeJavaScript(code: string, userGesture?: boolean): Promise<unknown>;
  getWebContentsId(): number;
  isLoading(): boolean;
  goBack(): void;
  goForward(): void;
  canGoBack(): boolean;
  canGoForward(): boolean;
  reload(): void;
  stop(): void;
  getZoomFactor(): number;
  setZoomFactor(factor: number): void;
  findInPage(text: string, options?: { forward?: boolean; findNext?: boolean }): number;
  stopFindInPage(action: 'clearSelection' | 'keepSelection' | 'activateSelection'): void;
  print(): void;
  setAudioMuted(muted: boolean): void;
}

/** The web pages of one window by their tabs, for what drives them. */
export interface WebPages {
  /** A tab's page came up, or went with null. */
  up(tab: string, page: BrowserPage | null): void;
  /** The tab's page once it is up, or null after `ms`. */
  ready(tab: string, ms: number): Promise<BrowserPage | null>;
  /** The tab whose page a guest's contents are; null for none. */
  tabOf(contents: number): string | null;
}

export function createWebPages(): WebPages {
  const pages = new Map<string, BrowserPage>();
  const waiting = new Map<string, Set<(page: BrowserPage) => void>>();
  return {
    up: (tab, page) => {
      if (!page) {
        pages.delete(tab);
        return;
      }
      pages.set(tab, page);
      for (const resolve of waiting.get(tab) ?? []) resolve(page);
      waiting.delete(tab);
    },
    tabOf: (contents) =>
      [...pages].find(([, page]) => page.getWebContentsId() === contents)?.[0] ?? null,
    ready: (tab, ms) => {
      const page = pages.get(tab);
      if (page) return Promise.resolve(page);
      return new Promise((resolve) => {
        const held = waiting.get(tab) ?? new Set();
        waiting.set(tab, held);
        const done = (came: BrowserPage | null) => {
          held.delete(done);
          if (held.size === 0 && waiting.get(tab) === held) waiting.delete(tab);
          clearTimeout(timer);
          resolve(came);
        };
        held.add(done);
        const timer = setTimeout(() => done(null), ms);
      });
    },
  };
}

/** Chromium's code for a load that another load or the page itself cut
 *  short, which is no failure. */
const ABORTED = -3;

/** Why a page did not load, in one sentence for the person, from
 *  Chromium's code of the failure and the address it tried. */
function failureWords(code: number, url: string): string {
  const host = URL.parse(url)?.host || url;
  if (code === -105 || code === -137) return `${host} could not be found.`;
  if (code === -106) return 'This computer is not connected to the internet.';
  if (code === -20 || code === -27) return `The page at ${host} is blocked.`;
  if (code <= -200 && code > -300) return `${host} did not show a valid certificate.`;
  if ([-7, -15, -21, -100, -101, -102, -104, -109, -118, -324].includes(code)) {
    return `${host} did not answer.`;
  }
  return `The page at ${host} did not load.`;
}

/** Why a page's last load failed, in words, or null; a new navigation of
 *  the page clears it. */
function usePageFailure(ref: RefObject<BrowserPage | null>): string | null {
  const [failure, setFailure] = useState<string | null>(null);
  useLayoutEffect(() => {
    const page = ref.current!;
    const onFail = (e: Event) => {
      const { errorCode, validatedURL, isMainFrame } = e as unknown as {
        errorCode: number;
        validatedURL: string;
        isMainFrame: boolean;
      };
      if (isMainFrame && errorCode !== ABORTED) setFailure(failureWords(errorCode, validatedURL));
    };
    const onStart = (e: Event) => {
      const { isMainFrame, isInPlace } = e as unknown as {
        isMainFrame: boolean;
        isInPlace: boolean;
      };
      if (isMainFrame && !isInPlace) setFailure(null);
    };
    page.addEventListener('did-fail-load', onFail);
    page.addEventListener('did-start-navigation', onStart);
    return () => {
      page.removeEventListener('did-fail-load', onFail);
      page.removeEventListener('did-start-navigation', onStart);
    };
  }, [ref]);
  return failure;
}

/** What lies over a page that did not load, in its place: why, and a
 *  press that loads it again; under a view that covers the page, it lies
 *  under the view too. */
function PageFailed({
  failure,
  page,
  style,
  covered = false,
}: {
  failure: string;
  page: RefObject<BrowserPage | null>;
  style?: CSSProperties | undefined;
  covered?: boolean;
}) {
  return (
    <div className="hs-page-failed" data-covered={covered ? 'true' : 'false'} style={style}>
      <EmptyState icon={<GlobeGlyph size={30} />} title={failure}>
        <Button size="sm" onClick={() => page.current?.reload()}>
          Try again
        </Button>
      </EmptyState>
    </div>
  );
}

/** The address a tab's page showed last. */
function keptAddress(tab: string): string | null {
  const kept = widgetStateOf(`tab:${tab}`).value as { url?: unknown } | null;
  return typeof kept?.url === 'string' ? kept.url : null;
}

export function WebSurface({
  tab,
  app,
  entry,
  named = false,
}: {
  tab: string;
  app: string;
  entry: string;
  /** Whether the tab names itself after the page: a surface's tab does,
   *  an app's own tab does not. */
  named?: boolean;
}) {
  const { panels, workspace } = useShell();
  const ref = useRef<BrowserPage | null>(null);
  const failure = usePageFailure(ref);
  const [src] = useState(() => keptAddress(tab) ?? entry);
  const latest = useRef({ panels, workspace, named });
  latest.current = { panels, workspace, named };

  useLayoutEffect(() => {
    const page = ref.current!;
    const keep = widgetStateOf(`tab:${tab}`);
    const patch = (title?: string, icon?: string) => {
      const { workspace: w, named: names } = latest.current;
      if (names) w.patchSurface(tab, { ...(title && { title }), ...(icon && { icon }) });
    };
    const onReady = () => latest.current.panels.webPages.up(tab, page);
    const onNavigate = () => {
      const url = page.getURL();
      if (url && url !== 'about:blank') keep.save({ url });
    };
    const onTitle = (e: Event) => patch((e as unknown as { title: string }).title);
    const onIcon = (e: Event) =>
      patch(undefined, (e as unknown as { favicons?: string[] }).favicons?.[0]);
    page.addEventListener('dom-ready', onReady, { once: true });
    page.addEventListener('did-navigate', onNavigate);
    page.addEventListener('did-navigate-in-page', onNavigate);
    page.addEventListener('page-title-updated', onTitle);
    page.addEventListener('page-favicon-updated', onIcon);
    return () => {
      page.removeEventListener('dom-ready', onReady);
      page.removeEventListener('did-navigate', onNavigate);
      page.removeEventListener('did-navigate-in-page', onNavigate);
      page.removeEventListener('page-title-updated', onTitle);
      page.removeEventListener('page-favicon-updated', onIcon);
      latest.current.panels.webPages.up(tab, null);
    };
  }, [tab]);

  return (
    <>
      <webview
        ref={ref as never}
        className="hs-web-page"
        partition={`persist:web-${app}`}
        src={src}
        // A popup with a size of its own, as a sign-in opens, opens as a
        // window of the main process, which keeps its opener.
        allowpopups={'' as never}
      />
      {failure && <PageFailed failure={failure} page={ref} />}
    </>
  );
}

/** Where a view tab's page keeps the address it showed last. */
const pageKey = (tab: string) => `web:${tab}`;

/** The address a view tab's page opens on: the one it showed last, or
 *  the one its opening gave it; null for a tab that has loaded none. */
export function pageAddress(tab: string): string | null {
  const kept = widgetStateOf(pageKey(tab)).value as { url?: unknown } | null;
  return typeof kept?.url === 'string' ? kept.url : null;
}

/** Keeps the address a view tab's page shows, for its next load. */
export function keepPageAddress(tab: string, url: string): void {
  widgetStateOf(pageKey(tab)).save({ url });
}

/** How many addresses a page keeps the icon of, for its history. */
const ICONS_KEPT = 100;

/** The state of a tab that has loaded no page. */
const NO_PAGE: WebPageState = {
  url: null,
  title: '',
  loading: false,
  canGoBack: false,
  canGoForward: false,
  zoom: 1,
};

/** The page of a view's tab: it lies on the view's `web` slot, over the
 *  view, or under it while the view covers it; with no slot it stays
 *  loaded and out of sight, in the whole surface. It tells the view its
 *  state at each change, the matches of a find, and gives its tab its
 *  title and icon. */
function TabPage({
  tab,
  app,
  address,
  slot,
  covered,
  onState,
  onFound,
  onTitle,
  onIcon,
}: {
  tab: string;
  app: string;
  /** The address the page opens on. */
  address: string;
  slot: HostSlot | null;
  covered: boolean;
  onState: (state: WebPageState) => void;
  onFound: (found: { active: number; total: number }) => void;
  onTitle: (title: string) => void;
  /** The page's icon address; null for a page that names none yet. */
  onIcon: (url: string | null) => void;
}) {
  const { panels } = useShell();
  const ref = useRef<BrowserPage | null>(null);
  const failure = usePageFailure(ref);
  const [src] = useState(address);
  const latest = useRef({ panels, onState, onFound, onTitle, onIcon });
  latest.current = { panels, onState, onFound, onTitle, onIcon };

  useLayoutEffect(() => {
    const page = ref.current!;
    let icon: string | undefined;
    let ready = false;
    const state = (): WebPageState => {
      const url = page.getURL();
      return {
        url: url && url !== 'about:blank' ? url : null,
        title: page.getTitle(),
        ...(icon && { icon }),
        loading: page.isLoading(),
        canGoBack: page.canGoBack(),
        canGoForward: page.canGoForward(),
        zoom: page.getZoomFactor(),
      };
    };
    const report = () => {
      if (ready) latest.current.onState(state());
    };
    const onReady = () => {
      if (ready) return;
      ready = true;
      latest.current.panels.webPages.up(tab, page);
      report();
    };
    const onNavigate = () => {
      const url = page.getURL();
      if (url && url !== 'about:blank') keepPageAddress(tab, url);
      report();
    };
    // A new document names its own icon, or none; a document the page
    // shows again from its history names none again, so it keeps the one
    // it named before, for the last `ICONS_KEPT` addresses.
    const icons = new Map<string, string>();
    const onDocument = () => {
      icon = icons.get(page.getURL());
      latest.current.onIcon(icon ?? null);
      onNavigate();
    };
    const onTitle = () => {
      report();
      const title = page.getTitle();
      if (title) latest.current.onTitle(title);
    };
    const onIcon = (e: Event) => {
      icon = (e as unknown as { favicons?: string[] }).favicons?.[0];
      if (icon) {
        const url = page.getURL();
        icons.delete(url);
        icons.set(url, icon);
        if (icons.size > ICONS_KEPT) icons.delete(icons.keys().next().value!);
      }
      latest.current.onIcon(icon ?? null);
      onTitle();
    };
    const onFound = (e: Event) => {
      const { activeMatchOrdinal, matches } = (
        e as unknown as { result: { activeMatchOrdinal: number; matches: number } }
      ).result;
      latest.current.onFound({ active: activeMatchOrdinal, total: matches });
    };
    page.addEventListener('dom-ready', onReady);
    page.addEventListener('did-navigate', onDocument);
    page.addEventListener('did-navigate-in-page', onNavigate);
    page.addEventListener('did-start-loading', report);
    page.addEventListener('did-stop-loading', onTitle);
    page.addEventListener('page-title-updated', onTitle);
    page.addEventListener('page-favicon-updated', onIcon);
    page.addEventListener('found-in-page', onFound);
    return () => {
      page.removeEventListener('dom-ready', onReady);
      page.removeEventListener('did-navigate', onDocument);
      page.removeEventListener('did-navigate-in-page', onNavigate);
      page.removeEventListener('did-start-loading', report);
      page.removeEventListener('did-stop-loading', onTitle);
      page.removeEventListener('page-title-updated', onTitle);
      page.removeEventListener('page-favicon-updated', onIcon);
      page.removeEventListener('found-in-page', onFound);
      latest.current.panels.webPages.up(tab, null);
    };
  }, [tab]);

  // The page lies on whole device pixels inside its surface, so its text
  // shares the shell's pixel grid.
  const snap = (v: number) => Math.round(v * devicePixelRatio) / devicePixelRatio;
  const insets = slot?.insets;
  const place = insets && {
    left: snap(insets.left),
    top: snap(insets.top),
    right: snap(insets.right),
    bottom: snap(insets.bottom),
  };
  return (
    <>
      <webview
        ref={ref as never}
        className="hs-tab-page"
        partition={`persist:web-${app}`}
        src={src}
        // A page's links that open a window become tabs of its view's
        // surface; a popup with a size of its own opens as a window of the
        // main process, which keeps its opener.
        allowpopups={'' as never}
        data-placed={slot ? 'true' : 'false'}
        data-covered={covered ? 'true' : 'false'}
        style={place}
      />
      {failure && slot && (
        <PageFailed failure={failure} page={ref} style={place} covered={covered} />
      )}
    </>
  );
}

/** How long a request on a tab's page waits for the page to come up. */
const PAGE_WAIT_MS = 20_000;

/** The least and the most zoom factor of a page. */
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 5;

/** Whether an app's pages may load an address: `http:` or `https:`, on a
 *  host its manifest declares. */
export function reaches(app: AppRecord, url: string): boolean {
  try {
    const at = new URL(url);
    if (at.protocol !== 'https:' && at.protocol !== 'http:') return false;
    const port = Number(at.port) || (at.protocol === 'https:' ? 443 : 80);
    return networkCovers(app.manifest.environment?.network ?? [], at.hostname, port);
  } catch {
    return false;
  }
}

/** A key as the keybindings write it: its modifiers, then the key. */
const KEY = /^(?:(?:Control|Shift|Alt|Meta)\+)*[^+\s]+$/;

/** The latest word of each download of this window, by app and id, so a
 *  view that starts later hears the downloads it missed. */
const downloadsHeard = new Map<string, Map<string, WebDownload>>();

/** The element at a point of a page, run inside the page: its selector,
 *  a line of its text, label or address, and its box. */
function inspectAt(x: number, y: number) {
  const el = document.elementFromPoint(x, y);
  if (!el) return null;
  const line = (t: string | null | undefined) =>
    String(t ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 160);
  const classes = [...el.classList]
    .slice(0, 3)
    .map((c) => `.${CSS.escape(c)}`)
    .join('');
  const r = el.getBoundingClientRect();
  return {
    selector: `${el.localName}${el.id ? `#${CSS.escape(el.id)}` : ''}${classes}`,
    text:
      line((el as HTMLElement).innerText) ||
      line(el.getAttribute('aria-label')) ||
      line(el.getAttribute('alt')) ||
      line(el.getAttribute('href')),
    box: { x: r.x, y: r.y, width: r.width, height: r.height },
  };
}

/** The web page of a view surface's tab and what the view asks of it: the
 *  page itself once the view or an agent loads one, the answers to the
 *  view's `hearthscale/web/*` requests, and what the view hears of the
 *  page, its downloads and the passwords its forms send. The pointer's
 *  side buttons step the page through its history. */
export function useTabPage({
  tab,
  app,
  surface,
  tell,
  history,
}: {
  tab: string;
  app: AppRecord;
  surface: string;
  tell: (note: HostSlotNotification) => void;
  history: (h: TabHistory | null) => void;
}) {
  const { panels, workspace } = useShell();
  const [address, setAddress] = useState(() => pageAddress(tab));
  // A tab with a kept address shows it at once, loading, until its page
  // tells its own state.
  /** The last icon the page named, so a late read of an earlier one
   *  does not name the tab. */
  const iconAsked = useRef(0);
  const pageState = useRef<WebPageState>(
    address && address !== 'about:blank' ? { ...NO_PAGE, url: address, loading: true } : NO_PAGE,
  );
  const latest = useRef({ app, surface, address, workspace });
  latest.current = { app, surface, address, workspace };

  /** The tab's page once it is up, or the refusal of a request on it. */
  const pageOf = async (): Promise<BrowserPage> => {
    if (latest.current.address === null) throw new Error('the tab has loaded no page');
    const page = await panels.webPages.ready(tab, PAGE_WAIT_MS);
    if (!page) throw new Error("the tab's page did not open");
    return page;
  };

  /** Opens a tab of the view's surface after this one in its tile, its
   *  page on `url` and its view starting from `state`; answers why it
   *  cannot, or null. */
  const openPageTab = (url: string | null, state?: unknown): string | null => {
    const { app: record, surface: id, workspace: w } = latest.current;
    const declared = record.manifest.surfaces?.find((s) => s.id === id);
    if (!declared?.placements.includes('tab')) return `"${id}" is not placed in a tab`;
    const opened = w.openBy(tab, {
      kind: 'surface',
      app: record.id,
      surface: id,
      title: declared.title,
    });
    if (url !== null) keepPageAddress(opened, url);
    if (state !== undefined) widgetStateOf(`tab:${opened}`).save(state);
    return null;
  };

  /** One `hearthscale/web/*` request of the view on its tab's page. */
  const web = async (
    method: string,
    params: Record<string, unknown>,
    clicked: boolean,
  ): Promise<Record<string, unknown>> => {
    const { app: record } = latest.current;
    const refuse = (url: string) =>
      new Error(`${record.manifest.name} does not declare the host of "${url}"`);
    switch (method) {
      case 'hearthscale/web/navigate': {
        const url = String(params.url ?? '');
        if (!reaches(record, url)) throw refuse(url);
        if (latest.current.address === null) {
          keepPageAddress(tab, url);
          latest.current.address = url;
          setAddress(url);
          return {};
        }
        // A load that a redirect or the next load cuts short still lands
        // somewhere, and the page reports where.
        void (await pageOf()).loadURL(url).catch(() => {});
        return {};
      }
      case 'hearthscale/web/go': {
        const page = await pageOf();
        const to = params.to;
        if (to === 'back') page.goBack();
        else if (to === 'forward') page.goForward();
        else if (to === 'reload') page.reload();
        else if (to === 'stop') page.stop();
        else throw new Error('to is back, forward, reload or stop');
        return {};
      }
      case 'hearthscale/web/find': {
        const page = await pageOf();
        const text = String(params.text ?? '');
        if (text) {
          // Electron starts a new find with `findNext` and steps an open
          // one without it.
          page.findInPage(text, {
            forward: params.forward !== false,
            findNext: params.next !== true,
          });
        } else {
          page.stopFindInPage('clearSelection');
          tell({ method: 'hearthscale/web/found', params: { active: 0, total: 0 } });
        }
        return {};
      }
      case 'hearthscale/web/zoom': {
        const factor = Number(params.factor);
        if (!Number.isFinite(factor)) throw new Error('factor is a number');
        const page = await pageOf();
        page.setZoomFactor(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, factor)));
        pageState.current = { ...pageState.current, zoom: page.getZoomFactor() };
        tell({ method: 'hearthscale/web/page', params: pageState.current });
        return {};
      }
      case 'hearthscale/web/print':
        if (!clicked) throw new Error('a page prints on a click inside the view');
        (await pageOf()).print();
        return {};
      case 'hearthscale/web/capture': {
        const png = await window.hearthscale.browserCapture((await pageOf()).getWebContentsId());
        if (!png) throw new Error('the page could not be captured');
        return { png };
      }
      case 'hearthscale/web/open-tab': {
        if (!clicked) throw new Error('a tab opens on a click inside the view');
        const url = params.url === undefined ? null : String(params.url);
        if (url !== null && !reaches(record, url)) throw refuse(url);
        const state = params.state === undefined ? undefined : JSON.stringify(params.state);
        if (state !== undefined && state.length > WIDGET_STATE_MAX) {
          throw new Error(`a view's state takes at most ${WIDGET_STATE_MAX} characters as JSON`);
        }
        const refused = openPageTab(url, state === undefined ? undefined : JSON.parse(state));
        if (refused) throw new Error(refused);
        return {};
      }
      case 'hearthscale/web/device': {
        const page = await pageOf();
        const d = params.device as Record<string, unknown> | null;
        if (d === null || d === undefined) {
          await window.hearthscale.webDevice(page.getWebContentsId(), null);
          return {};
        }
        const [width, height, scale] = [Number(d.width), Number(d.height), Number(d.scale)];
        if (![width, height, scale].every((v) => Number.isFinite(v) && v > 0)) {
          throw new Error('a device has a width, a height and a scale above zero');
        }
        // A device larger than the slot is drawn smaller, whole.
        const box = page.getBoundingClientRect();
        const fit = Math.min(1, box.width / width, box.height / height);
        await window.hearthscale.webDevice(page.getWebContentsId(), {
          width,
          height,
          scale,
          mobile: d.mobile === true,
          fit,
        });
        return {};
      }
      case 'hearthscale/web/inspect': {
        const page = await pageOf();
        const [x, y] = [Number(params.x), Number(params.y)];
        if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('x and y are numbers');
        const zoom = page.getZoomFactor();
        const element = (await page.executeJavaScript(
          `(${inspectAt.toString()})(${x / zoom}, ${y / zoom})`,
        )) as WebElement | null;
        if (!element) return { element: null };
        const { box } = element;
        return {
          element: {
            ...element,
            box: {
              x: box.x * zoom,
              y: box.y * zoom,
              width: box.width * zoom,
              height: box.height * zoom,
            },
          },
        };
      }
      case 'hearthscale/web/clear':
        if (!clicked) throw new Error("a page's data is cleared on a click inside the view");
        await window.hearthscale.webClear(record.id, {
          cookies: params.cookies === true,
          cache: params.cache === true,
        });
        return {};
      case 'hearthscale/web/passwords':
        return { logins: await window.hearthscale.webPasswords(record.id) };
      case 'hearthscale/web/password-save':
        if (!clicked) throw new Error('a password is kept on a click inside the view');
        await window.hearthscale.webPasswordSave(record.id, String(params.id ?? ''));
        return {};
      case 'hearthscale/web/password-remove':
        if (!clicked) throw new Error('a password is removed on a click inside the view');
        await window.hearthscale.webPasswordRemove(
          record.id,
          String(params.origin ?? ''),
          String(params.username ?? ''),
        );
        return {};
      case 'hearthscale/web/passwords-import':
        if (!clicked) throw new Error('passwords are imported on a click inside the view');
        return { count: await window.hearthscale.webPasswordsImport(record.id) };
      case 'hearthscale/web/ad-blocking':
        return { enabled: await window.hearthscale.webAdBlocking(record.id) };
      case 'hearthscale/web/set-ad-blocking':
        if (!clicked) throw new Error('ad blocking is turned on or off on a click inside the view');
        await window.hearthscale.webSetAdBlocking(record.id, params.enabled === true);
        return {};
      case 'hearthscale/web/dark-pages':
        return { enabled: await window.hearthscale.webDarkPages(record.id) };
      case 'hearthscale/web/set-dark-pages':
        if (!clicked) throw new Error('dark pages are turned on or off on a click inside the view');
        await window.hearthscale.webSetDarkPages(record.id, params.enabled === true);
        return {};
      case 'hearthscale/web/downloads':
        await window.hearthscale.webDownloads(record.id, params.ask === true);
        return {};
      case 'hearthscale/web/downloads-folder':
        return { folder: await window.hearthscale.webDownloadsFolder(record.id) };
      case 'hearthscale/web/set-downloads-folder':
        if (!clicked) throw new Error('the downloads folder is set on a click inside the view');
        return {
          folder: await window.hearthscale.webSetDownloadsFolder(record.id, params.pick === true),
        };
      case 'hearthscale/web/keys': {
        const keys = params.keys;
        if (
          !Array.isArray(keys) ||
          !keys.every((k) => typeof k === 'string' && KEY.test(k) && takesFromPages(k))
        ) {
          throw new Error(
            'keys is a list of keys as the keybindings write them, as Control+F, each with Control, Alt or Meta, or a function key',
          );
        }
        await window.hearthscale.webKeys(record.id, keys as string[]);
        return {};
      }
      case 'hearthscale/web/contact':
        return { contact: await window.hearthscale.webContact(record.id) };
      case 'hearthscale/web/set-contact':
        if (!clicked) throw new Error('contact details are kept on a click inside the view');
        await window.hearthscale.webSetContact(
          record.id,
          (params.contact ?? null) as WebContact | null,
        );
        return {};
      case 'hearthscale/web/download': {
        if (!clicked) throw new Error('a download is opened on a click inside the view');
        const action = params.action;
        if (action !== 'open' && action !== 'show' && action !== 'cancel') {
          throw new Error('action is open, show or cancel');
        }
        await window.hearthscale.webDownload(record.id, String(params.id ?? ''), action);
        return {};
      }
    }
    throw new Error(`the host answers no ${method}`);
  };

  const live = useRef({ web, openPageTab, tell });
  live.current = { web, openPageTab, tell };

  // A window a page asks for that is not a popup with a size of its own,
  // such as a link it opens in a new tab, opens a tab of the view's
  // surface.
  useEffect(
    () =>
      window.hearthscale.onWebWindow((contents, url) => {
        if (panels.webPages.tabOf(contents) === tab && reaches(latest.current.app, url)) {
          live.current.openPageTab(url);
        }
      }),
    [tab],
  );

  // Every download of the app's pages reaches the view; the one whose page
  // started it is told it is its own.
  useEffect(
    () =>
      window.hearthscale.onWebDownload((note) => {
        if (note.app !== latest.current.app.id) return;
        const heard = downloadsHeard.get(note.app) ?? new Map<string, WebDownload>();
        downloadsHeard.set(note.app, heard.set(note.download.id, note.download));
        const mine = note.contents !== null && panels.webPages.tabOf(note.contents) === tab;
        live.current.tell({
          method: 'hearthscale/web/download',
          params: { ...note.download, mine },
        });
      }),
    [tab],
  );

  // A key the app's views take, pressed while the tab's page had the
  // keyboard, reaches the view.
  useEffect(
    () =>
      window.hearthscale.onWebKey((contents, key) => {
        if (panels.webPages.tabOf(contents) === tab) {
          live.current.tell({ method: 'hearthscale/web/key', params: { key } });
        }
      }),
    [tab],
  );

  // A password the tab's page sent reaches the view, which asks the person
  // whether to keep it.
  useEffect(
    () =>
      window.hearthscale.onWebPassword((offer) => {
        const { id, origin, username } = offer;
        if (offer.app === latest.current.app.id && panels.webPages.tabOf(offer.contents) === tab) {
          live.current.tell({
            method: 'hearthscale/web/password',
            params: { id, origin, username },
          });
        }
      }),
    [tab],
  );

  const paged = address !== null;
  useEffect(() => {
    const step = (direction: 'back' | 'forward') => () => {
      if (!paged) {
        tell({ method: 'hearthscale/ui/history', params: { direction } });
        return;
      }
      void panels.webPages.ready(tab, 0).then((page) => {
        if (direction === 'back' && page?.canGoBack()) page.goBack();
        if (direction === 'forward' && page?.canGoForward()) page.goForward();
      });
    };
    history({ back: step('back'), forward: step('forward') });
    return () => history(null);
  }, [paged, tab, history, tell]);

  return {
    paged,
    /** Answers a view's request on the page. */
    web: (method: string, params: Record<string, unknown>, clicked: boolean) =>
      live.current.web(method, params, clicked),
    /** Tells the view the page's state, as at each report of its slots. */
    tellState: () =>
      live.current.tell({ method: 'hearthscale/web/page', params: pageState.current }),
    /** Tells a view that just started the downloads it missed. */
    started: () => {
      for (const download of downloadsHeard.get(latest.current.app.id)?.values() ?? []) {
        live.current.tell({
          method: 'hearthscale/web/download',
          params: { ...download, mine: false },
        });
      }
    },
    /** The page under the view, on the view's web slot when it reserves
     *  one, and under the view while the view covers it. */
    page: (slot: HostSlot | null, covered: boolean) =>
      address === null ? null : (
        <TabPage
          tab={tab}
          app={app.id}
          address={address}
          slot={slot}
          covered={covered}
          onState={(state) => {
            pageState.current = state;
            tell({ method: 'hearthscale/web/page', params: state });
          }}
          onFound={(found) => tell({ method: 'hearthscale/web/found', params: found })}
          onTitle={(title) => workspace.nameView(tab, { title })}
          onIcon={(url) => {
            const asked = ++iconAsked.current;
            if (url === null) workspace.nameView(tab, { icon: null });
            else
              void window.hearthscale.webIcon(app.id, url).then((icon) => {
                if (icon && asked === iconAsked.current) workspace.nameView(tab, { icon });
              });
          }}
        />
      ),
  };
}
