/**
 * The web pages of the window's tabs, each one `<webview>` on its app's
 * own partition, `persist:web-<app>`, which reaches only the hosts the app
 * declares; the main process holds the partition to them. An app's `web`
 * surface is a page that fills its tab. A view surface's tab holds a page
 * of its own under the view, which the view places in its `web` slot and
 * drives. Both lie in the stable layer, so they never move in the
 * document, and both open on the address they showed last. The window's
 * pages register under their tabs, so the commands of the app's tools
 * reach them.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import type { HostSlot, WebPageState } from '@hearthscale/contract';
import type { BrowserPage } from '@hearthscale/ui';
import { useShell } from './context.ts';
import { widgetStateOf } from './workspace/widgetState.ts';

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
          clearTimeout(timer);
          resolve(came);
        };
        held.add(done);
        const timer = setTimeout(() => done(null), ms);
      });
    },
  };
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
  panel,
}: {
  tab: string;
  app: string;
  entry: string;
  /** Whether the tab is a panel tab, which names itself after the page. */
  panel: boolean;
}) {
  const { panels, workspace } = useShell();
  const ref = useRef<BrowserPage | null>(null);
  const [src] = useState(() => keptAddress(tab) ?? entry);
  const latest = useRef({ panels, workspace, panel });
  latest.current = { panels, workspace, panel };

  useLayoutEffect(() => {
    const page = ref.current!;
    const keep = widgetStateOf(`tab:${tab}`);
    const patch = (title?: string, icon?: string) => {
      const { workspace: w, panel: named } = latest.current;
      if (named) w.patchPanel(tab, { ...(title && { title }), ...(icon && { icon }) });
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
    <webview
      ref={ref as never}
      className="hs-web-page"
      partition={`persist:web-${app}`}
      src={src}
    />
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

/** The state of a tab that has loaded no page. */
export const NO_PAGE: WebPageState = {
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
export function TabPage({
  tab,
  app,
  address,
  slot,
  covered,
  onState,
  onFound,
  onTitle,
}: {
  tab: string;
  app: string;
  /** The address the page opens on. */
  address: string;
  slot: HostSlot | null;
  covered: boolean;
  onState: (state: WebPageState) => void;
  onFound: (found: { active: number; total: number }) => void;
  onTitle: (title: string, icon?: string) => void;
}) {
  const { panels } = useShell();
  const ref = useRef<BrowserPage | null>(null);
  const [src] = useState(address);
  const latest = useRef({ panels, onState, onFound, onTitle });
  latest.current = { panels, onState, onFound, onTitle };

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
    const onTitle = () => {
      report();
      const title = page.getTitle();
      if (title) latest.current.onTitle(title, icon);
    };
    const onIcon = (e: Event) => {
      icon = (e as unknown as { favicons?: string[] }).favicons?.[0];
      onTitle();
    };
    const onFound = (e: Event) => {
      const { activeMatchOrdinal, matches } = (
        e as unknown as { result: { activeMatchOrdinal: number; matches: number } }
      ).result;
      latest.current.onFound({ active: activeMatchOrdinal, total: matches });
    };
    page.addEventListener('dom-ready', onReady);
    page.addEventListener('did-navigate', onNavigate);
    page.addEventListener('did-navigate-in-page', onNavigate);
    page.addEventListener('did-start-loading', report);
    page.addEventListener('did-stop-loading', onTitle);
    page.addEventListener('page-title-updated', onTitle);
    page.addEventListener('page-favicon-updated', onIcon);
    page.addEventListener('found-in-page', onFound);
    return () => {
      page.removeEventListener('dom-ready', onReady);
      page.removeEventListener('did-navigate', onNavigate);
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
  return (
    <webview
      ref={ref as never}
      className="hs-tab-page"
      partition={`persist:web-${app}`}
      src={src}
      // A page's popups and links that open a window become tabs of its
      // view's surface; the main process opens none.
      allowpopups={'' as never}
      data-placed={slot ? 'true' : 'false'}
      data-covered={covered ? 'true' : 'false'}
      style={
        insets && {
          left: snap(insets.left),
          top: snap(insets.top),
          right: snap(insets.right),
          bottom: snap(insets.bottom),
        }
      }
    />
  );
}
