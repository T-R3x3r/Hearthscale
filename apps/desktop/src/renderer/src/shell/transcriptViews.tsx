/**
 * The views that render tool results in the window's transcripts. Each
 * view has one owner here for its whole life, which renders its frame into
 * a sheet of its own; the sheet moves between the place its transcript
 * keeps under the result and a tab of its own with `moveBefore`, which
 * keeps the frame's document and its bridge as they are. The view asks to
 * move with `ui/request-display-mode`: `fullscreen` opens its tab beside
 * the chat, `inline` brings it back under its result and closes the tab.
 * While a tab shows the view, every place of the same result collapses;
 * when the tab closes, the view returns to a place on screen, or ends. A
 * view whose place went is taken up by the next place of the same result
 * within a moment, so a transcript drawn again does not load it anew.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { ViewFrame, type DisplayPlace, type ViewTarget } from '@hearthscale/ui';
import { useShell } from './context.ts';
import type { Tab, ViewTab } from './workspace/model.ts';
import { pruneWidgetStates, widgetStateOf } from './workspace/widgetState.ts';

/** How long a view whose place or tab went waits for another one. */
const GRACE_MS = 1_000;

/** Where a view lies: in a transcript's place, or in a tab. */
type Home = { kind: 'place'; id: string } | { kind: 'tab'; id: string };

interface Kept {
  id: string;
  target: ViewTarget;
  home: Home;
  /** The element the view's frame renders into, which moves. */
  sheet: HTMLDivElement;
}

interface Keeper {
  /** A transcript's place for a result's view, mounted or gone (null);
   *  `away` while a tab shows the result's view. */
  place(id: string, target: ViewTarget, el: HTMLElement | null, away: boolean): void;
  /** A view tab's body, mounted or gone (null). */
  tab(tab: ViewTab, el: HTMLElement | null): void;
}

const KeeperContext = createContext<Keeper | null>(null);

/** One result, whatever shows it. */
const resultOf = (target: ViewTarget) => `${target.session}:${target.call}`;

/** The DOM's state-preserving move, which keeps a frame's document. */
function move(sheet: HTMLElement, to: HTMLElement): void {
  if (sheet.parentElement === to) return;
  if (!sheet.isConnected) {
    to.appendChild(sheet);
    return;
  }
  (to as HTMLElement & { moveBefore(node: Node, child: Node | null): void }).moveBefore(
    sheet,
    null,
  );
}

/** The tab that shows a result's view, if one does. */
function tabOfResult(tabs: Record<string, Tab>, result: string): string | null {
  return (
    Object.values(tabs).find((t) => t.kind === 'view' && resultOf(t.target) === result)?.id ?? null
  );
}

export function TranscriptViews({ children }: { children: ReactNode }) {
  const { workspace, panels, platform, modals } = useShell();
  const [kept, setKept] = useState<Kept[]>([]);
  const keptRef = useRef(kept);
  const places = useRef(new Map<string, { el: HTMLElement; result: string; away: boolean }>());
  const tabs = useRef(new Map<string, HTMLElement>());
  const dock = useRef<HTMLDivElement | null>(null);
  const sweep = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useRef(workspace);
  live.current = workspace;

  const commit = (next: Kept[]) => {
    keptRef.current = next;
    setKept(next);
  };

  /** Where a kept view lies now: its place while no tab shows it, or its
   *  tab while the tab's body is mounted. */
  const homeOf = (k: Kept): HTMLElement | null => {
    if (k.home.kind === 'tab') return tabs.current.get(k.home.id) ?? null;
    const place = places.current.get(k.home.id);
    return place && !place.away ? place.el : null;
  };

  /** Lays every sheet in its home, or in the dock while it has none; a
   *  view with no home after a moment ends. */
  const settle = useCallback(() => {
    let homeless = false;
    for (const k of keptRef.current) {
      const home = homeOf(k);
      if (home) move(k.sheet, home);
      else {
        homeless = true;
        if (dock.current) move(k.sheet, dock.current);
      }
    }
    if (!homeless || sweep.current) return;
    sweep.current = setTimeout(() => {
      sweep.current = null;
      const left = keptRef.current.filter((k) => homeOf(k) !== null);
      if (left.length === keptRef.current.length) return;
      for (const k of keptRef.current) if (!left.includes(k)) k.sheet.remove();
      commit(left);
    }, GRACE_MS);
  }, []);

  /** A kept view of a result that lost its home: its place went or is
   *  away, or its tab left the workspace. */
  const orphanOf = (result: string): Kept | undefined =>
    keptRef.current.find((k) => {
      if (resultOf(k.target) !== result) return false;
      if (k.home.kind === 'tab') return !(k.home.id in live.current.state.tabs);
      const place = places.current.get(k.home.id);
      return !place || place.away;
    });

  const keep = (target: ViewTarget, home: Home) => {
    const sheet = document.createElement('div');
    commit([...keptRef.current, { id: crypto.randomUUID(), target, home, sheet }]);
  };

  const rehome = (k: Kept, home: Home) =>
    commit(keptRef.current.map((held) => (held === k ? { ...held, home } : held)));

  const keeper = useMemo<Keeper>(
    () => ({
      place: (id, target, el, away) => {
        const result = resultOf(target);
        if (!el) places.current.delete(id);
        else places.current.set(id, { el, result, away });
        if (
          el &&
          !away &&
          !keptRef.current.some((k) => k.home.kind === 'place' && k.home.id === id)
        ) {
          const orphan = orphanOf(result);
          if (orphan) rehome(orphan, { kind: 'place', id });
          else if (!tabOfResult(live.current.state.tabs, result))
            keep(target, { kind: 'place', id });
        }
        settle();
      },
      tab: (tab, el) => {
        if (!el) tabs.current.delete(tab.id);
        else {
          tabs.current.set(tab.id, el);
          if (!keptRef.current.some((k) => k.home.kind === 'tab' && k.home.id === tab.id)) {
            keep(tab.target, { kind: 'tab', id: tab.id });
          }
        }
        settle();
      },
    }),
    [settle],
  );

  /** Moves a view where it asks to be, and answers where it is after. */
  const request = (id: string, want: DisplayPlace): DisplayPlace => {
    const k = keptRef.current.find((held) => held.id === id);
    if (!k) return 'inline';
    if (want === 'fullscreen') {
      if (k.home.kind === 'place') {
        const tab = live.current.openNear(
          { kind: 'view', app: k.target.app, target: k.target },
          { session: k.target.session },
        );
        rehome(k, { kind: 'tab', id: tab });
      }
      return 'fullscreen';
    }
    if (k.home.kind === 'place') return 'inline';
    const result = resultOf(k.target);
    const place = [...places.current].find(([, p]) => p.result === result && p.el.isConnected)?.[0];
    if (!place) return 'fullscreen';
    const tab = k.home.id;
    rehome(k, { kind: 'place', id: place });
    live.current.closeTab(tab);
    return 'inline';
  };

  useLayoutEffect(() => {
    settle();
  });

  // A view whose tab closed returns to a place of its result on screen, or
  // ends after a moment.
  useEffect(() => {
    for (const k of keptRef.current) {
      if (k.home.kind !== 'tab' || k.home.id in workspace.state.tabs) continue;
      const result = resultOf(k.target);
      const place = [...places.current].find(([, p]) => p.result === result)?.[0];
      if (place) rehome(k, { kind: 'place', id: place });
    }
    settle();
  }, [workspace.state.tabs]);

  // A conversation that is deleted takes its views' tabs and saved states.
  useEffect(() => {
    const off = platform.subscribeTurn((event) => {
      if (event.type !== 'session.deleted') return;
      for (const tab of Object.values(live.current.state.tabs)) {
        if (tab.kind === 'view' && tab.target.session === event.id) live.current.closeTab(tab.id);
      }
      pruneWidgetStates((key) => !key.startsWith(`call:${event.id}:`));
    });
    return () => {
      off();
    };
  }, [platform.subscribeTurn]);

  useEffect(
    () => () => {
      if (sweep.current) clearTimeout(sweep.current);
    },
    [],
  );

  return (
    <KeeperContext.Provider value={keeper}>
      {children}
      <div ref={dock} hidden />
      {kept.map((k) =>
        createPortal(
          <ViewFrame
            target={k.target}
            source={panels.views}
            widgetState={widgetStateOf(`call:${resultOf(k.target)}`)}
            display={{
              mode: k.home.kind === 'tab' ? 'fullscreen' : 'inline',
              request: (want) => request(k.id, want),
            }}
            modal={{
              open: (view, input) => {
                const tab = k.sheet.closest<HTMLElement>('.hs-surface')?.dataset.surface;
                return tab
                  ? modals.openSurface(tab, k.target.app, view, input)
                  : 'the view lies in no tile';
              },
            }}
          />,
          k.sheet,
          k.id,
        ),
      )}
    </KeeperContext.Provider>
  );
}

function useKeeper(): Keeper {
  const keeper = useContext(KeeperContext);
  if (!keeper) throw new Error('a transcript view renders inside the workspace');
  return keeper;
}

/** The place a transcript keeps under a result for its view; it
 *  collapses while a tab shows the view. */
function KeptPlace({ target }: { target: ViewTarget }) {
  const keeper = useKeeper();
  const { workspace } = useShell();
  const ref = useRef<HTMLDivElement | null>(null);
  const [id] = useState(() => crypto.randomUUID());
  const result = resultOf(target);
  const away = tabOfResult(workspace.state.tabs, result) !== null;
  const latest = useRef(target);
  latest.current = target;
  useLayoutEffect(() => {
    keeper.place(id, latest.current, ref.current, away);
  }, [keeper, id, result, away]);
  useLayoutEffect(() => () => keeper.place(id, latest.current, null, false), [keeper, id]);
  return <div ref={ref} className="hs-view-place" data-away={away ? 'true' : undefined} />;
}

/** The place of a result's view in the transcript, for the chat source. */
export const keptPlace = (target: ViewTarget) => <KeptPlace target={target} />;

/** A tab of a result's view: the box its view's frame moves into. */
export function KeptTab({ tab }: { tab: ViewTab }) {
  const keeper = useKeeper();
  const ref = useRef<HTMLDivElement | null>(null);
  const latest = useRef(tab);
  latest.current = tab;
  useLayoutEffect(() => {
    keeper.tab(latest.current, ref.current);
    return () => keeper.tab(latest.current, null);
  }, [keeper, tab.id]);
  return <div ref={ref} className="hs-main-view" />;
}
