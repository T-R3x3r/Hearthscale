/**
 * The executor of surface commands: the window runs each command the
 * daemon sends it against the session's tab and answers once. Every
 * browser tab has one live page in the window's page layer, so a command
 * drives the page the person sees, whether its conversation is on screen
 * or not, and what the person does in the page is what the agent reads.
 * A tab the agent opens stays out of the panel, muted, until `show` lists
 * it.
 * Only what needs the page is a command; every piece of page logic is a
 * script the app sends.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlatformEvent, SurfaceCommand, SurfaceResult } from '@hearthscale/contract';
import {
  newTabId,
  type BrowserPage,
  type PageHost,
  type PanelChange,
  type PanelState,
  type PanelTab,
} from '@hearthscale/ui';
import { client } from '../platform.ts';

/** Cap on what one script result feeds back into the context window. */
const RESULT_CAP = 20_000;
const NAVIGATE_TIMEOUT_MS = 20_000;
/** How long a script that may trigger a navigation waits for it. */
const ACTION_SETTLE_MS = 8_000;
/** How long a command waits for its tab's page to come up. */
const PAGE_WAIT_MS = 20_000;

/** Waits until the page stops loading, bounded; a page that never
 *  settles is still readable as far as it got. */
function settle(page: BrowserPage, timeoutMs = NAVIGATE_TIMEOUT_MS): Promise<void> {
  return new Promise((resolve) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      page.removeEventListener('did-stop-loading', finish);
      clearTimeout(timer);
      setTimeout(resolve, 150);
    };
    const timer = setTimeout(finish, timeoutMs);
    page.addEventListener('did-stop-loading', finish);
    if (!page.isLoading()) finish();
  });
}

const clip = (text: string, cap: number) =>
  text.length > cap
    ? `${text.slice(0, cap)}\n\n[Truncated: showing ${cap} of ${text.length} characters.]`
    : text;

interface ExecutorBridge {
  subscribe(fn: (event: PlatformEvent) => void): () => void;
  pages: PageHost;
  getPanel(sessionId: string): PanelState;
  patchPanel(sessionId: string, change: PanelChange): void;
}

/** Mounts the command loop for the window's lifetime. Answers the tabs
 *  the agent opened that no panel lists, whose pages the layer holds, and
 *  the way to let a session's tab go when its conversation leaves the
 *  window. */
export function useSurfaceExecutor(bridge: ExecutorBridge): {
  hiddenTabs: string[];
  forget: (sessionId: string) => void;
} {
  const [hiddenTabs, setHiddenTabs] = useState<string[]>([]);
  const bridgeRef = useRef(bridge);
  bridgeRef.current = bridge;
  const forgetRef = useRef<(sessionId: string) => void>(() => {});
  const forgetSession = useCallback((sessionId: string) => forgetRef.current(sessionId), []);

  useEffect(() => {
    const b = () => bridgeRef.current;
    /** The tab each session's commands drive. */
    const driven = new Map<string, string>();
    /** The tabs of `driven` that no panel lists. */
    const hidden = new Set<string>();
    /** The pages each session's running turn keeps awake, by their
     *  webContents id. */
    const awake = new Map<string, Set<number>>();
    const publish = () => setHiddenTabs([...hidden]);

    const patchTab = (sessionId: string, tabId: string, patch: Partial<PanelTab>) =>
      b().patchPanel(sessionId, (panel) => ({
        tabs: panel.tabs.map((t) => (t.id === tabId ? { ...t, ...patch } : t)),
      }));

    /** A page runs at full speed and draws while out of sight from the
     *  session's first command in a turn until the turn ends. */
    const wake = async (sessionId: string, page: BrowserPage) => {
      const id = page.getWebContentsId();
      const held = awake.get(sessionId) ?? new Set<number>();
      awake.set(sessionId, held);
      if (held.has(id)) return;
      held.add(id);
      await window.hearthscale.browserAwake(id, true);
    };
    const rest = (sessionId: string) => {
      for (const id of awake.get(sessionId) ?? []) void window.hearthscale.browserAwake(id, false);
      awake.delete(sessionId);
    };
    const forget = (sessionId: string) => {
      const tab = driven.get(sessionId);
      driven.delete(sessionId);
      awake.delete(sessionId);
      if (tab !== undefined && hidden.delete(tab)) publish();
    };
    forgetRef.current = forget;

    const perform = async (cmd: SurfaceCommand): Promise<Omit<SurfaceResult, 'id'>> => {
      const { session: sessionId, op, args } = cmd;
      const url = String(args.url ?? '');
      if (op === 'navigate' && !/^https?:\/\//i.test(url)) {
        throw new Error(`"${url}" is not an http(s) address`);
      }

      let tab = driven.get(sessionId);
      // A tab the person closed ended with its page: the session goes on
      // as if it never had one.
      if (
        tab !== undefined &&
        !hidden.has(tab) &&
        !b()
          .getPanel(sessionId)
          .tabs.some((t) => t.id === tab)
      ) {
        driven.delete(sessionId);
        tab = undefined;
      }

      if (op === 'close') {
        if (tab === undefined) return {};
        const closing = tab;
        driven.delete(sessionId);
        if (hidden.delete(closing)) publish();
        else {
          b().patchPanel(sessionId, (panel) => {
            const tabs = panel.tabs.filter((t) => t.id !== closing);
            return {
              tabs,
              active: panel.active === closing ? (tabs.at(-1)?.id ?? null) : panel.active,
            };
          });
        }
        return {};
      }

      if (tab === undefined) {
        if (op === 'navigate') {
          // The agent browses quietly: its new tab stays out of the panel
          // until the person asks to see it.
          tab = newTabId();
          hidden.add(tab);
          publish();
        } else {
          // The person's own open tab is theirs to hand over: asking about
          // a page adopts the tab in front of them.
          const panel = b().getPanel(sessionId);
          const adopted =
            panel.tabs.find((t) => t.id === panel.active && t.kind === 'browser' && t.url) ??
            panel.tabs.find((t) => t.kind === 'browser' && t.url);
          if (!adopted) throw new Error('no browser tab is open for this session; navigate first');
          tab = adopted.id;
          patchTab(sessionId, tab, { driven: true });
        }
        driven.set(sessionId, tab);
      }

      const page = await b().pages.ready(tab, PAGE_WAIT_MS);
      if (!page) throw new Error("the tab's page did not open");
      try {
        await wake(sessionId, page);

        if (op === 'show' && hidden.has(tab)) {
          // The panel lists the page as it stands; the layer holds the
          // same page through the move, so nothing loads again.
          const listing: PanelTab = {
            id: tab,
            kind: 'browser',
            title: page.getTitle() || 'Agent tab',
            url: page.getURL(),
            driven: true,
          };
          b().patchPanel(sessionId, (panel) => ({ tabs: [...panel.tabs, listing] }));
          hidden.delete(tab);
          publish();
        }
        const shown = !hidden.has(tab);
        // A page no panel lists stays silent: the person could not find
        // where its sound comes from.
        page.setAudioMuted(!shown);
        if (shown && (op === 'show' || op === 'navigate')) {
          b().patchPanel(sessionId, { open: true, active: tab });
        }

        let extra: Pick<SurfaceResult, 'result' | 'asset'> = {};
        if (op === 'navigate') {
          if (page.getURL() !== url) {
            await page.loadURL(url).catch(() => {
              // Redirect chains abort the original load; the settle below
              // reads wherever the page landed.
            });
          }
          await settle(page);
        } else if (op === 'evaluate') {
          const wrapped = `(async () => {
            const v = await (${String(args.js)});
            try { return JSON.stringify(v) ?? 'undefined'; } catch { return String(v); }
          })()`;
          const result = await page.executeJavaScript(wrapped, true);
          // A script that may navigate (a click, a submit) asks to settle,
          // and its result then describes the page it left, not the one it
          // landed on; the app reads that afresh.
          if (args.settle === true) await settle(page, ACTION_SETTLE_MS);
          extra = { result: clip(String(result ?? 'undefined'), RESULT_CAP) };
        } else if (op === 'screenshot') {
          const dataBase64 = await window.hearthscale.browserCapture(page.getWebContentsId());
          if (!dataBase64) throw new Error('the page could not be captured');
          const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
          const asset = await client.assets.upload(sessionId, 'screenshot.png', 'image/png', bytes);
          extra = { asset: asset.id };
        }
        return { url: page.getURL(), title: page.getTitle(), ...extra, shown };
      } catch (e) {
        if (!page.isConnected) throw new Error('the tab was closed while the command ran');
        throw e;
      }
    };

    return b().subscribe((event) => {
      if (event.type === 'surface.command') {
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
      } else if (event.type === 'entry' && event.entry.type === 'turn.finished') {
        rest(event.entry.session);
      } else if (event.type === 'resync') {
        // A turn's end may be among the events the window missed; a turn
        // that still runs wakes its pages again with its next command.
        for (const sessionId of [...awake.keys()]) rest(sessionId);
      } else if (event.type === 'session.deleted') {
        forget(event.id);
      }
    });
  }, []);

  return { hiddenTabs, forget: forgetSession };
}
