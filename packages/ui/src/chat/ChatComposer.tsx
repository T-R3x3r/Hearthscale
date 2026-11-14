/**
 * The chat's composer and everything it drives: the `/` and `@` menus,
 * the attach menu with the place of the file index the conversation
 * searches, the shelf, the context ring, the helpers at work, and the
 * message a send assembles from the editor and the shelf. Terminal
 * lines ride the prompt as blocks before the person's words; files ride
 * as parts. ArrowUp on an empty editor recalls
 * the conversation's earlier prompts.
 */
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { JSONContent } from '@tiptap/core';
import type {
  ComposerTarget,
  ContextChip,
  Session,
  SessionRoot,
  SkillRow,
  UserPart,
} from '@hearthscale/contract';
import { AppIcon } from '../AppIcon.js';
import { SystemIcon } from '../fileIcons.js';
import {
  AppsGlyph,
  AttachPlusGlyph,
  CommandGlyph,
  DictateGlyph,
  DictatingGlyph,
  DocGlyph,
  FileAddGlyph,
  FileSearchGlyph,
  FolderAddGlyph,
  FolderGlyph,
  PlugGlyph,
  SkillGlyph,
  ThisDeviceGlyph,
} from '../shell-icons.js';
import {
  MenuSurface,
  MItem,
  MSection,
  MSub,
  useFloatingTips,
  type MenuAnchor,
} from '../ShellMenu.js';
import { Toggle } from '../Toggle.js';
import { useAppIcon } from './ActivityRows.js';
import { COMMANDS, rank, type CommandContext } from './commands.js';
import { Composer } from './Composer.js';
import { ComposerMenu, type MenuRow } from './ComposerMenu.js';
import { ContextRing, type ContextRingHandle } from './ContextRing.js';
import { WorkBanner } from './Dock.js';
import type { EditorTrigger, PromptEditorHandle } from './editor.js';
import { selectionBlock, Shelf, shelfKey, type SearchPlace, type ShelfItem } from './shelf.js';
import { useChat, type Dictation } from './source.js';
import { baseName } from './tool-words.js';

interface ChatComposerProps {
  sessionId: string | null;
  /** Where the menus look before the conversation exists. */
  target: ComposerTarget;
  running: boolean;
  /** A request waits in a drawer. */
  answering: boolean;
  /** A question waits in a drawer: the editor's words answer it. */
  answerText?(text: string): void;
  draft: JSONContent | null;
  onDraftChange(draft: JSONContent): void;
  /** The editor never takes the keyboard focus by itself. */
  quiet?: boolean;
  shelf: ShelfItem[];
  onShelfChange(items: ShelfItem[]): void;
  /** The conversation's prompts, oldest first. */
  prompts: string[];
  /** The last answer, where `/fork` forks. */
  lastAnswer: string | null;
  /** The conversation's helpers at work. */
  helpers: Session[];
  /** How many of the conversation's programs and background commands
   *  run. */
  programs: number;
  commands: number;
  /** Moves whenever what the session holds or runs on may have changed,
   *  so the ring reads again. */
  version: number;
  /** Requests and proposals the host docks on the composer. */
  dock?: ReactNode;
  leading?: ReactNode;
  models?: ReactNode;
  /** What the platform refused the composer besides a file, in words: a
   *  level change the footer's control asked for, a message. */
  refused?: string[];
  /** What the window's views add to the model's context, which rides the
   *  next message unless the person removes it. */
  context?: ChatContext;
  places?: SearchPlaces;
  /** Posts a message: the words shown at once, and the parts built once
   *  the conversation exists; false when it was refused. */
  send(shown: string, build: (session: string) => Promise<UserPart[]>): Promise<boolean>;
  /** Stops the running turn; answers the steers it had not read. */
  interrupt(): string[];
  /** Shows the first helper, program or command at work. */
  viewWork(): void;
  /** Stops every helper, program and command at work. */
  stopWork(): void;
}

const FIND_LIMIT = 50;
const FIND_DELAY_MS = 120;

const PLACEHOLDER = 'Ask anything, @ to add a file, / for a command or a skill';
const ANSWERING = 'Answer the request above to continue';
const QUESTION = 'Answer in your own words, or pick an answer above';

const parentOf = (path: string) => {
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return cut > 0 ? path.slice(0, cut) : '';
};

/** The chips of the window's views, and how the person removes one. */
export interface ChatContext {
  chips: ContextChip[];
  remove(chip: string): void;
}

/** The places the conversation's search may keep to, the one it keeps
 *  to, null while it searches every place its app may read, and the
 *  pick. */
export interface SearchPlaces {
  places: SearchPlace[];
  current: string | null;
  pick(place: string | null): void;
}

/** What the chat hands the composer: files dropped anywhere on it. */
export interface ChatComposerHandle {
  take(files: File[]): void;
}

/** The icon of the app an item of the `@` list comes from. */
function AppItemMark({ app }: { app: string }) {
  return <AppIcon src={useAppIcon(app)} size={14} />;
}

export const ChatComposer = forwardRef<ChatComposerHandle, ChatComposerProps>(
  function ChatComposer(p, ref) {
    const { source, openSession } = useChat();
    const tips = useFloatingTips();
    const attachTip = tips('attach', 'Attach');
    const [dictating, setDictating] = useState<'opening' | 'listening' | 'transcribing' | null>(
      null,
    );
    const dictation = useRef<Dictation | null>(null);
    /** A dictation's end until its words are in the editor; it answers
     *  whether they came. */
    const settling = useRef<Promise<boolean> | null>(null);
    const dictateLabel =
      dictating === 'opening'
        ? 'Opening the microphone'
        : dictating === 'listening'
          ? 'Stop dictation'
          : dictating === 'transcribing'
            ? 'Transcribing'
            : 'Dictate';
    const dictateTip = tips('dictate', dictateLabel);
    const editor = useRef<PromptEditorHandle | null>(null);
    const ring = useRef<ContextRingHandle | null>(null);
    const [empty, setEmpty] = useState(true);
    // A draft can arrive from outside, as another composer of the same new
    // conversation writes it, and the editor shows it before this runs.
    useEffect(() => setEmpty(editor.current?.isEmpty() ?? true), [p.draft]);
    const [trigger, setTrigger] = useState<EditorTrigger | null>(null);
    const dismissed = useRef<number | null>(null);
    const [rows, setRows] = useState<MenuRow[]>([]);
    const [status, setStatus] = useState<string | null>(null);
    const [active, setActive] = useState(0);
    const [attach, setAttach] = useState<MenuAnchor | null>(null);
    const [connectors, setConnectors] = useState<{ id: string; name: string; on: boolean }[]>([]);
    const [refused, setRefused] = useState<string[]>([]);
    const [roots, setRoots] = useState<SessionRoot[]>([]);
    const skills = useRef<{ key: string; rows: Promise<SkillRow[]> } | null>(null);
    const recalled = useRef<number | null>(null);
    const latest = useRef(p);
    latest.current = p;

    // Read again as the session changes: the folders a new conversation's
    // first message carries join it after this composer mounted on it.
    const readRoots = useCallback(() => {
      if (!p.sessionId || !source.roots) {
        setRoots([]);
        return;
      }
      void source.roots(p.sessionId).then(setRoots, () => setRoots([]));
    }, [p.sessionId, p.version, source]);
    useEffect(readRoots, [readRoots]);

    const addToShelf = useCallback(
      (items: ShelfItem[]) => {
        const { shelf: held, target, onShelfChange } = latest.current;
        const known = new Set(held.map(shelfKey));
        const shelf = [...held, ...items.filter((i) => !known.has(shelfKey(i)))];
        onShelfChange(shelf);
        const written = editor.current?.read();
        if (written && (written.text.trim() || written.parts.length > 0)) {
          source.warm(target, shelf);
        }
      },
      [source],
    );

    const commands: CommandContext = useMemo(
      () => ({
        compact: () => ring.current?.compact(),
        fork: () => {
          const { sessionId, lastAnswer } = latest.current;
          if (!sessionId || !lastAnswer || !source.fork) return;
          void source.fork(sessionId, lastAnswer).then(
            (id) => openSession?.(id),
            () => undefined,
          );
        },
      }),
      [source, openSession],
    );

    // The menu's rows follow the trigger: commands then skills for `/`,
    // files and folders for `@`, searched a moment after the typing stops.
    // The commands also follow the conversation, which can gain an answer
    // or start a turn while the menu is open.
    const open = trigger !== null && dismissed.current !== trigger.from && !p.answering;
    const hasSession = p.sessionId !== null;
    const answered = p.lastAnswer !== null;
    useEffect(() => {
      if (!open || !trigger) {
        // The next opening reads the skills again, so a skill switched on
        // or off since shows; keystrokes within one opening filter one read.
        skills.current = null;
        setRows([]);
        setStatus(null);
        return;
      }
      let live = true;
      setActive(0);
      const range = { from: trigger.from, to: trigger.to };
      if (trigger.kind === 'skill') {
        const state = {
          session: hasSession,
          answered,
          running: p.running,
          canCompact: source.compact !== undefined,
          canFork: source.fork !== undefined,
        };
        const commandRows: MenuRow[] = rank(
          COMMANDS.filter((c) => c.ready(state)),
          trigger.query,
          (c) => c.name,
          (c) => c.words,
        ).map((c) => ({
          key: `command:${c.name}`,
          icon: <CommandGlyph size={14} />,
          label: `/${c.name}`,
          sub: c.words,
          run: () => {
            editor.current?.deleteRange(range);
            c.run(commands);
          },
        }));
        setRows(commandRows);
        const key = JSON.stringify(p.target);
        if (skills.current?.key !== key) skills.current = { key, rows: source.skills(p.target) };
        void skills.current.rows.then(
          (all) => {
            if (!live) return;
            const skillRows: MenuRow[] = rank(
              all,
              trigger.query,
              (s) => s.name,
              (s) => s.description,
            ).map((s) => ({
              key: `skill:${s.name}`,
              icon: <SkillGlyph size={14} />,
              label: s.title,
              sub: s.description,
              run: () => editor.current?.insertChip(range, { kind: 'skill', name: s.name }),
            }));
            setRows([...commandRows, ...skillRows]);
            setStatus(commandRows.length + skillRows.length === 0 ? 'No matching skills.' : null);
          },
          () => live && setStatus(commandRows.length ? null : 'No matching skills.'),
        );
        return () => {
          live = false;
        };
      }
      setStatus('Searching files…');
      const timer = setTimeout(() => {
        // Files and the items of the apps' searches, asked at once; either
        // that fails lists nothing of its own.
        const waiting = p.shelf.flatMap((i) => (i.kind === 'folder' ? [i.path] : []));
        const files = source.findFiles(p.target, trigger.query, waiting).catch(() => null);
        const groups = source.mentions?.(trigger.query).catch(() => []) ?? Promise.resolve([]);
        void Promise.all([files, groups]).then(([found, offered]) => {
          if (!live) return;
          const fileRows: MenuRow[] = (found?.entries ?? []).slice(0, FIND_LIMIT).map((entry) => ({
            key: `file:${entry.root}:${entry.path}`,
            icon: entry.dir ? (
              <FolderGlyph size={14} />
            ) : (
              <SystemIcon
                path={entry.path}
                size={16}
                source={source.fileIcon}
                fallback={<DocGlyph size={14} />}
              />
            ),
            label: baseName(entry.path),
            sub: [entry.folder, parentOf(entry.path)].filter(Boolean).join('/'),
            run: () =>
              editor.current?.insertChip(range, {
                kind: 'file',
                root: entry.root,
                path: entry.path,
                dir: entry.dir,
              }),
          }));
          const itemRows: MenuRow[] = offered.flatMap((group) =>
            group.items.map((item) => ({
              key: `mention:${group.app}:${item.uri}`,
              icon: <AppItemMark app={group.app} />,
              label: item.title ?? item.name,
              sub: source.appName(group.app) ?? group.app,
              run: () =>
                editor.current?.insertChip(range, { kind: 'mention', app: group.app, item }),
            })),
          );
          setRows([...fileRows, ...itemRows]);
          setStatus(fileRows.length + itemRows.length === 0 ? 'No matching files.' : null);
        });
      }, FIND_DELAY_MS);
      return () => {
        live = false;
        clearTimeout(timer);
      };
    }, [
      open,
      trigger?.kind,
      trigger?.query,
      trigger?.from,
      trigger?.to,
      hasSession,
      answered,
      p.running,
    ]);

    /** Puts what the host attached or held on the shelf, and what it
     *  refused under it, in words. */
    const took = (answer: Promise<{ items: ShelfItem[]; refused: string[] }>) =>
      void answer.then(({ items, refused: words }) => {
        addToShelf(items);
        setRefused(words);
      });
    const take = (files: File[]) => {
      if (!source.takeFiles || files.length === 0) return;
      took(source.takeFiles(latest.current.sessionId, files));
    };
    const takeRef = useRef(take);
    takeRef.current = take;
    useImperativeHandle(ref, () => ({ take: (files) => takeRef.current(files) }), []);

    // A dictation still open ends first, and its words go with the message;
    // one that fails to give them sends nothing.
    const submit = async () => {
      const edit = editor.current;
      if (!edit || opening.current) return;
      const held = dictation.current;
      const heard = held ? finish(held) : settling.current;
      if (heard && !(await heard)) return;
      if (p.answerText) {
        const words = edit.read().text.trim();
        if (!words) return;
        edit.clear();
        p.answerText(words);
        return;
      }
      if (p.answering) return;
      const message = edit.read();
      const shelf = p.shelf;
      const blocks = shelf.flatMap((i) => (i.kind === 'selection' ? [selectionBlock(i)] : []));
      const text = [...blocks, message.text].filter(Boolean).join('\n\n');
      const files = shelf.filter((i) => i.kind === 'part' || i.kind === 'held');
      if (!text && message.parts.length === 0 && files.length === 0) return;
      edit.clear();
      p.onShelfChange([]);
      setRefused([]);
      recalled.current = null;
      const ok = await p.send(message.text, async (session) => {
        for (const item of shelf) {
          if (item.kind === 'folder') await source.attachFolder?.(session, item.path, item.mode);
        }
        const parts: UserPart[] = [
          ...(text ? [{ kind: 'text' as const, text }] : []),
          ...message.parts,
        ];
        for (const item of shelf) {
          if (item.kind === 'part') parts.push(item.part);
          if (item.kind === 'held' && source.attachHeld)
            parts.push(await source.attachHeld(session, item.ref));
        }
        return parts;
      });
      if (!ok) {
        edit.setText(message.text);
        latest.current.onShelfChange(shelf);
      }
    };

    const onKey = (event: KeyboardEvent, isEmpty: boolean): boolean => {
      if (open && (rows.length > 0 || event.key === 'Escape')) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          const step = event.key === 'ArrowDown' ? 1 : -1;
          setActive((a) => (rows.length ? (a + step + rows.length) % rows.length : 0));
          return true;
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          rows[active]?.run();
          return true;
        }
        if (event.key === 'Escape') {
          dismissed.current = trigger?.from ?? null;
          setRows([]);
          setStatus(null);
          return true;
        }
      }
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        void submit();
        return true;
      }
      // History moves while the editor is empty or still holds the prompt
      // it recalled; once the person edits it, the arrows move the caret.
      const prompts = p.prompts;
      const shown = recalled.current === null ? null : prompts[recalled.current];
      if (shown !== null && shown !== editor.current?.read().text) recalled.current = null;
      if (event.key === 'ArrowUp' && (isEmpty || recalled.current !== null) && prompts.length > 0) {
        const next =
          recalled.current === null ? prompts.length - 1 : Math.max(0, recalled.current - 1);
        recalled.current = next;
        editor.current?.setText(prompts[next]!);
        return true;
      }
      if (event.key === 'ArrowDown' && recalled.current !== null) {
        const next = recalled.current + 1;
        if (next >= prompts.length) {
          recalled.current = null;
          editor.current?.clear();
        } else {
          recalled.current = next;
          editor.current?.setText(prompts[next]!);
        }
        return true;
      }
      return false;
    };

    const stop = () => {
      const left = p.interrupt();
      if (left.length === 0) return;
      const now = editor.current?.read().text ?? '';
      editor.current?.setText([...left, now].filter(Boolean).join('\n\n'));
    };

    // A recording that opens after the composer is gone is dropped at once.
    const mounted = useRef(true);
    const opening = useRef(false);
    useEffect(() => {
      mounted.current = true;
      return () => {
        mounted.current = false;
        dictation.current?.cancel();
        dictation.current = null;
      };
    }, []);

    // Ends a dictation: its final words go where it began, in place of
    // the words it showed while the person spoke.
    const finish = (held: Dictation) => {
      dictation.current = null;
      setDictating('transcribing');
      const words = (async () => {
        try {
          editor.current?.settle(await held.stop());
          return true;
        } catch (e) {
          editor.current?.dictating(null);
          setRefused([`Dictation was not transcribed: ${String((e as Error).message ?? e)}`]);
          return false;
        } finally {
          settling.current = null;
          setDictating(null);
        }
      })();
      settling.current = words;
      return words;
    };

    // A first press opens the microphone at the caret's place; a second
    // one ends the dictation, or it ends by itself. The button waits while
    // the microphone opens.
    const dictate = async () => {
      const held = dictation.current;
      if (held) return void finish(held);
      if (!source.dictate || opening.current) return;
      opening.current = true;
      setDictating('opening');
      editor.current?.dictating('');
      let opened: Dictation | null = null;
      try {
        opened = await source.dictate({
          heard: (words) => editor.current?.dictating(words),
          ended: () => {
            if (opened && dictation.current === opened) void finish(opened);
          },
        });
        if (!mounted.current) {
          opened.cancel();
          return;
        }
        dictation.current = opened;
        setDictating('listening');
      } catch (e) {
        if (!mounted.current) return;
        editor.current?.dictating(null);
        setRefused([String((e as Error).message ?? e)]);
        setDictating(null);
      } finally {
        opening.current = false;
      }
    };

    const openAttach = (element: HTMLElement) => {
      setAttach({ key: 'attach', element });
      if (source.connectors) void source.connectors().then(setConnectors, () => setConnectors([]));
    };

    const attachFolder = async (mode: 'read' | 'read-write') => {
      setAttach(null);
      const path = await source.pickFolder?.();
      if (!path) return;
      const session = latest.current.sessionId;
      if (session && source.attachFolder) {
        await source.attachFolder(session, path, mode);
        readRoots();
      } else addToShelf([{ kind: 'folder', path, mode }]);
    };

    const shelfRoots = roots.flatMap((r) =>
      r.kind === 'folder' || r.kind === 'file'
        ? [{ handle: r.handle, path: r.path, kind: r.kind, mode: r.mode }]
        : [],
    );
    const ready =
      !empty ||
      p.shelf.some((i) => i.kind !== 'folder') ||
      dictating === 'listening' ||
      dictating === 'transcribing';
    const running = p.helpers.length + p.programs + p.commands;

    return (
      <Composer
        ref={editor}
        draft={p.draft}
        {...(p.quiet && { quiet: true })}
        onDraftChange={(draft, isEmpty) => {
          setEmpty(isEmpty);
          if (!isEmpty) source.warm(p.target, p.shelf);
          p.onDraftChange(draft);
        }}
        placeholder={p.answerText ? QUESTION : p.answering ? ANSWERING : PLACEHOLDER}
        answering={p.answering && !p.answerText}
        {...(p.answerText && { sendLabel: 'Answer' })}
        running={p.running}
        ready={ready}
        onSend={() => void submit()}
        onStop={stop}
        onKey={onKey}
        onTrigger={(next) => {
          if (!next) dismissed.current = null;
          setTrigger(next);
        }}
        onFiles={take}
        onDictationEdit={() => {
          const held = dictation.current;
          if (held) void finish(held);
        }}
        {...(source.fileIcon && { fileIcon: source.fileIcon })}
        leading={
          <>
            {(source.pickFiles ||
              source.pickFolder ||
              source.connectors ||
              (p.places?.places.length ?? 0) > 0) && (
              <button
                type="button"
                className="hs-composer-tool hs-hovbox"
                aria-label="Attach"
                onClick={(e) => (attach ? setAttach(null) : openAttach(e.currentTarget))}
                {...attachTip.hover}
              >
                <AttachPlusGlyph size={16} />
                {attachTip.tip}
              </button>
            )}
            {p.leading}
          </>
        }
        models={p.models}
        dock={
          (p.dock || running > 0 || (open && (rows.length > 0 || status))) && (
            <>
              {p.dock}
              {running > 0 && (
                <WorkBanner
                  helpers={p.helpers.length}
                  programs={p.programs}
                  commands={p.commands}
                  onView={p.viewWork}
                  onStop={p.stopWork}
                />
              )}
              {open && (rows.length > 0 || status) && (
                <ComposerMenu rows={rows} active={active} onActive={setActive} status={status} />
              )}
            </>
          )
        }
        shelf={
          <Shelf
            items={p.shelf}
            folders={shelfRoots}
            context={p.context?.chips ?? []}
            place={p.places?.places.find((place) => place.id === p.places?.current) ?? null}
            onRemovePlace={() => p.places?.pick(null)}
            refused={p.refused ? [...refused, ...p.refused] : refused}
            onRemove={(item) =>
              p.onShelfChange(p.shelf.filter((i) => shelfKey(i) !== shelfKey(item)))
            }
            onRemoveContext={(chip) => p.context?.remove(chip)}
          />
        }
        tools={
          <>
            {p.sessionId && source.harness && source.compact && (
              <ContextRing
                ref={ring}
                session={p.sessionId}
                version={p.version}
                running={p.running}
                harness={source.harness}
                compact={source.compact}
                {...(source.modelLabel && { modelLabel: source.modelLabel })}
              />
            )}
            {source.dictate && (
              <button
                type="button"
                className="hs-composer-tool hs-hovbox"
                aria-label={dictateLabel}
                data-state={dictating ?? undefined}
                disabled={dictating === 'opening' || dictating === 'transcribing'}
                onClick={() => void dictate()}
                {...dictateTip.hover}
              >
                {dictating === 'listening' ? (
                  <DictatingGlyph size={16} />
                ) : (
                  <DictateGlyph size={16} />
                )}
                {dictateTip.tip}
              </button>
            )}
            {attach && (
              <MenuSurface
                anchor={attach}
                dir="up"
                align="left"
                keyboard
                onDismiss={() => setAttach(null)}
              >
                {source.pickFiles && (
                  <MItem
                    icon={<FileAddGlyph size={14} />}
                    label="Files…"
                    onClick={() => {
                      setAttach(null);
                      if (source.pickFiles) took(source.pickFiles(latest.current.sessionId));
                    }}
                  />
                )}
                {source.pickFolder && source.attachFolder && (
                  <MSub icon={<FolderAddGlyph size={14} />} label="A folder">
                    <MItem label="Read only…" onClick={() => void attachFolder('read')} />
                    <MItem
                      label="Read and write…"
                      onClick={() => void attachFolder('read-write')}
                    />
                  </MSub>
                )}
                {p.places && p.places.places.length > 0 && (
                  <MSub icon={<FileSearchGlyph size={14} />} label="Search in">
                    <MItem
                      icon={<AppsGlyph size={14} />}
                      label="All places"
                      checked={p.places.current === null}
                      onClick={() => {
                        setAttach(null);
                        p.places?.pick(null);
                      }}
                    />
                    {p.places.places.map((place) => (
                      <MItem
                        key={place.id}
                        icon={
                          place.path === undefined ? (
                            <ThisDeviceGlyph size={14} />
                          ) : (
                            <FolderGlyph size={14} />
                          )
                        }
                        label={place.name}
                        checked={p.places?.current === place.id}
                        onClick={() => {
                          setAttach(null);
                          p.places?.pick(place.id);
                        }}
                      />
                    ))}
                  </MSub>
                )}
                {connectors.length > 0 && <MSection>Connectors</MSection>}
                {connectors.map((c) => (
                  <MItem
                    key={c.id}
                    icon={<PlugGlyph size={14} />}
                    label={c.name}
                    onClick={() => {
                      const on = !c.on;
                      setConnectors((all) => all.map((x) => (x.id === c.id ? { ...x, on } : x)));
                      void source.setConnector?.(c.id, on);
                    }}
                    trailing={<Toggle checked={c.on} aria-label={`${c.name} for this app`} />}
                  />
                ))}
                {source.manageConnectors && (
                  <MItem
                    label="Manage connectors"
                    onClick={() => {
                      setAttach(null);
                      source.manageConnectors?.();
                    }}
                  />
                )}
              </MenuSurface>
            )}
          </>
        }
      />
    );
  },
);
