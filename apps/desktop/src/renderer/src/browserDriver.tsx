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
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PlatformEvent } from '@hearthscale/contract';
import { callApp } from './api.ts';
import type { PanelState, PanelTab } from './shell/RightPanel.tsx';

/** Caps on what one command feeds back into the context window. */
const TEXT_CAP = 40_000;
const RESULT_CAP = 20_000;

const NAVIGATE_TIMEOUT_MS = 20_000;

export interface DrivenWebview extends HTMLElement {
  loadURL(url: string): Promise<void>;
  getURL(): string;
  getTitle(): string;
  executeJavaScript(code: string): Promise<unknown>;
  getWebContentsId(): number;
  isLoading(): boolean;
}

/** Every browser webview announces itself here — the panel's tabs under
 *  their tab id, the offscreen pool under `pool:<sessionId>` — so a
 *  command finds whichever element currently holds the page. */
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
function settle(el: DrivenWebview, timeoutMs = NAVIGATE_TIMEOUT_MS): Promise<void> {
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

async function pageInfo(el: DrivenWebview): Promise<PageInfo> {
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
  const [pool, setPool] = useState<{ key: string; src: string }[]>([]);
  const driven = useRef(new Map<string, { tabId: string; headless: boolean }>());
  const bridgeRef = useRef(bridge);
  bridgeRef.current = bridge;
  const poolRef = useRef(pool);
  poolRef.current = pool;

  useEffect(() => {
    const b = () => bridgeRef.current;

    const patchTab = (sessionId: string, tabId: string, patch: Partial<PanelTab>) => {
      const panel = b().getPanel(sessionId);
      b().patchPanel(sessionId, {
        tabs: panel.tabs.map((t) => (t.id === tabId ? { ...t, ...patch } : t)),
      });
    };

    const tabUrl = (sessionId: string, tabId: string): string | undefined =>
      b()
        .getPanel(sessionId)
        .tabs.find((t) => t.id === tabId)?.url;

    /** The webview holding this session's driven page: the panel's own
     *  when the session is on screen and the drive is visible, else an
     *  offscreen pool view created on demand. */
    const target = async (
      sessionId: string,
      binding: { tabId: string; headless: boolean },
      url: string | undefined,
    ): Promise<DrivenWebview> => {
      const visible = !binding.headless && b().selectedSession() === sessionId;
      if (visible) {
        const el = await waitForView(binding.tabId, 3_000);
        if (el) {
          // The visible view took over; the offscreen twin retires.
          setPool((prev) => prev.filter((p) => p.key !== `pool:${sessionId}`));
          return el;
        }
      }
      const key = `pool:${sessionId}`;
      if (!views.get(key) && !poolRef.current.some((p) => p.key === key)) {
        if (!url) throw new Error('the tab has no page yet — call open first');
        setPool((prev) => [...prev, { key, src: url }]);
      }
      const el = await waitForView(key, 10_000);
      if (!el) throw new Error('no webview came up to run the command');
      await settle(el);
      return el;
    };

    const perform = async (cmd: Command): Promise<Record<string, unknown>> => {
      const { sessionId, op, args } = cmd;

      if (op === 'close') {
        const binding = driven.current.get(sessionId);
        driven.current.delete(sessionId);
        setPool((prev) => prev.filter((p) => p.key !== `pool:${sessionId}`));
        if (binding) {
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
        const panel = b().getPanel(sessionId);
        const tabId = crypto.randomUUID().slice(0, 8);
        const visible = !headless && b().selectedSession() === sessionId;
        b().patchPanel(sessionId, {
          tabs: [
            ...panel.tabs,
            { id: tabId, kind: 'browser', title: 'Agent tab', url: String(args.url), driven: true },
          ],
          ...(visible ? { active: tabId, open: true } : {}),
        });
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

      const el = await target(sessionId, binding, tabUrl(sessionId, binding.tabId));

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

  return (
    <div
      aria-hidden
      style={{
        position: 'fixed',
        left: -10_000,
        top: 0,
        width: 1280,
        height: 800,
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
    >
      {pool.map((p) => (
        <webview
          key={p.key}
          src={p.src}
          ref={(el) => registerDrivenWebview(p.key, el as DrivenWebview | null)}
          style={{ width: 1280, height: 800 }}
        />
      ))}
    </div>
  );
}
