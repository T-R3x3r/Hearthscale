/**
 * What the window keeps of each conversation: the composer's draft and
 * shelf, the model a new conversation runs on, and the right panel; read
 * from and written to the window's records (`records.ts`).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  PANEL_DEFAULT,
  shelfKey,
  type ChatDraft,
  type PanelChange,
  type PanelState,
  type ShelfItem,
} from '@hearthscale/ui';
import { client } from '../platform.ts';
import { takePaths } from './attach.ts';
import { dropKey, type PlatformState } from './platform.ts';
import { dropRecord, readShellRecord, writeComposer, writePanel } from './records.ts';
import type { SessionsState } from './sessions.tsx';

/** How long the composer rests before its record is written. */
const RECORD_DELAY_MS = 400;

interface SessionMemory {
  /** The composer's draft and shelf, read from the window's record the
   *  first time the conversation shows. */
  draft?: ChatDraft | null;
  shelf?: ShelfItem[];
  /** The card the next message runs on, chosen before the session exists. */
  model?: string;
  /** The right panel's tabs and width. */
  panel?: PanelState;
}

/** A conversation's memory, read from the window's record the first time
 *  the window needs it: to show the conversation, or to change its panel
 *  while it is off screen. */
export function recalled(memory: Record<string, SessionMemory>, key: string): SessionMemory {
  const held = memory[key];
  return held?.shelf === undefined ? { ...readShellRecord(key), ...held } : held;
}

export function useMemory({
  platform,
  sessions,
}: {
  platform: PlatformState;
  sessions: SessionsState;
}) {
  const { refreshSessions } = platform;
  const { selSession, selAppId, pendingProject, setSelSession } = sessions;
  const [memory, setMemory] = useState<Record<string, SessionMemory>>({});
  const memoryRef = useRef(memory);
  memoryRef.current = memory;
  const memKey = selSession ?? `new:${selAppId}`;
  if (memory[memKey]?.shelf === undefined) {
    setMemory((m) => ({ ...m, [memKey]: recalled(m, memKey) }));
  }
  // Each conversation's panel is written to the record once it rests,
  // whoever changed it: the person, an app's page or an agent.
  const writtenPanels = useRef(new Map<string, PanelState>());
  useEffect(() => {
    const timer = setTimeout(() => {
      for (const [key, held] of Object.entries(memory)) {
        if (!held.panel || writtenPanels.current.get(key) === held.panel) continue;
        writtenPanels.current.set(key, held.panel);
        writePanel(key, held.panel);
      }
    }, RECORD_DELAY_MS);
    return () => clearTimeout(timer);
  }, [memory]);
  const mem = memory[memKey] ?? {};
  const patchMem = (patch: SessionMemory) =>
    setMemory((m) => ({ ...m, [memKey]: { ...(m[memKey] ?? {}), ...patch } }));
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
  const setDraft = (draft: ChatDraft) => {
    patchMem({ draft });
    keepComposer(memKey);
  };
  /** Changes the shelf of the conversation on screen. */
  const patchShelf = (change: (items: ShelfItem[]) => ShelfItem[]) => {
    const key = memKey;
    setMemory((m) => {
      const held = m[key]?.shelf ?? [];
      const next = change(held);
      return next === held ? m : { ...m, [key]: { ...(m[key] ?? {}), shelf: next } };
    });
    keepComposer(key);
  };
  const addToShelf = (items: ShelfItem[]) =>
    patchShelf((held) => {
      const known = new Set(held.map(shelfKey));
      const fresh = items.filter((i) => !known.has(shelfKey(i)));
      return fresh.length ? [...held, ...fresh] : held;
    });
  /** Hands a file the panel names to the next message. */
  const attachFromPanel = (path: string) =>
    void takePaths(selSession, [path]).then(({ items }) => addToShelf(items));

  const panelState = mem.panel ?? PANEL_DEFAULT;
  const memKeyRef = useRef(memKey);
  memKeyRef.current = memKey;
  /** Changes the panel of one conversation, reading the panel as it
   *  stands when the change applies, so changes made in one moment all
   *  hold. */
  const patchPanelOf = useCallback((key: string, change: PanelChange) => {
    setMemory((m) => {
      const held = recalled(m, key);
      const panel = held.panel ?? PANEL_DEFAULT;
      const patch = typeof change === 'function' ? change(panel) : change;
      return { ...m, [key]: { ...held, panel: { ...panel, ...patch } } };
    });
  }, []);
  /** Changes the panel of the conversation on screen. */
  const patchPanel = useCallback(
    (change: PanelChange) => patchPanelOf(memKeyRef.current, change),
    [patchPanelOf],
  );
  const draftRef = useRef(setDraft);
  draftRef.current = setDraft;

  const ensureSession = async () => {
    if (selSession) return selSession;
    if (!selAppId) throw new Error('no app to open a session in');
    const s = await client.sessions.create({
      app: selAppId,
      ...(pendingProject && { project: pendingProject }),
    });
    const unsaved = `new:${selAppId}`;
    const chosen = memory[unsaved]?.model;
    if (chosen) await client.sessions.patch(s.id, { model: chosen }).catch(() => {});
    await refreshSessions();
    // The draft and the shelf ride the message that creates the session;
    // the panel moves to the session, and the unsaved screen's record goes.
    const panel = memoryRef.current[unsaved]?.panel;
    dropRecord(unsaved);
    writtenPanels.current.delete(unsaved);
    setMemory((m) => ({
      ...dropKey(m, unsaved),
      [s.id]: { draft: null, shelf: [], ...(panel && { panel }) },
    }));
    setSelSession(s.id);
    return s.id;
  };
  return {
    memory,
    setMemory,
    memoryRef,
    memKey,
    writtenPanels,
    mem,
    keepComposer,
    setDraft,
    patchShelf,
    addToShelf,
    attachFromPanel,
    panelState,
    patchPanelOf,
    patchPanel,
    draftRef,
    ensureSession,
  };
}

export type MemoryState = ReturnType<typeof useMemory>;
