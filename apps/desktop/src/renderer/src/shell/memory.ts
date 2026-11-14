/**
 * What the window keeps of each conversation its tabs show: the
 * composer's draft and shelf, and the model a new conversation runs on,
 * the level it thinks at and the place of the file index its search keeps
 * to; read from and written to the window's records (`records.ts`).
 */
import { useCallback, useRef, useState } from 'react';
import type { Reasoning } from '@hearthscale/contract';
import { shelfKey, type ChatDraft, type ShelfItem } from '@hearthscale/ui';
import { client } from '../platform.ts';
import { givePlace, searchesFiles } from './composer.ts';
import { dropKey, type PlatformState } from './platform.ts';
import { dropRecord, readShellRecord, writeComposer } from './records.ts';
import type { SessionsState } from './sessions.tsx';
import type { AppTab } from './workspace/model.ts';
import type { WorkspaceHook } from './workspace/useWorkspace.ts';

/** How long the composer rests before its record is written. */
const RECORD_DELAY_MS = 400;

interface SessionMemory {
  /** The composer's draft and shelf, read from the window's record the
   *  first time a tab shows the conversation. */
  draft?: ChatDraft | null;
  shelf?: ShelfItem[];
  /** The card the next message runs on, chosen before the session exists. */
  model?: string;
  /** The level the next message thinks at, chosen before the session
   *  exists. */
  reasoning?: Reasoning;
  /** The place of the file index the search keeps to, chosen before the
   *  session exists. */
  place?: string;
}

/** The key a tab's conversation is kept under: the session, or the new
 *  conversation of its app until the first message. */
export const keyOf = (tab: Pick<AppTab, 'app' | 'session'>) => tab.session ?? `new:${tab.app}`;

/** A conversation's memory, read from the window's record the first time
 *  the window needs it. */
function recalled(memory: Record<string, SessionMemory>, key: string): SessionMemory {
  const held = memory[key];
  return held?.shelf === undefined ? { ...readShellRecord(key), ...held } : held;
}

export function useMemory({
  platform,
  sessions,
  workspace,
}: {
  platform: PlatformState;
  sessions: SessionsState;
  workspace: WorkspaceHook;
}) {
  const { refreshSessions } = platform;
  const { selSession, selAppId } = sessions;
  const [memory, setMemory] = useState<Record<string, SessionMemory>>({});
  const memoryRef = useRef(memory);
  memoryRef.current = memory;
  const memKey = selSession ?? `new:${selAppId}`;
  const shown = [
    memKey,
    ...Object.values(workspace.state.tabs).flatMap((t) => (t.kind === 'app' ? [keyOf(t)] : [])),
  ];
  const unread = shown.filter((key) => memory[key]?.shelf === undefined);
  if (unread.length > 0) {
    setMemory((m) => {
      const next = { ...m };
      for (const key of unread) next[key] = recalled(m, key);
      return next;
    });
  }
  /** A conversation's memory as a chat draws it: what the window holds,
   *  else its record. */
  const heldOf = (key: string): SessionMemory => recalled(memory, key);
  const composerTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  /** Writes a composer's record once it rests. */
  const keepComposer = (key: string) => {
    clearTimeout(composerTimers.current.get(key));
    composerTimers.current.set(
      key,
      setTimeout(() => {
        composerTimers.current.delete(key);
        const held = memoryRef.current[key];
        if (held) writeComposer(key, { draft: held.draft ?? null, shelf: held.shelf ?? [] });
      }, RECORD_DELAY_MS),
    );
  };
  const setDraftOf = (key: string, draft: ChatDraft) => {
    setMemory((m) => ({ ...m, [key]: { ...(m[key] ?? {}), draft } }));
    keepComposer(key);
  };
  const setDraft = (draft: ChatDraft) => setDraftOf(memKey, draft);
  /** Changes the shelf of one conversation. */
  const patchShelfOf = (key: string, change: (items: ShelfItem[]) => ShelfItem[]) => {
    setMemory((m) => {
      const held = m[key]?.shelf ?? [];
      const next = change(held);
      return next === held ? m : { ...m, [key]: { ...(m[key] ?? {}), shelf: next } };
    });
    keepComposer(key);
  };
  const addToShelfOf = (key: string, items: ShelfItem[]) =>
    patchShelfOf(key, (held) => {
      const known = new Set(held.map(shelfKey));
      const fresh = items.filter((i) => !known.has(shelfKey(i)));
      return fresh.length ? [...held, ...fresh] : held;
    });
  /** Adds to the shelf of the conversation on screen. */
  const addToShelf = (items: ShelfItem[]) => addToShelfOf(memKey, items);
  const draftRef = useRef(setDraft);
  draftRef.current = setDraft;
  /** The card picked for an app's new conversation before its first
   *  message. */
  const pickedFor = useCallback(
    (app: string) => memoryRef.current[keyOf({ app, session: null })]?.model,
    [],
  );

  /** A new conversation of an app, made with its first message: the
   *  draft and the shelf ride that message, the card, the thinking level
   *  and the search place picked for it are set on it, and the new
   *  conversation's record goes. */
  const createSession = async (app: string, project?: string): Promise<string> => {
    const s = await client.sessions.create({ app, ...(project && { project }) });
    const unsaved = keyOf({ app, session: null });
    const chosen = pickedFor(app);
    const reasoning = memoryRef.current[unsaved]?.reasoning;
    const record = platform.apps.find((a) => a.id === app);
    const place = record && searchesFiles(record) ? memoryRef.current[unsaved]?.place : undefined;
    if (chosen || reasoning || place) {
      await client.sessions
        .patch(s.id, {
          ...(chosen && { model: chosen }),
          ...(reasoning && { reasoning }),
          ...(place && { place }),
        })
        .catch(() => {});
    }
    if (place) await givePlace(s.id, place).catch(() => {});
    await refreshSessions();
    dropRecord(unsaved);
    setMemory((m) => ({ ...dropKey(m, unsaved), [s.id]: { draft: null, shelf: [] } }));
    return s.id;
  };
  return {
    memory,
    setMemory,
    keepComposer,
    setDraftOf,
    patchShelfOf,
    addToShelf,
    draftRef,
    heldOf,
    pickedFor,
    createSession,
  };
}

export type MemoryState = ReturnType<typeof useMemory>;
