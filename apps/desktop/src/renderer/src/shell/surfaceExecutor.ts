/**
 * The executor of surface commands: the window runs each command the
 * daemon sends it against the session's tab and answers once. A session
 * on screen with its tab in the panel drives the panel's own webview; a
 * tab the person has not asked to see drives a hidden window in the main
 * process on the same profile, so nothing steals focus. A shown tab whose
 * session is off screen is driven through a hidden window, which is
 * brought to the tab's address before each command that reads the page.
 * Only what needs the page is a command; every piece of page logic is a
 * script the app sends.
 */
import { useEffect, useRef } from 'react';
import type { PlatformEvent, SurfaceCommand, SurfaceResult } from '@hearthscale/contract';
import type { DrivableWebview, PanelChange, PanelState, PanelTab } from '@hearthscale/ui';
import { client } from '../platform.ts';

/** Cap on what one script result feeds back into the context window. */
const RESULT_CAP = 20_000;
const NAVIGATE_TIMEOUT_MS = 20_000;
/** How long a script that may trigger a navigation waits for it. */
const ACTION_SETTLE_MS = 8_000;

/** The hidden window of one session, driven over IPC; url and title are
 *  cached from each op. */
class HeadlessProxy {
  private cachedUrl = 'about:blank';
  private cachedTitle = '';
  private cachedWcId = -1;
  constructor(private readonly sessionId: string) {}
  private absorb(info: { url: string; title: string; wcId: number }): void {
    this.cachedUrl = info.url;
    this.cachedTitle = info.title;
    this.cachedWcId = info.wcId;
  }
  /** The main process loads the address unless its live window already
   *  shows it, and makes a window when none is live. */
  async loadURL(url: string): Promise<void> {
    this.absorb(await window.hearthscale.hbNavigate(this.sessionId, url));
  }
  getURL(): string {
    return this.cachedUrl;
  }
  getTitle(): string {
    return this.cachedTitle;
  }
  async executeJavaScript(code: string): Promise<unknown> {
    const out = await window.hearthscale.hbExec(this.sessionId, code);
    this.absorb(out);
    return out.result;
  }
  getWebContentsId(): number {
    return this.cachedWcId;
  }
  /** Waits in the main process until the hidden window's page stops
   *  loading, bounded. */
  async settle(timeoutMs: number): Promise<void> {
    this.absorb(await window.hearthscale.hbSettle(this.sessionId, timeoutMs));
  }
}

/** What a command drives: the panel's visible webview, or the hidden
 *  window's proxy. */
type Drivable = DrivableWebview | HeadlessProxy;

/** Every panel webview announces itself here under its tab id, so a
 *  command for a session on screen finds the element holding the page. */
const views = new Map<string, DrivableWebview>();

export function registerWebview(tab: string, element: DrivableWebview | null): void {
  if (element) views.set(tab, element);
  else views.delete(tab);
}

/** A registered view that is attached to the DOM and has a guest. */
async function waitForView(key: string, timeoutMs: number): Promise<DrivableWebview | null> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const el = views.get(key);
    if (el) {
      try {
        el.getWebContentsId();
        return el;
      } catch {
        // Mounted but the guest is not up yet.
      }
    }
    if (Date.now() > until) return null;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/** Waits until the page stops loading, bounded; a page that never
 *  settles is still readable as far as it got. */
function settle(el: Drivable, timeoutMs = NAVIGATE_TIMEOUT_MS): Promise<void> {
  if (el instanceof HeadlessProxy) return el.settle(timeoutMs);
  return new Promise((resolve) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      el.removeEventListener('did-stop-loading', finish);
      clearTimeout(timer);
      setTimeout(resolve, 150);
    };
    const timer = setTimeout(finish, timeoutMs);
    el.addEventListener('did-stop-loading', finish);
    try {
      if (!el.isLoading()) finish();
    } catch {
      // The guest is still attaching; the event will land.
    }
  });
}

function pageInfo(el: Drivable): Pick<SurfaceResult, 'url' | 'title'> {
  let url = '';
  let title = '';
  try {
    url = el.getURL();
    title = el.getTitle();
  } catch {
    // A guest torn down mid-command answers with what it had.
  }
  return { url, title };
}

const clip = (text: string, cap: number) =>
  text.length > cap
    ? `${text.slice(0, cap)}\n\n[Truncated: showing ${cap} of ${text.length} characters.]`
    : text;

interface ExecutorBridge {
  subscribe(fn: (event: PlatformEvent) => void): () => void;
  selectedSession(): string | null;
  getPanel(sessionId: string): PanelState;
  patchPanel(sessionId: string, change: PanelChange): void;
}

/** Mounts the command loop for the window's lifetime. */
export function useSurfaceExecutor(bridge: ExecutorBridge): void {
  const driven = useRef(new Map<string, { tabId: string; headless: boolean }>());
  const proxies = useRef(new Map<string, HeadlessProxy>());
  const bridgeRef = useRef(bridge);
  bridgeRef.current = bridge;

  useEffect(() => {
    const b = () => bridgeRef.current;

    const dropProxy = (sessionId: string): void => {
      if (!proxies.current.has(sessionId)) return;
      proxies.current.delete(sessionId);
      void window.hearthscale.hbClose(sessionId);
    };

    const patchTab = (sessionId: string, tabId: string, patch: Partial<PanelTab>) =>
      b().patchPanel(sessionId, (panel) => ({
        tabs: panel.tabs.map((t) => (t.id === tabId ? { ...t, ...patch } : t)),
      }));

    /** What holds this session's driven page: the panel's visible webview
     *  when the session is on screen and the tab is shown, else the
     *  hidden window in the main process on the same profile. For a shown
     *  tab, a command that reads the page first brings the hidden window
     *  to the tab's address, which the person may have moved. */
    const target = async (
      sessionId: string,
      binding: { tabId: string; headless: boolean },
      readsPage: boolean,
    ): Promise<Drivable> => {
      const visible = !binding.headless && b().selectedSession() === sessionId;
      if (visible) {
        const el = await waitForView(binding.tabId, 3_000);
        if (el) {
          // The page is on screen now; the hidden twin retires.
          dropProxy(sessionId);
          return el;
        }
      }
      let proxy = proxies.current.get(sessionId);
      if (!proxy) {
        proxy = new HeadlessProxy(sessionId);
        proxies.current.set(sessionId, proxy);
      }
      if (readsPage && !binding.headless) {
        const shown = b()
          .getPanel(sessionId)
          .tabs.find((t) => t.id === binding.tabId)?.url;
        if (shown) await proxy.loadURL(shown);
      }
      return proxy;
    };

    const perform = async (cmd: SurfaceCommand): Promise<Omit<SurfaceResult, 'id'>> => {
      const { session: sessionId, op, args } = cmd;

      if (op === 'close') {
        const binding = driven.current.get(sessionId);
        driven.current.delete(sessionId);
        dropProxy(sessionId);
        if (binding && !binding.headless) {
          const panel = b().getPanel(sessionId);
          const tabs = panel.tabs.filter((t) => t.id !== binding.tabId);
          b().patchPanel(sessionId, {
            tabs,
            active:
              panel.active === binding.tabId
                ? tabs.length
                  ? tabs[tabs.length - 1]!.id
                  : null
                : panel.active,
          });
        }
        return {};
      }

      let binding = driven.current.get(sessionId);
      if (!binding && op === 'navigate') {
        // The agent browses quietly: a new tab is hidden, in the main
        // process's window, until the person asks to see it.
        binding = { tabId: crypto.randomUUID().slice(0, 8), headless: true };
        driven.current.set(sessionId, binding);
      } else if (!binding) {
        // The person's own open tab is theirs to hand over: asking about
        // a page adopts the tab in front of them.
        const panel = b().getPanel(sessionId);
        const adopted =
          panel.tabs.find((t) => t.id === panel.active && t.kind === 'browser' && t.url) ??
          panel.tabs.find((t) => t.kind === 'browser' && t.url);
        if (!adopted) throw new Error('no browser tab is open for this session; navigate first');
        patchTab(sessionId, adopted.id, { driven: true });
        binding = { tabId: adopted.id, headless: false };
        driven.current.set(sessionId, binding);
      }

      const tabId = binding.tabId;
      // A shown tab the person closed leaves the session browsing hidden,
      // until `show` lists its tab again.
      const listed = b()
        .getPanel(sessionId)
        .tabs.some((t) => t.id === tabId);
      if (!listed) binding.headless = true;

      // Asking to see the page lists a hidden tab as the session's driven
      // tab. From then on it is a visible tab: the session's panel opens
      // with it in front, through the navigations that follow.
      if (binding.headless && op === 'show') {
        binding.headless = false;
        const panel = b().getPanel(sessionId);
        const hidden = proxies.current.get(sessionId);
        b().patchPanel(sessionId, {
          tabs: [
            ...panel.tabs,
            {
              id: tabId,
              kind: 'browser',
              title: hidden?.getTitle() || 'Agent tab',
              url: hidden?.getURL() ?? 'about:blank',
              driven: true,
            },
          ],
        });
      }
      if ((op === 'show' || op === 'navigate') && !binding.headless) {
        b().patchPanel(sessionId, { open: true, active: tabId });
      }

      const el = await target(sessionId, binding, op === 'evaluate' || op === 'screenshot');

      if (op === 'navigate') {
        const url = String(args.url ?? '');
        if (!/^https?:\/\//i.test(url)) throw new Error(`"${url}" is not an http(s) address`);
        if (el instanceof HeadlessProxy || el.getURL() !== url) {
          await el.loadURL(url).catch(() => {
            // Redirect chains abort the original load; the settle below
            // reads wherever the page landed.
          });
        }
        await settle(el);
      } else if (op === 'show') {
        if (el instanceof HeadlessProxy) {
          // Off screen, the panel's tab is the page the person comes
          // back to.
          const tab = b()
            .getPanel(sessionId)
            .tabs.find((t) => t.id === tabId);
          return { url: tab?.url ?? '', title: tab?.title ?? '' };
        }
        // A tab just moved from the hidden window into the panel loads
        // its page there first.
        await settle(el);
      }

      let extra: Pick<SurfaceResult, 'result' | 'asset'> = {};
      if (op === 'evaluate') {
        const wrapped = `(async () => {
          const v = await (${String(args.js)});
          try { return JSON.stringify(v) ?? 'undefined'; } catch { return String(v); }
        })()`;
        const result = await el.executeJavaScript(wrapped);
        // A script that may navigate (a click, a submit) asks to settle,
        // and its result then describes the page it left, not the one it
        // landed on; the app reads that afresh.
        if (args.settle === true) await settle(el, ACTION_SETTLE_MS);
        extra = { result: clip(String(result ?? 'undefined'), RESULT_CAP) };
      } else if (op === 'screenshot') {
        const dataBase64 = await window.hearthscale.browserCapture(el.getWebContentsId());
        if (!dataBase64) throw new Error('the page could not be captured');
        const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
        const asset = await client.assets.upload(sessionId, 'screenshot.png', 'image/png', bytes);
        extra = { asset: asset.id };
      }

      const info = pageInfo(el);
      patchTab(sessionId, tabId, {
        ...(info.url && info.url !== 'about:blank' && { url: info.url }),
        ...(info.title && { title: info.title }),
      });
      return { ...info, ...extra };
    };

    return b().subscribe((event) => {
      if (event.type !== 'surface.command') return;
      const cmd = event.command;
      void perform(cmd)
        .then(
          (body) => client.answerCommand(cmd.id, body),
          (e: unknown) =>
            client.answerCommand(cmd.id, { error: e instanceof Error ? e.message : String(e) }),
        )
        .catch(() => {
          // The daemon times the command out and reports for us.
        });
    });
  }, []);
}
