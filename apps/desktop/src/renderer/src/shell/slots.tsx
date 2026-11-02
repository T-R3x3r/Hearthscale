/**
 * A view surface that fills its tab, and the slots it reserves: what the
 * shell draws over the view in each, the chat or the composer alone on a
 * conversation of the view's app, the app's requests alone, the person's
 * own live shell, the shell's model picker for one kind of model the app
 * runs, or the tab's web page. Each part lies on its slot,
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
import { flushSync } from 'react-dom';
import {
  MODEL_SLOT_MIN_HEIGHT,
  MODEL_SLOT_MIN_WIDTH,
  SLOT_MIN_HEIGHT,
  SLOT_MIN_WIDTH,
  type AppRecord,
  type HostSlot,
  type HostSlotKind,
  type HostSlotNotification,
  type ModelKind,
  type OpenedFile,
} from '@hearthscale/contract';
import {
  LiveTerminal,
  ModelPicker,
  textDraft,
  ViewFrame,
  type SlotHost,
  type TabViewTarget,
  type ViewMessage,
} from '@hearthscale/ui';
import { client } from '../platform.ts';
import { AppChat } from './appChat.tsx';
import { useShell } from './context.ts';
import { keyOf } from './memory.ts';
import { holds } from './paths.ts';
import { slotShell } from './slotShells.ts';
import { appOfSession } from './view-extensions.ts';
import { useTabPage } from './web.tsx';
import type { TabHistory } from './workspace/history.ts';
import { widgetStateOf } from './workspace/widgetState.ts';

/** Whether a slot has the least size the shell draws it at, in a box of
 *  this size: a chat or a terminal fills a slot at least this high, and a
 *  composer or the cards, which grow upward from the slot's bottom edge,
 *  have at least this height of the box above that edge. */
function fits(slot: HostSlot, box: { width: number; height: number }): boolean {
  const width = box.width - slot.insets.left - slot.insets.right;
  if (slot.kind === 'model') {
    const high = box.height - slot.insets.top - slot.insets.bottom;
    return width >= MODEL_SLOT_MIN_WIDTH && high >= MODEL_SLOT_MIN_HEIGHT;
  }
  const tall = slot.kind === 'chat' || slot.kind === 'terminal';
  const height = box.height - slot.insets.bottom - (tall ? slot.insets.top : 0);
  return width >= SLOT_MIN_WIDTH && height >= SLOT_MIN_HEIGHT;
}

/** The folders and files the person gave an app, read again as its grants
 *  change; null until read. */
function useGiven(app: string): string[] | null {
  const { subscribeTurn } = useShell().platform;
  const [given, setGiven] = useState<string[] | null>(null);
  const [asked, setAsked] = useState(0);
  useEffect(
    () =>
      subscribeTurn((event) => {
        if (event.type === 'grant.changed') setAsked((n) => n + 1);
      }),
    [subscribeTurn],
  );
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
  if (!given?.some((root) => holds(root, cwd))) return null;
  return (
    <LiveTerminal
      key={id}
      id={id}
      cwd={cwd}
      source={panels.terminalSource(app)}
      onQuote={(shell, text) =>
        memory.addToShelf([{ kind: 'selection', id: crypto.randomUUID(), shell, text }])
      }
    />
  );
}

/** The shell's model picker on a model slot: the app's own model of the
 *  slot's kind, which a pick sets, with the downloads it shows; nothing
 *  for a kind the app does not run. */
function SlotModel({ app, kind }: { app: AppRecord; kind: ModelKind }) {
  const { platform, composer } = useShell();
  const { models, downloads, serverStarting } = platform;
  const own = composer.appModelOf(app, kind);
  if (!own || !models) return null;
  return (
    <ModelPicker
      kinds={[own.entry]}
      providers={models.providers}
      {...(serverStarting && { waiting: 'Starting the Server…' })}
      downloads={downloads}
      asked={composer.asked}
      onPick={(_kind, card) => own.pick(card)}
      onDownload={composer.download}
      onExplore={(task) => window.hearthscale.showServer({ explore: task })}
    />
  );
}

/** The app of each conversation the slots name: the session list's, else
 *  read once; null until it is known, and for one that is gone. */
function useSessionApps(named: string[]): (session: string) => string | null {
  const { sessions: rows } = useShell().platform;
  const [read, setRead] = useState<Record<string, string | null>>({});
  const unknown = named.filter((s) => !rows.some((r) => r.id === s) && !(s in read));
  useEffect(() => {
    for (const session of unknown) {
      void appOfSession(session).then((app) => setRead((m) => ({ ...m, [session]: app })));
    }
  }, [unknown.join(' ')]);
  return (session) => rows.find((s) => s.id === session)?.app ?? read[session] ?? null;
}

/** Where the composer of a chat's part starts, from the part's top, as it
 *  grows and as the requests on it come and go; null for a part with no
 *  holes to stop there. */
function useComposerTop(part: RefObject<HTMLDivElement | null>, watching: boolean) {
  const [top, setTop] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = part.current;
    if (!el || !watching) {
      setTop(null);
      return;
    }
    const sizes = new ResizeObserver(() => measure());
    let composer: Element | null = null;
    const measure = () => {
      const now = el.querySelector('.hs-composer');
      if (now !== composer) {
        if (composer) sizes.unobserve(composer);
        composer = now;
        if (composer) sizes.observe(composer);
      }
      const box = el.getBoundingClientRect();
      setTop(composer ? composer.getBoundingClientRect().top - box.top : box.height);
    };
    measure();
    sizes.observe(el);
    const parts = new MutationObserver(measure);
    parts.observe(el, { childList: true, subtree: true });
    return () => {
      sizes.disconnect();
      parts.disconnect();
    };
  }, [part, watching]);
  return top;
}

/** The clip of a chat's part that leaves its holes clear, each stopped at
 *  `floor`, in the part's own pixels; none for a part with no hole above
 *  the floor. */
function holesClip(slot: HostSlot, floor: number | null): string | undefined {
  if (!slot.holes || floor === null) return undefined;
  const cuts = slot.holes.flatMap((hole) => {
    const left = hole.left - slot.insets.left;
    const top = hole.top - slot.insets.top;
    const bottom = Math.min(top + hole.height, floor);
    if (bottom <= top) return [];
    const right = left + hole.width;
    return [
      `${left}px ${top}px, ${right}px ${top}px, ${right}px ${bottom}px, ${left}px ${bottom}px, ${left}px ${top}px, 0 0`,
    ];
  });
  return cuts.length === 0
    ? undefined
    : `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${cuts.join(', ')})`;
}

/** One slot's part: its box anchored by the slot's insets, the holes of a
 *  chat's part clear down to its composer, and the height of a composer or
 *  cards told to the view. */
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
  const floor = useComposerTop(part, kind === 'chat' && slot.holes !== undefined);
  const clip = kind === 'chat' ? holesClip(slot, floor) : undefined;
  useLayoutEffect(() => {
    const el = part.current;
    if (!el || kind === 'chat' || kind === 'terminal' || kind === 'model') return;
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
      <div ref={part} className="hs-slot-part" style={clip ? { clipPath: clip } : undefined}>
        {children}
      </div>
    </div>
  );
}

/** A slot the slot layer draws a part of the shell in: every kind but the
 *  tab's web page, which lies under the view. */
type PartSlot = HostSlot & { kind: Exclude<HostSlotKind, 'web'> };

/** The chat a view's messages go to: the conversation its first `chat`
 *  or `composer` slot shows, null for a new one, the project a new one is
 *  born in, that slot's id, and the move of that slot to another
 *  conversation. */
interface Talk {
  session: string | null;
  project?: string;
  slot: string;
  move(session: string): void;
}

/** The chat of the slots the layer drew last, null where they hold none,
 *  and the view's placement it drew them from. */
interface Drawn {
  placement: HostSlot[];
  chat: Talk | null;
}

/** The parts the shell draws over one view's slots: over the view, but for
 *  the chats and the composers while the view covers them. */
function SlotLayer({
  tab,
  app,
  instance,
  placement,
  animate,
  tell,
  layer,
  talk,
}: {
  tab: string;
  app: AppRecord;
  /** The view's instance, which names it in the chips it aims at its
   *  slots; null before its document starts. */
  instance: string | null;
  /** The slots the view placed, the web page's among them. */
  placement: HostSlot[];
  /** Whether the parts glide to the places of the last report. */
  animate: boolean;
  tell: (note: HostSlotNotification) => void;
  layer: RefObject<HTMLDivElement | null>;
  talk: RefObject<Drawn>;
}) {
  const { asks, workspace, sessions } = useShell();
  const slots = useMemo(
    () => placement.filter((s): s is PartSlot => s.kind !== 'web'),
    [placement],
  );
  const [box, setBox] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = layer.current;
    if (!el) return;
    // A view measures its insets against its whole-pixel window size, so
    // the box is measured in whole pixels as well.
    const measure = () => {
      const r = el.getBoundingClientRect();
      const width = Math.round(r.width);
      const height = Math.round(r.height);
      setBox((b) => (b.width === width && b.height === height ? b : { width, height }));
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [layer]);

  // The conversation of a rail tab, which the first chat slot of its page
  // shows while the page names none; undefined for a tab of a surface.
  const tabRow = workspace.state.tabs[tab];
  const tabSession = tabRow?.kind === 'app' ? tabRow.session : undefined;
  const firstChat = slots.find((s) => s.kind === 'chat');
  /** The conversation a slot's report names: its own, null for a new one,
   *  or for the first chat slot of a rail tab that names none, the
   *  tab's. */
  const reportedOf = (slot: HostSlot) =>
    slot.session !== undefined
      ? slot.session
      : slot === firstChat && tabSession !== undefined
        ? tabSession
        : null;
  // A conversation the chat or composer of a slot moved to, or a new one
  // with null, which the shell shows until the view reports the slot
  // again with another.
  const [bound, setBound] = useState<Record<string, { from: string | null; to: string | null }>>(
    {},
  );
  const sessionOf = (slot: HostSlot) => {
    const reported = reportedOf(slot);
    const held = bound[slot.id];
    return held && held.from === reported ? held.to : reported;
  };
  const moveTo = (slot: HostSlot, session: string | null) => {
    setBound((m) => ({ ...m, [slot.id]: { from: reportedOf(slot), to: session } }));
    tell({ method: 'hearthscale/ui/slot-session', params: { id: slot.id, session } });
  };
  // A move ends once the view reports its slot with another conversation,
  // so a later report of the first one shows that one again.
  useEffect(() => {
    setBound((m) => {
      const left = Object.entries(m).filter(([id, held]) => {
        const slot = slots.find((s) => s.id === id);
        return slot === undefined || reportedOf(slot) === held.from;
      });
      return left.length === Object.keys(m).length ? m : Object.fromEntries(left);
    });
  }, [slots, tabSession]);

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
  const docks = drawn.some((slot) => slot.kind !== 'terminal' && slot.kind !== 'model');
  const talking = drawn.find((slot) => slot.kind === 'chat' || slot.kind === 'composer');
  talk.current = {
    placement,
    chat: talking
      ? {
          session: sessionOf(talking),
          ...(talking.project && { project: talking.project }),
          slot: talking.id,
          move: (session) => moveTo(talking, session),
        }
      : null,
  };
  useEffect(() => {
    asks.reportPage(tab, { app: app.id, sessions: shown, docks });
  }, [tab, app.id, shownWords, docks]);
  useEffect(() => () => asks.reportPage(tab, null), [tab]);

  // The conversation of the page's first chat and its tab's follow each
  // other, in whichever tile the tab stands: a conversation the page names
  // for the chat, null for a new one, becomes the tab's; a chat that names
  // none shows the tab's, and the page hears which; the shell opening a
  // conversation in the tab, or a new one, moves the chat; and the chat
  // moving moves the tab.
  const chatSlot = firstChat && drawn.includes(firstChat) ? firstChat : undefined;
  const chatSession = chatSlot ? sessionOf(chatSlot) : undefined;
  const named = chatSlot?.session;
  const seen = useRef<{ tab?: string | null; chat?: string | null; named?: string | null }>({});
  useEffect(() => {
    const was = seen.current;
    seen.current = {
      tab: tabSession,
      chat: chatSession,
      ...(chatSlot && { named }),
    };
    if (tabSession === undefined || chatSlot === undefined || chatSession === undefined) return;
    if (named === undefined && (was.chat === undefined || was.named !== undefined)) {
      moveTo(chatSlot, tabSession);
    }
    if (tabSession === chatSession) return;
    if (named !== undefined && named !== was.named) workspace.showSession(tab, named, true);
    else if (tabSession !== was.tab) moveTo(chatSlot, tabSession);
    else if (chatSession !== was.chat) workspace.showSession(tab, chatSession, true);
  }, [tabSession, chatSession, named, chatSlot === undefined]);

  const paged = asks.pagedOf(app.id, tab);
  const pagedOn =
    drawn.find((s) => s.kind === 'cards') ??
    drawn.find((s) => s.kind === 'composer') ??
    drawn.find((s) => s.kind === 'chat');
  const current = workspace.current?.id === tab;
  return (
    <div ref={layer} className="hs-slot-layer" data-animate={animate ? 'true' : undefined}>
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
        if (slot.kind === 'model') {
          return (
            <SlotBox key={slot.id} slot={slot} tell={tell}>
              <SlotModel app={app} kind={slot.model!} />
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
              {...(instance !== null && { slot: { instance, id: slot.id } })}
              modelPicker={slot.modelPicker !== false}
              current={current}
              onSession={async (made) => {
                // The tab shows the new conversation, and the platform
                // hears so, before its first message starts a turn.
                flushSync(() => {
                  moveTo(slot, made);
                  if (slot === chatSlot) workspace.showSession(tab, made, true);
                });
                await workspace.reported();
              }}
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

/** A view surface that fills its tab: one frame over the whole panel, and
 *  over it the parts the shell draws in the view's slots. The view keeps
 *  its saved state and the name it gives its tab under its tab, and its
 *  messages go to the conversation of its slots. The tab's web page, once
 *  the view or an agent loads one, lies under the frame and over its
 *  slot. */
export function ViewTab({
  tab,
  app,
  surface,
  history,
  file,
  path,
}: {
  tab: string;
  app: AppRecord;
  surface: string;
  history: (h: TabHistory | null) => void;
  /** The file the surface opened, its tool input. */
  file?: OpenedFile | undefined;
  /** The app-relative address a link opened the surface on. */
  path?: string | undefined;
}) {
  const { panels, memory, workspace, modals } = useShell();
  const [slots, setSlots] = useState<HostSlot[]>([]);
  /** The slots the view placed last, which `slots` holds from the next
   *  draw on. */
  const placed = useRef(slots);
  const [instance, setInstance] = useState<string | null>(null);
  const [animate, setAnimate] = useState(false);
  const [covered, setCovered] = useState(false);
  const listeners = useRef(new Set<(note: HostSlotNotification) => void>());
  const layer = useRef<HTMLDivElement | null>(null);
  const tell = useCallback((note: HostSlotNotification) => {
    for (const send of listeners.current) send(note);
  }, []);
  const page = useTabPage({ tab, app, surface, tell, history });
  const pageRef = useRef(page);
  pageRef.current = page;
  const talk = useRef<Drawn>({ placement: slots, chat: null });
  /** What waits for the layer to draw the slots the view placed last. */
  const drawing = useRef<(() => void)[]>([]);
  useLayoutEffect(() => {
    for (const done of drawing.current.splice(0)) done();
  }, [slots]);
  /** The chat of the slots the view placed last, once the layer has drawn
   *  them; `hearthscale/ui/slots` answers the view before the draw. */
  const drawnChat = async (): Promise<Talk | null> => {
    while (talk.current.placement !== placed.current) {
      await new Promise<void>((done) => drawing.current.push(done));
    }
    return talk.current.chat;
  };
  const live = useRef({ tab, app, memory, workspace, views: panels.views });
  live.current = { tab, app, memory, workspace, views: panels.views };
  /** A message of the view, once the slots it placed last are drawn:
   *  drafted in the composer of its slot's conversation, else of the
   *  conversation on screen; sent, on a click in the view, to its slot's
   *  conversation, or to a new one of its app that the slot then shows. */
  const message = async (instance: string, said: ViewMessage) => {
    const chat = await drawnChat();
    const { app: record, memory: kept, views } = live.current;
    if (said.send === false) {
      const answer = await client.views.message(instance, said);
      const draft = 'draft' in answer ? answer.draft : '';
      if (!draft) return;
      if (chat) kept.setDraftOf(keyOf({ app: record.id, session: chat.session }), textDraft(draft));
      else views.draft(draft);
      return;
    }
    const name = record.manifest.name;
    if (!said.activation)
      throw new Error(`${name} sends a message only on a click inside the view`);
    if (!chat) throw new Error(`${name} shows no chat here to send a message to`);
    const session =
      said.target === 'new' || chat.session === null
        ? await kept.createSession(record.id, chat.project)
        : chat.session;
    if (session !== chat.session) chat.move(session);
    await client.views.message(instance, {
      content: said.content,
      activation: true,
      session,
      slot: chat.slot,
    });
  };
  const host = useMemo<SlotHost>(
    () => ({
      place: (next, glide) => {
        setAnimate(glide);
        if (JSON.stringify(placed.current) !== JSON.stringify(next)) {
          placed.current = next;
          setSlots(next);
        }
        pageRef.current.tellState();
      },
      cover: setCovered,
      started: (started) => {
        setInstance(started);
        pageRef.current.started();
      },
      focus: (id) =>
        layer.current
          ?.querySelector<HTMLElement>(`[data-slot="${CSS.escape(id)}"] [contenteditable="true"]`)
          ?.focus(),
      listen: (send) => {
        listeners.current.add(send);
        return () => listeners.current.delete(send);
      },
      web: (method, params, clicked) => pageRef.current.web(method, params, clicked),
      message: (instance, said) => message(instance, said),
    }),
    [],
  );
  const declared = app.manifest.surfaces?.find((s) => s.id === surface);
  const tool = declared?.kind === 'view' ? declared.tool : undefined;
  const target = useMemo<TabViewTarget>(
    () => ({
      app: app.id,
      view: surface,
      arguments: file ? { file } : {},
      ...(tool && { tool }),
      ...(path !== undefined && { path }),
    }),
    [app.id, surface, tool, file?.resourceUri, path],
  );
  return (
    <div
      className="hs-main-view"
      data-web={page.paged ? 'true' : undefined}
      data-covered={covered ? 'true' : undefined}
    >
      {page.page(slots.find((s) => s.kind === 'web') ?? null, covered)}
      <ViewFrame
        target={target}
        source={panels.views}
        slots={host}
        widgetState={widgetStateOf(`tab:${tab}`)}
        modal={{ open: (view, input) => modals.openSurface(tab, app.id, view, input) }}
        naming={(change) => workspace.nameView(tab, change)}
      />
      <SlotLayer
        tab={tab}
        app={app}
        instance={instance}
        placement={slots}
        animate={animate}
        tell={tell}
        layer={layer}
        talk={talk}
      />
    </div>
  );
}
