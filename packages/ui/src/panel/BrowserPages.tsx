/**
 * The window's browser pages: one `<webview>` guest per browser tab, in a
 * layer over the inner window that stays mounted while the window lives,
 * so a page keeps its state wherever its tab is out of sight: behind
 * another tab of its tile, behind a mode, or in no tile while an agent
 * drives it hidden. The tab on screen lays its page over the slot it
 * keeps in its tile; every other page keeps its last box, unseen, as a
 * background page. A guest moved to another parent loads again, so the
 * layer keeps the order it first met its pages in and only appends and
 * removes them, and it writes each page's address once.
 */
import { useLayoutEffect, useRef } from 'react';
import type { BrowserPage, PageHost, PanelTab } from './types.js';

/** What the layer holds of a host: the slots the tabs on screen gave,
 *  the mounted pages, and the way to lay them out again. */
interface Layer {
  slots: Map<string, HTMLElement>;
  mounted: Map<string, BrowserPage>;
  /** Lays every mounted page on its slot and watches the slots for
   *  moves; the mounted layer sets it. */
  lay: () => void;
  /** A tab's page came up, or went with null. */
  up: (tab: string, page: BrowserPage | null) => void;
}

const layers = new WeakMap<PageHost, Layer>();

/** The host of one window's browser pages, for its `BrowserPages` layer
 *  and for what places and drives them. */
export function createPageHost(): PageHost {
  const upPages = new Map<string, BrowserPage>();
  const watchers = new Map<string, Set<(page: BrowserPage | null) => void>>();
  const layer: Layer = {
    slots: new Map(),
    mounted: new Map(),
    lay: () => {},
    up: (tab, page) => {
      if (page) upPages.set(tab, page);
      else upPages.delete(tab);
      for (const listener of watchers.get(tab) ?? []) listener(page);
    },
  };
  const host: PageHost = {
    place: (tab, slot) => {
      if (slot) layer.slots.set(tab, slot);
      else layer.slots.delete(tab);
      layer.lay();
    },
    lay: () => layer.lay(),
    watch: (tab, listener) => {
      const held = watchers.get(tab) ?? new Set();
      watchers.set(tab, held.add(listener));
      listener(upPages.get(tab) ?? null);
      return () => {
        held.delete(listener);
        if (held.size === 0 && watchers.get(tab) === held) watchers.delete(tab);
      };
    },
    ready: (tab, ms) => {
      const page = upPages.get(tab);
      if (page) return Promise.resolve(page);
      return new Promise((resolve) => {
        const stop = host.watch(tab, (came) => {
          if (!came) return;
          clearTimeout(timer);
          stop();
          resolve(came);
        });
        const timer = setTimeout(() => {
          stop();
          resolve(null);
        }, ms);
      });
    },
  };
  layers.set(host, layer);
  return host;
}

/** The layer of a window's browser pages, drawn as the first child of the
 *  inner window and never unmounted while the window lives.
 *  @category Shell */
export function BrowserPages({
  host,
  pages,
  onPatch,
}: {
  host: PageHost;
  /** Every tab with a page, with the address its page opens at. */
  pages: { tab: string; url: string }[];
  /** What a page tells of itself, for the tab that lists it. */
  onPatch: (tab: string, patch: Partial<PanelTab>) => void;
}) {
  const layer = layers.get(host)!;
  const root = useRef<HTMLDivElement | null>(null);
  const kept = useRef<{ tab: string; url: string }[]>([]);
  const named = new Set(pages.map((p) => p.tab));
  const order = kept.current.filter((p) => named.has(p.tab));
  const known = new Set(order.map((p) => p.tab));
  for (const p of pages) {
    if (known.has(p.tab)) continue;
    known.add(p.tab);
    order.push(p);
  }
  kept.current = order;

  useLayoutEffect(() => {
    const box = root.current!;
    // A page lies on the device pixels its slot paints on, so it shares
    // the shell's pixel grid.
    const place = () => {
      const origin = box.getBoundingClientRect();
      const scale = window.devicePixelRatio;
      const snap = (v: number) => Math.round(v * scale) / scale;
      for (const [tab, page] of layer.mounted) {
        const slot = layer.slots.get(tab);
        page.dataset.placed = slot ? 'true' : 'false';
        if (!slot) continue;
        const at = slot.getBoundingClientRect();
        const left = snap(at.left);
        const top = snap(at.top);
        page.style.left = `${left - origin.left}px`;
        page.style.top = `${top - origin.top}px`;
        page.style.width = `${snap(at.right) - left}px`;
        page.style.height = `${snap(at.bottom) - top}px`;
      }
    };
    // A slot moves when it or a box around it changes size: a tile's
    // divider, a clip move, the window; a move that keeps every size calls
    // the host's `lay`.
    const sizes = new ResizeObserver(place);
    layer.lay = () => {
      sizes.disconnect();
      sizes.observe(box);
      for (const slot of layer.slots.values()) {
        for (
          let at: HTMLElement | null = slot;
          at && at !== box.parentElement;
          at = at.parentElement
        ) {
          sizes.observe(at);
        }
      }
      place();
    };
    layer.lay();
    return () => {
      sizes.disconnect();
      layer.lay = () => {};
    };
  }, [layer]);

  return (
    <div ref={root} className="hs-browser-pages">
      {order.map(({ tab, url }) => (
        <Page key={tab} tab={tab} src={url} layer={layer} onPatch={onPatch} />
      ))}
    </div>
  );
}

/** One tab's page: it comes up at its first document and tells its tab
 *  its address, title and icon as they change. */
function Page({
  tab,
  src,
  layer,
  onPatch,
}: {
  tab: string;
  src: string;
  layer: Layer;
  onPatch: (tab: string, patch: Partial<PanelTab>) => void;
}) {
  const ref = useRef<BrowserPage | null>(null);
  const latest = useRef(onPatch);
  latest.current = onPatch;

  useLayoutEffect(() => {
    const page = ref.current!;
    const tell = (patch: Partial<PanelTab>) => latest.current(tab, patch);
    const onReady = () => layer.up(tab, page);
    const onTitle = (e: Event) => {
      const title = (e as unknown as { title: string }).title;
      if (title) tell({ title });
    };
    const onFavicon = (e: Event) => {
      const icon = (e as unknown as { favicons?: string[] }).favicons?.[0];
      if (icon) tell({ icon });
    };
    const onNavigate = () => {
      const url = page.getURL();
      if (url && url !== 'about:blank') tell({ url });
    };
    // A page announces its title as it parses, which can be before a
    // listener exists; the settled load is asked directly.
    const onSettled = () => {
      const title = page.getTitle();
      if (title) tell({ title });
    };
    page.addEventListener('dom-ready', onReady, { once: true });
    page.addEventListener('page-title-updated', onTitle);
    page.addEventListener('page-favicon-updated', onFavicon);
    page.addEventListener('did-navigate', onNavigate);
    page.addEventListener('did-navigate-in-page', onNavigate);
    page.addEventListener('did-stop-loading', onSettled);
    layer.mounted.set(tab, page);
    layer.lay();
    return () => {
      page.removeEventListener('dom-ready', onReady);
      page.removeEventListener('page-title-updated', onTitle);
      page.removeEventListener('page-favicon-updated', onFavicon);
      page.removeEventListener('did-navigate', onNavigate);
      page.removeEventListener('did-navigate-in-page', onNavigate);
      page.removeEventListener('did-stop-loading', onSettled);
      layer.mounted.delete(tab);
      layer.up(tab, null);
    };
  }, [tab, layer]);

  // The layer comes first in the window, so the page leaves the Tab order;
  // its tab's slot holds the page's place in it.
  return <webview ref={ref as never} className="hs-browser-page" src={src} tabIndex={-1} />;
}
