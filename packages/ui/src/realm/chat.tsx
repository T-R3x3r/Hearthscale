/**
 * The standard chat inside an app's realm: the transcript and composer of
 * this package, bundled on their own and served by the daemon to a realm
 * document, mounted into an element the app's page owns. The realm's
 * bridge feeds it and tells the shell the session it shows; the shell
 * draws the views its results carry over the boxes it keeps for them, the
 * requests docked on its composer, and the level menu. The chat's draft,
 * shelf and reading place are kept by the shell, not in the page.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { PermissionLevel, RealmChat, RealmChatOptions } from '@hearthscale/contract';
import {
  Chat,
  type ChatDraft,
  type ChatRecord,
  type ChatRecords,
  type ChatSource,
} from '../chat/Chat.js';
import { textDraft } from '../chat/editor.js';
import type { ShelfItem } from '../chat/shelf.js';
import { LevelMark } from '../PermissionLevelControl.js';

/** What the shell keeps of one conversation of a realm chat. */
interface RealmChatRecord extends ChatRecord {
  draft: ChatDraft | null;
  shelf: ShelfItem[];
}

/** A rectangle in the page's own pixels. */
interface PageRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What the realm's bridge gives the chat. */
interface RealmChatHost {
  source: ChatSource;
  /** Creates the session the first message goes into; answers its id. */
  create(): Promise<string>;
  /** Text a hosted view drafts into the composer. */
  draft(fn: (text: string) => void): () => void;
  /** The session the chat shows, each time that changes. */
  opened(session: string | null): void;
  /** The chat's records in the shell, by conversation. */
  records: {
    read(key: string): Promise<RealmChatRecord | null>;
    write(key: string, record: RealmChatRecord): void;
  };
  /** The app's level as the shell sends it, the shell's menu, which alone
   *  changes it, and the words of a change the platform refused, null
   *  while none stands. */
  levels: {
    watch(fn: (level: PermissionLevel) => void): () => void;
    menu(at: PageRect): void;
    refused(fn: (words: string | null) => void): () => void;
  };
  /** Where the chat's composer is, so the shell docks this app's requests
   *  on it; what waits there now; and the words that answer the agent's
   *  question. */
  asks: {
    anchor(at: PageRect | null): void;
    docked(fn: (waiting: 'request' | 'question' | null) => void): () => void;
    answer(text: string): void;
  };
}

const GREETING = 'What shall we do?';
const WRITE_DELAY_MS = 400;

const rectOf = (element: Element): PageRect => {
  const r = element.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
};

function RealmLevel({ host }: { host: RealmChatHost }) {
  const [level, setLevel] = useState<PermissionLevel | null>(null);
  useEffect(() => host.levels.watch(setLevel), [host]);
  if (!level) return null;
  return (
    <LevelMark
      inForce={level}
      open={false}
      onPress={(element) => host.levels.menu(rectOf(element))}
    />
  );
}

function RealmChatApp({
  host,
  app,
  session,
  greeting,
  onSession,
  element,
}: {
  host: RealmChatHost;
  app: string;
  session: string | null;
  greeting: string;
  onSession: (session: string | null) => void;
  element: HTMLElement;
}) {
  const key = session ?? 'new';
  const cache = useRef(new Map<string, RealmChatRecord>());
  const [loaded, setLoaded] = useState<string | null>(null);
  const [draft, setDraft] = useState<ChatDraft | null>(null);
  const [shelf, setShelf] = useState<ShelfItem[]>([]);
  const [answering, setAnswering] = useState<'request' | 'question' | null>(null);
  const [levelRefused, setLevelRefused] = useState<string | null>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  // A conversation's record is read once before its chat draws.
  useEffect(() => {
    let live = true;
    const held = cache.current.get(key);
    if (held) {
      setDraft(held.draft);
      setShelf(held.shelf);
      setLoaded(key);
      return;
    }
    void host.records.read(key).then(
      (record) => {
        if (!live) return;
        const next = record ?? { draft: null, shelf: [], open: [], scroll: 'end' as const };
        cache.current.set(key, next);
        setDraft(next.draft);
        setShelf(next.shelf);
        setLoaded(key);
      },
      () => live && setLoaded(key),
    );
    return () => {
      live = false;
    };
  }, [host, key]);

  const save = useCallback(
    (patch: Partial<RealmChatRecord>) => {
      const next = {
        ...(cache.current.get(key) ?? { draft: null, shelf: [], open: [], scroll: 'end' as const }),
        ...patch,
      };
      cache.current.set(key, next);
      clearTimeout(timers.current.get(key));
      timers.current.set(
        key,
        setTimeout(() => {
          timers.current.delete(key);
          host.records.write(key, next);
        }, WRITE_DELAY_MS),
      );
    },
    [host, key],
  );

  // The chat loads its conversation again whenever `records` changes, so
  // the object changes only with the conversation.
  const records: ChatRecords = useMemo(
    () => ({
      read: (k) => {
        const held = cache.current.get(k);
        return held ? { open: held.open, scroll: held.scroll } : null;
      },
      write: (_k, record) => save(record),
    }),
    [save],
  );

  useEffect(
    () =>
      host.draft((text) => {
        const next = textDraft(text);
        setDraft(next);
        save({ draft: next });
      }),
    [host, save],
  );
  useEffect(() => host.asks.docked(setAnswering), [host]);
  useEffect(() => host.levels.refused(setLevelRefused), [host]);

  // The shell docks requests on the composer where the page shows it.
  useEffect(() => {
    let frame: number | null = null;
    const report = () => {
      frame = null;
      const box = element.querySelector('.hs-compose-box');
      host.asks.anchor(box ? rectOf(box) : null);
    };
    const later = () => {
      if (frame === null) frame = requestAnimationFrame(report);
    };
    const observer = new ResizeObserver(later);
    observer.observe(element);
    const box = element.querySelector('.hs-compose-box');
    if (box) observer.observe(box);
    window.addEventListener('resize', later);
    window.addEventListener('scroll', later, true);
    later();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', later);
      window.removeEventListener('scroll', later, true);
      if (frame !== null) cancelAnimationFrame(frame);
      host.asks.anchor(null);
    };
  }, [host, element, loaded]);

  const ensureSession = useCallback(async () => {
    const created = await host.create();
    onSession(created);
    return created;
  }, [host, onSession]);

  if (loaded !== key) return null;
  return (
    <Chat
      sessionId={session}
      source={host.source}
      ensureSession={ensureSession}
      app={app}
      draft={draft}
      onDraftChange={(next) => {
        setDraft(next);
        save({ draft: next });
      }}
      shelf={shelf}
      onShelfChange={(items) => {
        setShelf(items);
        save({ shelf: items.filter((i) => i.kind !== 'held' || i.lasting) });
      }}
      answering={answering !== null}
      {...(answering === 'question' && { answerText: (text: string) => host.asks.answer(text) })}
      composerLeading={<RealmLevel host={host} />}
      {...(levelRefused && { levelRefused })}
      greeting={greeting}
      onOpenSession={onSession}
      records={records}
    />
  );
}

export function mount(
  element: HTMLElement,
  host: RealmChatHost,
  app: string,
  options: RealmChatOptions,
): RealmChat {
  const root = createRoot(element);
  element.classList.add('hs-realm-chat');
  let session = options.session ?? null;
  const onSession = (next: string | null) => {
    if (next === session) return;
    session = next;
    options.onSession?.(next);
    host.opened(next);
    draw();
  };
  const draw = () =>
    root.render(
      <RealmChatApp
        host={host}
        app={app}
        session={session}
        greeting={options.greeting ?? GREETING}
        onSession={onSession}
        element={element}
      />,
    );
  draw();
  host.opened(session);
  return {
    open(next) {
      onSession(next);
    },
    dispose() {
      root.unmount();
      element.classList.remove('hs-realm-chat');
    },
  };
}
