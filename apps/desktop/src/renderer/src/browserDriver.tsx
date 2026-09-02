/**
 * The agent-driven browser (§7.11): executes the browser app's commands
 * as they arrive on the event stream, against the session's tab, and
 * answers over the app call pipe. A command for the session on screen
 * drives the right panel's own webview in front of the user; a headless
 * open, or a session not on screen, drives an offscreen webview on the
 * same profile, so a check never steals focus. Every result carries the
 * landed URL and whether the profile is signed in to its origin — the
 * measurement the core's per-origin grant holds against.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import type { PlatformEvent } from '@hearthscale/contract';
import { callApp } from './api.ts';
import type { PanelState, PanelTab } from './shell/RightPanel.tsx';

/** Caps on what one command feeds back into the context window. */
const TEXT_CAP = 40_000;
const RESULT_CAP = 20_000;

const NAVIGATE_TIMEOUT_MS = 20_000;

/** What a browser command needs of its target, met by both the panel's
 *  visible `<webview>` and the hidden-window proxy — so the command logic
 *  runs unchanged whichever holds the page. */
export interface Drivable {
  loadURL(url: string): Promise<void>;
  getURL(): string;
  getTitle(): string;
  executeJavaScript(code: string): Promise<unknown>;
  getWebContentsId(): number;
  isLoading(): boolean;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

export type DrivenWebview = HTMLElement & Drivable;

/** A session not on screen, or a `headless` open, drives a hidden window
 *  in the main process on the persistent profile (§7.11) — reliable where
 *  an offscreen guest is not. This proxy makes that window look like a
 *  webview to the command logic; url and title are cached from each op. */
class HeadlessProxy implements Drivable {
  private cachedUrl = 'about:blank';
  private cachedTitle = '';
  private cachedWcId = -1;
  constructor(private readonly sessionId: string) {}
  private absorb(info: { url: string; title: string; wcId: number }): void {
    this.cachedUrl = info.url;
    this.cachedTitle = info.title;
    this.cachedWcId = info.wcId;
  }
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
  isLoading(): boolean {
    return false;
  }
  addEventListener(): void {}
  removeEventListener(): void {}
}

/** Every panel webview announces itself here under its tab id, so a
 *  command for a session on screen finds the element holding the page. */
const views = new Map<string, DrivenWebview>();

export function registerDrivenWebview(key: string, el: DrivenWebview | null): void {
  if (el) views.set(key, el);
  else views.delete(key);
}

/** A registered view that is attached to the DOM and has a guest. */
async function waitForView(key: string, timeoutMs: number): Promise<DrivenWebview | null> {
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

interface PageInfo {
  url: string;
  title: string;
  origin?: string;
  authenticated: boolean;
}

async function pageInfo(el: Drivable): Promise<PageInfo> {
  let url = '';
  let title = '';
  try {
    url = el.getURL();
    title = el.getTitle();
  } catch {
    // A guest torn down mid-command answers with what it had.
  }
  let origin: string | undefined;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') origin = parsed.origin;
  } catch {
    // Not a web page (about:blank, a file view).
  }
  const authenticated = origin
    ? await window.hearthscale.browserAuthenticated(origin).catch(() => false)
    : false;
  return { url, title, ...(origin && { origin }), authenticated };
}

const clip = (text: string, cap: number) =>
  text.length > cap
    ? `${text.slice(0, cap)}\n\n[Truncated: showing ${cap} of ${text.length} characters.]`
    : text;

/** Clicks the first match of a CSS selector, else the first link or
 *  button whose visible text matches. */
function clickScript(selector: string): string {
  return `(() => {
    const want = ${JSON.stringify(selector)};
    let el = null;
    try { el = document.querySelector(want); } catch {}
    if (!el) {
      const text = want.trim().toLowerCase();
      const all = [...document.querySelectorAll('a,button,[role="button"],input[type="submit"],input[type="button"]')];
      const label = (n) => ((n.innerText || n.value || '') + '').trim().toLowerCase();
      el = all.find((n) => label(n) === text) || all.find((n) => label(n).includes(text));
    }
    if (!el) return false;
    el.scrollIntoView({ block: 'center' });
    el.click();
    return true;
  })()`;
}

/** Sets an input's value through the native setter so framework-bound
 *  fields see the change, then optionally submits. */
function typeScript(selector: string, text: string, submit: boolean): string {
  return `(() => {
    let el = null;
    try { el = document.querySelector(${JSON.stringify(selector)}); } catch {}
    if (!el) return false;
    el.focus();
    const proto = Object.getPrototypeOf(el);
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(el, ${JSON.stringify(text)}); else el.value = ${JSON.stringify(text)};
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    if (${submit}) {
      if (el.form && el.form.requestSubmit) el.form.requestSubmit();
      else {
        const key = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true };
        el.dispatchEvent(new KeyboardEvent('keydown', key));
        el.dispatchEvent(new KeyboardEvent('keyup', key));
      }
    }
    return true;
  })()`;
}

interface Command {
  cmdId: string;
  sessionId: string;
  op: string;
  args: Record<string, unknown>;
}

export interface DriverBridge {
  subscribe(fn: (event: PlatformEvent) => void): () => void;
  selectedSession(): string | null;
  getPanel(sessionId: string): PanelState;
  patchPanel(sessionId: string, patch: Partial<PanelState>): void;
}

/** Mounts the command loop and returns the offscreen pool to render. */
export function useBrowserDriver(bridge: DriverBridge): ReactNode {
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

    const patchTab = (sessionId: string, tabId: string, patch: Partial<PanelTab>) => {
      const panel = b().getPanel(sessionId);
      b().patchPanel(sessionId, {
        tabs: panel.tabs.map((t) => (t.id === tabId ? { ...t, ...patch } : t)),
      });
    };

    /** What holds this session's driven page: the panel's visible webview
     *  when the session is on screen and the drive is not headless, else a
     *  hidden window in the main process on the same profile. */
    const target = async (
      sessionId: string,
      binding: { tabId: string; headless: boolean },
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
      return proxy;
    };

    const perform = async (cmd: Command): Promise<Record<string, unknown>> => {
      const { sessionId, op, args } = cmd;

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
                  ? tabs[tabs.length - 1].id
                  : null
                : panel.active,
          });
        }
        return {};
      }

      let binding = driven.current.get(sessionId);
      if (!binding && op === 'open') {
        const headless = args.headless === true;
        const tabId = crypto.randomUUID().slice(0, 8);
        // A headless open never lists a tab or raises the panel; a visible
        // one lists its driven tab, and raises the panel when on screen.
        if (!headless) {
          const panel = b().getPanel(sessionId);
          const visible = b().selectedSession() === sessionId;
          b().patchPanel(sessionId, {
            tabs: [
              ...panel.tabs,
              {
                id: tabId,
                kind: 'browser',
                title: 'Agent tab',
                url: String(args.url),
                driven: true,
              },
            ],
            ...(visible ? { active: tabId, open: true } : {}),
          });
        }
        binding = { tabId, headless };
        driven.current.set(sessionId, binding);
      } else if (!binding) {
        // The user's own open tab is theirs to hand over: asking about a
        // page adopts the tab in front of them (§7.11).
        const panel = b().getPanel(sessionId);
        const adopted =
          panel.tabs.find((t) => t.id === panel.active && t.kind === 'browser' && t.url) ??
          panel.tabs.find((t) => t.kind === 'browser' && t.url);
        if (!adopted) {
          throw new Error('no browser tab is open for this session — call open first');
        }
        patchTab(sessionId, adopted.id, { driven: true });
        binding = { tabId: adopted.id, headless: false };
        driven.current.set(sessionId, binding);
      }

      const el = await target(sessionId, binding);

      if (op === 'open' || op === 'goto') {
        const url = String(args.url);
        if (el.getURL() !== url) {
          await el.loadURL(url).catch(() => {
            // Redirect chains abort the original load; the settle below
            // reads wherever the page landed.
          });
        }
        await settle(el);
      }

      let extra: Record<string, unknown> = {};
      if (op === 'read') {
        const text = (await el.executeJavaScript(
          'document.body ? document.body.innerText : ""',
        )) as string;
        extra = { text: clip(String(text ?? ''), TEXT_CAP) };
      } else if (op === 'click') {
        const hit = await el.executeJavaScript(clickScript(String(args.selector)));
        if (hit !== true) throw new Error(`nothing on the page matches "${String(args.selector)}"`);
        await settle(el, 8_000);
      } else if (op === 'type') {
        const hit = await el.executeJavaScript(
          typeScript(String(args.selector), String(args.text), args.submit === true),
        );
        if (hit !== true) throw new Error(`no input matches "${String(args.selector)}"`);
        if (args.submit === true) await settle(el, 8_000);
      } else if (op === 'evaluate') {
        const wrapped = `(async () => {
          const v = await (${String(args.js)});
          try { return JSON.stringify(v) ?? 'undefined'; } catch { return String(v); }
        })()`;
        const result = await el.executeJavaScript(wrapped);
        extra = { result: clip(String(result ?? 'undefined'), RESULT_CAP) };
      } else if (op === 'screenshot') {
        const dataBase64 = await window.hearthscale.browserCapture(el.getWebContentsId());
        if (!dataBase64) throw new Error('the page could not be captured');
        extra = { dataBase64 };
      } else if (op !== 'open' && op !== 'goto') {
        throw new Error(`unknown browser command "${op}"`);
      }

      const info = await pageInfo(el);
      patchTab(sessionId, binding.tabId, {
        ...(info.url && info.url !== 'about:blank' && { url: info.url }),
        ...(info.title && { title: info.title }),
      });
      return { ...info, ...extra };
    };

    return b().subscribe((event) => {
      if (event.type !== 'app/event' || event.app !== 'browser') return;
      if (event.name !== 'app:browser/command') return;
      const cmd = event.data as Command;
      if (!cmd || typeof cmd.cmdId !== 'string' || typeof cmd.sessionId !== 'string') return;
      void perform(cmd)
        .then(
          (body) => callApp('browser', 'result', { cmdId: cmd.cmdId, ...body }),
          (e: unknown) =>
            callApp('browser', 'result', {
              cmdId: cmd.cmdId,
              error: e instanceof Error ? e.message : String(e),
            }),
        )
        .catch(() => {
          // The backend times the command out and reports for us.
        });
    });
  }, []);

  // The offscreen drive lives in the main process now, so the driver
  // renders nothing; the panel owns every on-screen webview.
  return null;
}
