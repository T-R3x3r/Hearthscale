/**
 * The executor of surface commands: the window runs each command the
 * daemon sends it against the session's tab and answers once. A command
 * drives the web page of the app's first surface placed in a tab or the
 * rail. For a `web` surface that is the surface's page: the session's tab
 * of it, else one open in the workspace, else one opened beside the
 * conversation. For a view surface it is the page of one of the view's
 * tabs: the session's tab, else, for a command that only reads, the tab in
 * front of the person, so what the person does in the page is what the
 * agent reads. A tab the agent opens for a navigation stays out of the
 * workspace, muted, until `show` lists it beside the conversation with the
 * same page. A tab a running turn drives stays loaded until the turn
 * ends; out of the turn, a tab out of sight goes the way of every tab the
 * lifecycle discards, and a command that needs its page loads it again.
 * Only what needs the page is a command; every piece of page logic is a
 * script the app sends.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlatformEvent, SurfaceCommand, SurfaceResult } from '@hearthscale/contract';
import { client } from '../platform.ts';
import { keepPageAddress, type BrowserPage, type WebPages } from './web.tsx';
import { newTabId } from './workspace/model.ts';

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

/** A tab of a view surface the agent opened, which the workspace does not
 *  list until `show`; the window keeps its surface unseen. */
export interface HiddenTab {
  tab: string;
  app: string;
  surface: string;
  title: string;
}

/** The surface an app's commands drive. */
export interface PageSurface {
  id: string;
  kind: 'web' | 'view';
  title: string;
}

interface ExecutorBridge {
  subscribe(fn: (event: PlatformEvent) => void): () => void;
  /** The pages of the window's tabs. */
  webPages: WebPages;
  /** Whether the workspace lists a tab. */
  listed(tab: string): boolean;
  /** The surface an app's commands drive; null for an app with none. */
  pageSurface(app: string): PageSurface | null;
  /** Whether an app's pages may load an address. */
  reaches(app: string, url: string): boolean;
  /** A tab that shows a surface of an app, one in front of a tile first;
   *  with `paged`, only a tab whose page has loaded an address. */
  shownTab(app: string, surface: string, paged: boolean): string | null;
  /** Marks a tab as one an agent's commands drive. */
  drive(tab: string): void;
  closeTab(tab: string): void;
  /** Lists an agent's tab beside the session's conversation, under the id
   *  its surface was loaded with. */
  list(sessionId: string, hidden: HiddenTab): void;
  /** Brings a listed tab to the front of its tile; the focus stays. */
  front(tab: string): void;
  /** Opens an app's web surface beside the session's conversation;
   *  answers why the window cannot, or null. */
  openWeb(app: string, surface: string, session: string): string | null;
}

/** Mounts the command loop for the window's lifetime. Answers the tabs
 *  the agent opened that the workspace does not list, the tabs a running
 *  turn drives, which the lifecycle keeps loaded, and the way to let a
 *  session's tab go when its conversation leaves the window. */
export function useSurfaceExecutor(bridge: ExecutorBridge): {
  hiddenTabs: HiddenTab[];
  drivenTabs: string[];
  forget: (sessionId: string) => void;
} {
  const [hiddenTabs, setHiddenTabs] = useState<HiddenTab[]>([]);
  const [drivenTabs, setDrivenTabs] = useState<string[]>([]);
  const bridgeRef = useRef(bridge);
  bridgeRef.current = bridge;
  const forgetRef = useRef<(sessionId: string) => void>(() => {});
  const forgetSession = useCallback((sessionId: string) => forgetRef.current(sessionId), []);

  useEffect(() => {
    const b = () => bridgeRef.current;
    /** The tab each session's commands drive. */
    const driven = new Map<string, string>();
    /** The tabs of `driven` that the workspace does not list. */
    const hidden = new Map<string, HiddenTab>();
    /** The tab and the pages each session's running turn keeps awake. */
    const awake = new Map<string, { tab: string; pages: Set<BrowserPage> }>();
    const publish = () => setHiddenTabs([...hidden.values()]);
    const publishAwake = () => setDrivenTabs([...awake.values()].map((held) => held.tab));

    /** The session's running turn drives a tab: the lifecycle keeps it
     *  loaded, or loads it again, until the turn ends. */
    const hold = (sessionId: string, tab: string) => {
      const held = awake.get(sessionId);
      if (held?.tab === tab) return;
      awake.set(sessionId, { tab, pages: held?.pages ?? new Set() });
      publishAwake();
    };
    /** A page runs at full speed and draws while out of sight from the
     *  session's first command in a turn until the turn ends (`data-awake`). */
    const wake = async (sessionId: string, page: BrowserPage) => {
      const held = awake.get(sessionId);
      if (!held || held.pages.has(page)) return;
      held.pages.add(page);
      page.dataset.awake = 'true';
      await window.hearthscale.browserAwake(page.getWebContentsId(), true);
    };
    const rest = (sessionId: string) => {
      const held = awake.get(sessionId);
      if (!held) return;
      for (const page of held.pages) {
        delete page.dataset.awake;
        if (page.isConnected) void window.hearthscale.browserAwake(page.getWebContentsId(), false);
      }
      awake.delete(sessionId);
      publishAwake();
    };
    const forget = (sessionId: string) => {
      rest(sessionId);
      const tab = driven.get(sessionId);
      driven.delete(sessionId);
      if (tab !== undefined && hidden.delete(tab)) publish();
    };
    forgetRef.current = forget;

    const perform = async (cmd: SurfaceCommand): Promise<Omit<SurfaceResult, 'id'>> => {
      const url = String(cmd.args.url ?? '');
      if (cmd.op === 'navigate' && !/^https?:\/\//i.test(url)) {
        throw new Error(`"${url}" is not an http(s) address`);
      }
      if (cmd.op === 'navigate' && !b().reaches(cmd.app, url)) {
        throw new Error(`the app does not declare the host of "${url}" in its network`);
      }
      const surface = b().pageSurface(cmd.app);
      if (!surface) throw new Error('the app places no surface with a web page in a tab');
      return surface.kind === 'web' ? performWeb(cmd, surface) : performTab(cmd, surface);
    };

    /** A command on the page of the session's tab of a view surface. */
    const performTab = async (
      cmd: SurfaceCommand,
      surface: PageSurface,
    ): Promise<Omit<SurfaceResult, 'id'>> => {
      const { session: sessionId, op, app } = cmd;
      let tab = driven.get(sessionId);
      // A tab the person closed ended with its page: the session goes on
      // as if it never had one.
      if (tab !== undefined && !hidden.has(tab) && !b().listed(tab)) {
        driven.delete(sessionId);
        tab = undefined;
      }

      if (op === 'close') {
        if (tab === undefined) return {};
        const closing = tab;
        driven.delete(sessionId);
        if (hidden.delete(closing)) publish();
        else b().closeTab(closing);
        return {};
      }

      if (tab === undefined) {
        if (op === 'navigate') {
          // The agent browses quietly: its new tab stays out of the
          // workspace until the person asks to see it.
          tab = newTabId();
          keepPageAddress(tab, 'about:blank');
          hidden.set(tab, { tab, app, surface: surface.id, title: surface.title });
          publish();
        } else {
          // The person's own open tab is theirs to hand over: asking about
          // a page adopts the tab in front of them.
          const adopted = b().shownTab(app, surface.id, true);
          if (!adopted) throw new Error('no browser tab is open for this session; navigate first');
          tab = adopted;
          b().drive(tab);
        }
        driven.set(sessionId, tab);
      }

      hold(sessionId, tab);
      const page = await b().webPages.ready(tab, PAGE_WAIT_MS);
      if (!page) throw new Error("the tab's page did not open");
      try {
        await wake(sessionId, page);
        const listing = hidden.get(tab);
        if (op === 'show' && listing) {
          // The workspace lists the tab as it stands; its surface stays
          // where the window keeps it, so nothing loads again.
          b().list(sessionId, { ...listing, title: page.getTitle() || listing.title });
          hidden.delete(tab);
          publish();
        }
        const shown = !hidden.has(tab);
        // A page the workspace does not list stays silent: the person
        // could not find where its sound comes from.
        page.setAudioMuted(!shown);
        if (shown && (op === 'show' || op === 'navigate')) b().front(tab);
        return { ...(await act(page, cmd)), shown };
      } catch (e) {
        if (!page.isConnected) throw new Error('the tab was closed while the command ran');
        throw e;
      }
    };

    /** A command of an app that declares a web surface, on the session's
     *  tab of it: one already in the workspace, else one opened beside the
     *  conversation. A tab whose page was discarded comes to the front, so
     *  its page loads again. */
    const performWeb = async (
      cmd: SurfaceCommand,
      surface: PageSurface,
    ): Promise<Omit<SurfaceResult, 'id'>> => {
      const { session: sessionId, op, app } = cmd;
      let tab = driven.get(sessionId);
      if (tab !== undefined && !b().listed(tab)) {
        driven.delete(sessionId);
        tab = undefined;
      }
      if (op === 'close') {
        if (tab !== undefined) {
          driven.delete(sessionId);
          b().closeTab(tab);
        }
        return {};
      }
      if (tab === undefined) {
        tab = b().shownTab(app, surface.id, false) ?? undefined;
        if (tab === undefined) {
          const refused = b().openWeb(app, surface.id, sessionId);
          if (refused) throw new Error(refused);
          const end = Date.now() + PAGE_WAIT_MS;
          while ((tab = b().shownTab(app, surface.id, false) ?? undefined) === undefined) {
            if (Date.now() > end) throw new Error('the surface did not open');
            await new Promise((r) => setTimeout(r, 50));
          }
        }
        driven.set(sessionId, tab);
      }
      hold(sessionId, tab);
      let page = await b().webPages.ready(tab, 0);
      if (!page) {
        b().front(tab);
        page = await b().webPages.ready(tab, PAGE_WAIT_MS);
      }
      if (!page) throw new Error("the surface's page did not open");
      try {
        await wake(sessionId, page);
        if (op === 'show') b().front(tab);
        return { ...(await act(page, cmd)), shown: true };
      } catch (e) {
        if (!page.isConnected) throw new Error('the tab was closed while the command ran');
        throw e;
      }
    };

    /** What a command does to its page, and the page's address and title
     *  after it. */
    const act = async (
      page: BrowserPage,
      { session: sessionId, op, args }: SurfaceCommand,
    ): Promise<Pick<SurfaceResult, 'url' | 'title' | 'result' | 'asset'>> => {
      const url = String(args.url ?? '');
      let extra: Pick<SurfaceResult, 'result' | 'asset'> = {};
      // A page that loads again, after the lifecycle let it go, has drawn
      // nothing yet.
      if (op !== 'navigate' && page.isLoading()) await settle(page);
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
      } else if (op === 'click' || op === 'type' || op === 'press') {
        // Keys reach the frame that holds the window's focus, so the page
        // takes it first, as a click into the page gives it.
        if (op !== 'click') page.focus();
        const refused = await window.hearthscale.browserInput(page.getWebContentsId(), op, args);
        if (refused) throw new Error(refused);
        // A click or a key may start a navigation.
        await settle(page, ACTION_SETTLE_MS);
      } else if (op === 'screenshot') {
        const dataBase64 = await window.hearthscale.browserCapture(page.getWebContentsId());
        if (!dataBase64) throw new Error('the page could not be captured');
        const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
        const asset = await client.assets.upload(sessionId, 'screenshot.png', 'image/png', bytes);
        extra = { asset: asset.id };
      }
      return { url: page.getURL(), title: page.getTitle(), ...extra };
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

  return { hiddenTabs, drivenTabs, forget: forgetSession };
}
