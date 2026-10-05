/**
 * A view surface that fills its tab, and the slots it reserves: what the
 * shell draws over the view in each, the chat or the composer alone on a
 * conversation of the view's app, the app's requests alone, the person's
 * own live shell, or the tab's web page. Each part lies on its slot,
 * anchored to the view's edges by the slot's insets, so it follows its
 * tile in the same frame; the composer and the cards lie on the slot's
 * bottom edge and grow upward, and the view hears their height. A slot
 * below the least size, one that names a conversation of another app, or
 * a shell in a folder outside the ones the person gave the app, stays
 * empty, and the requests it would dock go elsewhere.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  networkCovers,
  SLOT_MIN_HEIGHT,
  SLOT_MIN_WIDTH,
  type AppRecord,
  type HostSlot,
  type HostSlotKind,
  type HostSlotNotification,
  type WebElement,
  type WebPageState,
} from '@hearthscale/contract';
import {
  TerminalTab,
  ViewFrame,
  WIDGET_STATE_MAX,
  type BrowserPage,
  type PanelHistory,
  type PanelTab,
  type SlotHost,
  type TabViewTarget,
} from '@hearthscale/ui';
import { client } from '../platform.ts';
import { AppChat } from './appChat.tsx';
import { useShell } from './context.ts';
import { holds } from './paths.ts';
import { slotShell } from './slotShells.ts';
import { keepPageAddress, NO_PAGE, pageAddress, TabPage } from './web.tsx';
import { widgetStateOf } from './workspace/widgetState.ts';

/** Whether a slot has the least size the shell draws it at, in a box of
 *  this size. */
function fits(slot: HostSlot, box: { width: number; height: number }): boolean {
  const width = box.width - slot.insets.left - slot.insets.right;
  const height = box.height - slot.insets.top - slot.insets.bottom;
  const tall = slot.kind === 'chat' || slot.kind === 'terminal';
  return width >= SLOT_MIN_WIDTH && (!tall || height >= SLOT_MIN_HEIGHT);
}

/** The folders and files the person gave an app, read again as its grants
 *  change; null until read. */
function useGiven(app: string): string[] | null {
  const { subscribeTurn } = useShell().platform;
  const [given, setGiven] = useState<string[] | null>(null);
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    const off = subscribeTurn((event) => {
      if (event.type === 'grant.changed') setAsked((n) => n + 1);
    });
    return () => {
      off();
    };
  }, [subscribeTurn]);
  useEffect(() => {
    let live = true;
    void client.apps.environment(app).then(
      (environment) => live && setGiven(environment.mounts.map((m) => m.path)),
      () => live && setGiven([]),
    );
    return () => {
      live = false;
    };
  }, [app, asked]);
  return given;
}

/** The person's own live shell on a terminal slot: the window opens it
 *  with its own authority in the slot's folder, once that folder lies
 *  inside one the person gave the view's app, and the person's keys reach
 *  it from the window, never through the view. */
function SlotTerminal({ tab, app, slot }: { tab: string; app: string; slot: HostSlot }) {
  const { panels, memory } = useShell();
  const given = useGiven(app);
  const cwd = slot.cwd!;
  const id = useMemo(() => slotShell(tab, slot.id), [tab, slot.id]);
  const terminal = useMemo<PanelTab>(
    () => ({ id, kind: 'terminal', title: '', term: { cwd } }),
    [id, cwd],
  );
  if (!given?.some((root) => holds(root, cwd))) return null;
  return (
    <TerminalTab
      key={id}
      tab={terminal}
      source={panels.sourceFor(app)}
      onPatch={() => {}}
      onQuote={(shell, text) =>
        memory.addToShelf([{ kind: 'selection', id: crypto.randomUUID(), shell, text }])
      }
    />
  );
}

/** The app of each conversation the slots name: the session list's, else
 *  read once; null until it is known, and for one that is gone. */
function useSessionApps(named: string[]): (session: string) => string | null {
  const { sessions: rows } = useShell().platform;
  const [read, setRead] = useState<Record<string, string | null>>({});
  const asked = useRef(new Set<string>());
  const unknown = named.filter((s) => !rows.some((r) => r.id === s) && !asked.current.has(s));
  useEffect(() => {
    for (const session of unknown) {
      asked.current.add(session);
      void client.sessions.get(session).then(
        (summary) => setRead((m) => ({ ...m, [session]: summary.app })),
        () => setRead((m) => ({ ...m, [session]: null })),
      );
    }
  }, [unknown.join(' ')]);
  return (session) => rows.find((s) => s.id === session)?.app ?? read[session] ?? null;
}

/** One slot's part: its box anchored by the slot's insets, and the height
 *  of a composer or cards told to the view. */
function SlotBox({
  slot,
  tell,
  children,
}: {
  slot: HostSlot;
  tell: (note: HostSlotNotification) => void;
  children: ReactNode;
}) {
  const part = useRef<HTMLDivElement | null>(null);
  const { id, kind } = slot;
  useLayoutEffect(() => {
    const el = part.current;
    if (!el || kind === 'chat' || kind === 'terminal') return;
    let last = -1;
    const report = () => {
      const height = Math.round(el.getBoundingClientRect().height);
      if (height === last) return;
      last = height;
      tell({ method: 'hearthscale/ui/slot-size', params: { id, height } });
    };
    report();
    const sizes = new ResizeObserver(report);
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [id, kind, tell]);
  const { left, top, right, bottom } = slot.insets;
  return (
    <div className="hs-slot" data-kind={kind} data-slot={id} style={{ left, top, right, bottom }}>
      <div ref={part} className="hs-slot-part">
        {children}
      </div>
    </div>
  );
}

/** A slot the slot layer draws a part of the shell in: every kind but the
 *  tab's web page, which lies under the view. */
type PartSlot = HostSlot & { kind: Exclude<HostSlotKind, 'web'> };

/** The parts the shell draws over one view's slots. */
function SlotLayer({
  tab,
  app,
  slots,
  front,
  tell,
  layer,
}: {
  tab: string;
  app: AppRecord;
  slots: PartSlot[];
  front: boolean;
  tell: (note: HostSlotNotification) => void;
  layer: RefObject<HTMLDivElement | null>;
}) {
  const { asks, workspace, sessions } = useShell();
  const [box, setBox] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = layer.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setBox((b) => (b.width === r.width && b.height === r.height ? b : r));
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [layer]);

  // A conversation the chat or composer of a slot moved to, which the
  // shell shows until the view reports the slot again with another.
  const [bound, setBound] = useState<Record<string, { from: string | null; to: string }>>({});
  const sessionOf = (slot: HostSlot) => {
    const reported = slot.session ?? null;
    const held = bound[slot.id];
    return held && held.from === reported ? held.to : reported;
  };
  const moveTo = (slot: HostSlot, session: string) => {
    setBound((m) => ({ ...m, [slot.id]: { from: slot.session ?? null, to: session } }));
    tell({ method: 'hearthscale/ui/slot-session', params: { id: slot.id, session } });
  };
  // A move ends once the view reports its slot with another conversation,
  // so a later report of the first one shows that one again.
  useEffect(() => {
    setBound((m) => {
      const left = Object.entries(m).filter(([id, held]) => {
        const slot = slots.find((s) => s.id === id);
        return slot === undefined || (slot.session ?? null) === held.from;
      });
      return left.length === Object.keys(m).length ? m : Object.fromEntries(left);
    });
  }, [slots]);

  // When each slot last moved, for the press guard of the cards on it.
  const moves = useRef(new Map<string, { insets: string; at: number }>());
  const movedAt = useMemo(() => {
    const now = Date.now();
    for (const slot of slots) {
      const insets = JSON.stringify(slot.insets);
      if (moves.current.get(slot.id)?.insets !== insets) {
        moves.current.set(slot.id, { insets, at: now });
      }
    }
    return (id: string) => moves.current.get(id)?.at ?? 0;
  }, [slots]);

  /** The conversation a chat or composer slot shows. */
  const chatOf = (slot: HostSlot) =>
    slot.kind === 'chat' || slot.kind === 'composer' ? sessionOf(slot) : null;
  const appOf = useSessionApps(
    slots.flatMap((slot) => {
      const session = chatOf(slot);
      return session ? [session] : [];
    }),
  );
  const drawn = slots.filter((slot) => {
    if (!fits(slot, box)) return false;
    const session = chatOf(slot);
    return session === null || appOf(session) === app.id;
  });
  const shown = drawn.flatMap((slot) => {
    const session = chatOf(slot);
    return session ? [session] : [];
  });
  const shownWords = shown.join(' ');
  const docks = drawn.some((slot) => slot.kind !== 'terminal');
  useEffect(() => {
    asks.reportPage(tab, { app: app.id, sessions: shown, docks });
  }, [tab, app.id, shownWords, docks]);
  useEffect(() => () => asks.reportPage(tab, null), [tab]);

  // The conversation of the page's first chat and its tab's follow each
  // other: the first chat the page draws opens on the tab's conversation,
  // the shell opening one moves the chat, and the person moving the chat
  // in the focused tile moves the tab's crumb.
  const tabRow = workspace.state.tabs[tab];
  const tabSession = tabRow?.kind === 'app' ? tabRow.session : undefined;
  const chatSlot = drawn.find((s) => s.kind === 'chat');
  const chatSession = chatSlot ? sessionOf(chatSlot) : undefined;
  const seen = useRef({ tab: tabSession, chat: chatSession });
  const opened = useRef(false);
  const focused = workspace.current?.id === tab && front;
  useEffect(() => {
    const was = seen.current;
    seen.current = { tab: tabSession, chat: chatSession };
    if (tabSession === undefined || chatSlot === undefined || chatSession === undefined) return;
    const first = !opened.current;
    opened.current = true;
    if (tabSession === chatSession) return;
    if ((first || tabSession !== was.tab) && tabSession !== null) moveTo(chatSlot, tabSession);
    else if (chatSession !== was.chat && focused) workspace.showSession(tab, chatSession);
  }, [tabSession, chatSession]);

  const paged = asks.pagedOf(app.id, tab);
  const pagedOn =
    drawn.find((s) => s.kind === 'cards') ??
    drawn.find((s) => s.kind === 'composer') ??
    drawn.find((s) => s.kind === 'chat');
  const current = workspace.current?.id === tab;
  return (
    <div ref={layer} className="hs-slot-layer">
      {drawn.map((slot) => {
        const extra = slot === pagedOn ? paged : [];
        if (slot.kind === 'cards') {
          return (
            <SlotBox key={slot.id} slot={slot} tell={tell}>
              {asks.dockOf(tab, null, extra, movedAt(slot.id)).dock}
            </SlotBox>
          );
        }
        if (slot.kind === 'terminal') {
          return (
            <SlotBox key={slot.id} slot={slot} tell={tell}>
              <SlotTerminal tab={tab} app={app.id} slot={slot} />
            </SlotBox>
          );
        }
        const session = sessionOf(slot);
        return (
          <SlotBox key={slot.id} slot={slot} tell={tell}>
            <AppChat
              tab={tab}
              app={app}
              session={session}
              {...(slot.project && { project: slot.project })}
              layout={slot.kind}
              current={current}
              onSession={(made) => moveTo(slot, made)}
              onOpenSession={(opened) =>
                appOf(opened) === app.id ? moveTo(slot, opened) : sessions.openSession(opened)
              }
              paged={extra}
              movedAt={movedAt(slot.id)}
            />
          </SlotBox>
        );
      })}
    </div>
  );
}

/** How long a request on a tab's page waits for the page to come up. */
const PAGE_WAIT_MS = 20_000;

/** The least and the most zoom factor of a page. */
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 5;

/** Whether an app's pages may load an address: `http:` or `https:`, on a
 *  host its manifest declares. */
function reaches(app: AppRecord, url: string): boolean {
  try {
    const at = new URL(url);
    if (at.protocol !== 'https:' && at.protocol !== 'http:') return false;
    const port = Number(at.port) || (at.protocol === 'https:' ? 443 : 80);
    return networkCovers(app.manifest.environment?.network ?? [], at.hostname, port);
  } catch {
    return false;
  }
}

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

/** A view surface that fills its tab: one frame over the whole panel, and
 *  over it the parts the shell draws in the view's slots. The view keeps
 *  its saved state under its tab. The tab's web page, once the view or an
 *  agent loads one, lies under the frame and over its slot. */
export function ViewTab({
  tab,
  app,
  surface,
  front,
  history,
}: {
  tab: string;
  app: AppRecord;
  surface: string;
  front: boolean;
  history: (h: PanelHistory | null) => void;
}) {
  const { panels, workspace } = useShell();
  const [slots, setSlots] = useState<HostSlot[]>([]);
  const [address, setAddress] = useState(() => pageAddress(tab));
  const [covered, setCovered] = useState(false);
  const listeners = useRef(new Set<(note: HostSlotNotification) => void>());
  const layer = useRef<HTMLDivElement | null>(null);
  const pageState = useRef<WebPageState>(NO_PAGE);
  const tell = useCallback((note: HostSlotNotification) => {
    for (const send of listeners.current) send(note);
  }, []);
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
      kind: 'panel',
      app: record.id,
      panel: { kind: 'app', title: declared.title, app: { app: record.id, panel: id } },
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
      case 'hearthscale/web/cover':
        setCovered(params.covered === true);
        return {};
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
      case 'hearthscale/web/clear': {
        if (!clicked) throw new Error("a page's data is cleared on a click inside the view");
        const page = await panels.webPages.ready(tab, 0);
        if (!page) throw new Error('the tab has loaded no page');
        await window.hearthscale.webClear(page.getWebContentsId(), {
          cookies: params.cookies === true,
          cache: params.cache === true,
        });
        return {};
      }
      case 'hearthscale/web/downloads':
        await window.hearthscale.webDownloads(record.id, params.ask === true);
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

  const live = useRef({ web, openPageTab });
  live.current = { web, openPageTab };
  // A page's own popup, and a link it opens in a new window, opens a tab
  // of the view's surface.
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
        const mine = note.contents !== null && panels.webPages.tabOf(note.contents) === tab;
        tell({ method: 'hearthscale/web/download', params: { ...note.download, mine } });
      }),
    [tab],
  );

  const host = useMemo<SlotHost>(
    () => ({
      place: (next) => {
        setSlots((held) => (JSON.stringify(held) === JSON.stringify(next) ? held : next));
        tell({ method: 'hearthscale/web/page', params: pageState.current });
      },
      focus: (id) =>
        layer.current
          ?.querySelector<HTMLElement>(`[data-slot="${CSS.escape(id)}"] [contenteditable="true"]`)
          ?.focus(),
      listen: (send) => {
        listeners.current.add(send);
        return () => listeners.current.delete(send);
      },
      web: (method, params, clicked) => live.current.web(method, params, clicked),
    }),
    [],
  );
  const target = useMemo<TabViewTarget>(
    () => ({ app: app.id, view: surface, arguments: {} }),
    [app.id, surface],
  );

  // The pointer's side buttons step the page through its history.
  const paged = address !== null;
  useEffect(() => {
    if (!paged) return;
    const step = (to: 'back' | 'forward') => () =>
      void panels.webPages.ready(tab, 0).then((page) => {
        if (to === 'back' && page?.canGoBack()) page.goBack();
        if (to === 'forward' && page?.canGoForward()) page.goForward();
      });
    history({ back: step('back'), forward: step('forward') });
    return () => history(null);
  }, [paged, tab, history]);

  const webSlot = slots.find((s) => s.kind === 'web') ?? null;
  return (
    <div className="hs-main-view" data-web={paged ? 'true' : undefined}>
      {address !== null && (
        <TabPage
          tab={tab}
          app={app.id}
          address={address}
          slot={webSlot}
          covered={covered}
          onState={(state) => {
            pageState.current = state;
            tell({ method: 'hearthscale/web/page', params: state });
          }}
          onFound={(found) => tell({ method: 'hearthscale/web/found', params: found })}
          onTitle={(title) => workspace.patchPanel(tab, { title })}
        />
      )}
      <ViewFrame
        target={target}
        source={panels.views}
        slots={host}
        widgetState={widgetStateOf(`tab:${tab}`)}
      />
      <SlotLayer
        tab={tab}
        app={app}
        slots={slots.filter((s): s is PartSlot => s.kind !== 'web')}
        front={front}
        tell={tell}
        layer={layer}
      />
    </div>
  );
}
