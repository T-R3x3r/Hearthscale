/**
 * An app's `web` surface: one `<webview>` on the app's own partition,
 * `persist:web-<app>`, which reaches only the hosts the app declares; the
 * main process holds the partition to them. The page fills its tab and
 * lies in the stable layer, so it never moves in the document. It opens on
 * the address it showed last, which its tab keeps, else on the surface's
 * entry; a panel tab takes the page's title and icon. The window's pages
 * register under their tabs, so the commands of the app's tools reach
 * them.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import type { BrowserPage } from '@hearthscale/ui';
import { useShell } from './context.ts';
import { widgetStateOf } from './workspace/widgetState.ts';

/** The web pages of one window by their tabs, for what drives them. */
export interface WebPages {
  /** A tab's page came up, or went with null. */
  up(tab: string, page: BrowserPage | null): void;
  /** The tab's page once it is up, or null after `ms`. */
  ready(tab: string, ms: number): Promise<BrowserPage | null>;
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
