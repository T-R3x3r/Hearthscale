/**
 * The views that render tool results in the window's transcripts. Each
 * view has one owner here for its whole life, which renders its frame into
 * a sheet of its own; the sheet moves between the place its transcript
 * keeps under the result, a tab of its own and a modal over the tile of
 * its transcript with `moveBefore`, which keeps the frame's document and
 * its bridge as they are. The person moves it with the presses of its bar,
 * and the view with `ui/request-display-mode`: `fullscreen` opens its tab
 * beside the chat, `inline` brings it back under its result and closes
 * the tab or the modal. While a tab shows the view, every place of the
 * same result collapses; while a modal shows it, its place keeps its
 * height. When the tab or the modal closes, the view returns to a place on
 * screen, or ends. A view whose place went is taken up by the next place
 * of the same result within a moment, so a transcript drawn again does not
 * load it anew. The name a view gives its tab stays with the view, and a
 * tab it opens later takes it.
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
import type { DisplayMode } from '@hearthscale/contract';
import { UiIcon, useEscape, ViewFrame, type TabName, type ViewTarget } from '@hearthscale/ui';
import { AppMark } from './AppMark.tsx';
import { useShell } from './context.ts';
import { appTitle } from './platform.ts';
import type { Tab, ViewTab } from './workspace/model.ts';
import { pruneWidgetStates, widgetStateOf } from './workspace/widgetState.ts';

/** How long a view whose place, tab or modal went waits for another one. */
const GRACE_MS = 1_000;

/** Where a view lies: in a transcript's place, in a tab, or in the modal
 *  over a tab. */
type Home =
  { kind: 'place'; id: string } | { kind: 'tab'; id: string } | { kind: 'modal'; id: string };

interface Kept {
  id: string;
  target: ViewTarget;
  home: Home;
  /** The element the view's frame renders into, which moves. */
  sheet: HTMLDivElement;
  /** The name the view gave the tab it shows in. */
  named: { title?: string; icon?: string };
}

interface Keeper {
  /** A transcript's place for a result's view, mounted or gone (null);
   *  `away` while a tab shows the result's view. */
  place(id: string, target: ViewTarget, el: HTMLElement | null, away: boolean): void;
  /** A view tab's body, mounted or gone (null). */
  tab(tab: ViewTab, el: HTMLElement | null): void;
  /** The body of the modal over a tab, mounted or gone (null). */
  modal(tab: string, el: HTMLElement | null): void;
  /** Brings the view in the modal over a tab back under its result. */
  back(tab: string): void;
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

/** A name with the fields a change sets, and without the ones it clears. */
function renamed(held: Kept['named'], change: TabName): Kept['named'] {
  const next = { ...held, ...change };
  return {
    ...(next.title && { title: next.title }),
    ...(next.icon && { icon: next.icon }),
  };
}

export function TranscriptViews({ children }: { children: ReactNode }) {
  const { workspace, panels, platform, modals } = useShell();
  const [kept, setKept] = useState<Kept[]>([]);
  const keptRef = useRef(kept);
  const places = useRef(new Map<string, { el: HTMLElement; result: string; away: boolean }>());
  const tabs = useRef(new Map<string, HTMLElement>());
  const modalBodies = useRef(new Map<string, HTMLElement>());
  const dock = useRef<HTMLDivElement | null>(null);
  const sweep = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useRef({ workspace, modals });
  live.current = { workspace, modals };

  const commit = (next: Kept[]) => {
    keptRef.current = next;
    setKept(next);
  };

  /** Where a kept view lies now: its place while no tab shows it, its tab
   *  while the tab's body is mounted, or the body of its modal. */
  const homeOf = (k: Kept): HTMLElement | null => {
    if (k.home.kind === 'tab') return tabs.current.get(k.home.id) ?? null;
    if (k.home.kind === 'modal') return modalBodies.current.get(k.home.id) ?? null;
    const place = places.current.get(k.home.id);
    return place && !place.away ? place.el : null;
  };

  /** Lays every sheet in its home, or in the dock while it has none; a
   *  view with no home after a moment ends. A place whose view lies in a
   *  modal keeps the height the view had there. */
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
    for (const place of places.current.values()) {
      const held = keptRef.current.find(
        (k) => k.home.kind !== 'tab' && resultOf(k.target) === place.result,
      );
      if (held?.home.kind !== 'modal') place.el.style.removeProperty('height');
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
   *  away, its tab left the workspace, or its tab holds no modal. */
  const orphanOf = (result: string): Kept | undefined =>
    keptRef.current.find((k) => {
      if (resultOf(k.target) !== result) return false;
      if (k.home.kind === 'tab') return !(k.home.id in live.current.workspace.state.tabs);
      if (k.home.kind === 'modal') return !live.current.modals.of(k.home.id);
      const place = places.current.get(k.home.id);
      return !place || place.away;
    });

  const keep = (target: ViewTarget, home: Home) => {
    const sheet = document.createElement('div');
    sheet.className = 'hs-view-home';
    commit([...keptRef.current, { id: crypto.randomUUID(), target, home, sheet, named: {} }]);
  };

  const rehome = (k: Kept, home: Home) =>
    commit(keptRef.current.map((held) => (held === k ? { ...held, home } : held)));

  /** A place on screen of a result. */
  const placeOf = (result: string): string | undefined =>
    [...places.current].find(([, p]) => p.result === result && p.el.isConnected)?.[0];

  /** Brings a view back under its result, from a tab or a modal. */
  const bringBack = (k: Kept): DisplayMode => {
    const place = placeOf(resultOf(k.target));
    if (!place) return k.home.kind === 'place' ? 'inline' : k.home.kind;
    const from = k.home;
    rehome(k, { kind: 'place', id: place });
    if (from.kind === 'tab') live.current.workspace.closeTab(from.id);
    if (from.kind === 'modal') live.current.modals.close(from.id);
    return 'inline';
  };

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
          else if (
            !tabOfResult(live.current.workspace.state.tabs, result) &&
            !keptRef.current.some((k) => k.home.kind === 'modal' && resultOf(k.target) === result)
          )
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
      modal: (tab, el) => {
        if (!el) modalBodies.current.delete(tab);
        else modalBodies.current.set(tab, el);
        settle();
      },
      back: (tab) => {
        const k = keptRef.current.find(
          (held) => held.home.kind === 'modal' && held.home.id === tab,
        );
        if (k) bringBack(k);
        else live.current.modals.close(tab);
      },
    }),
    [settle],
  );

  /** Moves a view where it asks to be, and answers where it is after. */
  const request = (id: string, want: DisplayMode): DisplayMode => {
    const k = keptRef.current.find((held) => held.id === id);
    if (!k) return 'inline';
    const { workspace: ws, modals: held } = live.current;
    if (want === 'inline') return k.home.kind === 'place' ? 'inline' : bringBack(k);
    if (want === k.home.kind) return want;
    if (want === 'tab') {
      const tab = ws.openNear(
        { kind: 'view', app: k.target.app, target: k.target, ...k.named },
        { session: k.target.session },
      );
      if (k.home.kind === 'modal') held.close(k.home.id);
      rehome(k, { kind: 'tab', id: tab });
      return 'tab';
    }
    // A modal opens over the tab whose transcript shows the result, and
    // keeps the place's height under it.
    const over = k.sheet.closest<HTMLElement>('.hs-surface')?.dataset.surface;
    if (k.home.kind !== 'place' || !over) return k.home.kind === 'place' ? 'inline' : k.home.kind;
    const place = places.current.get(k.home.id);
    if (place) place.el.style.height = `${place.el.offsetHeight}px`;
    held.openKept(over);
    rehome(k, { kind: 'modal', id: over });
    return 'modal';
  };

  /** The view tab a kept view shows in, named as the view named it. */
  const name = (id: string, change: TabName) => {
    const k = keptRef.current.find((held) => held.id === id);
    if (!k) return;
    commit(
      keptRef.current.map((held) =>
        held === k ? { ...held, named: renamed(held.named, change) } : held,
      ),
    );
    if (k.home.kind === 'tab') live.current.workspace.nameView(k.home.id, change);
  };

  useLayoutEffect(() => {
    settle();
  });

  // A view whose tab or modal closed returns to a place of its result on
  // screen, or ends after a moment.
  useEffect(() => {
    for (const k of keptRef.current) {
      const gone =
        k.home.kind === 'tab'
          ? !(k.home.id in workspace.state.tabs)
          : k.home.kind === 'modal' && !modals.of(k.home.id);
      if (!gone) continue;
      const place = placeOf(resultOf(k.target));
      if (place) rehome(k, { kind: 'place', id: place });
    }
    settle();
  }, [workspace.state.tabs, modals]);

  // A conversation that is deleted takes its views' tabs and saved states.
  useEffect(() => {
    const off = platform.subscribeTurn((event) => {
      if (event.type !== 'session.deleted') return;
      for (const tab of Object.values(live.current.workspace.state.tabs)) {
        if (tab.kind === 'view' && tab.target.session === event.id)
          live.current.workspace.closeTab(tab.id);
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
      {kept.map((k) => {
        const record = platform.apps.find((a) => a.id === k.target.app);
        return createPortal(
          <ViewFrame
            target={k.target}
            source={panels.views}
            widgetState={widgetStateOf(`call:${resultOf(k.target)}`)}
            display={{
              mode: k.home.kind === 'place' ? 'inline' : k.home.kind,
              request: (want) => request(k.id, want),
              head: (
                <>
                  {record ? <AppMark app={record} size={14} /> : <UiIcon name="app" size={14} />}
                  {record ? appTitle(record) : k.target.app}
                </>
              ),
            }}
            naming={(change) => name(k.id, change)}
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
        );
      })}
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

/** The modal over a tab that shows a result's view of the tab's
 *  transcript: a scrim that dims the tile, and the plate the view's frame
 *  moves into. Escape brings the view back under its result while the
 *  tile takes the keys. */
export function KeptModal({ tab, keyed }: { tab: string; keyed: boolean }) {
  const keeper = useKeeper();
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    keeper.modal(tab, ref.current);
    return () => keeper.modal(tab, null);
  }, [keeper, tab]);
  useEscape(() => {
    if (keyed) keeper.back(tab);
  });
  return (
    <div className="hs-view-modal">
      <div ref={ref} className="hs-view-modal-plate" />
    </div>
  );
}
