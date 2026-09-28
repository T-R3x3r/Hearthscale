/**
 * What the window keeps of each conversation across restarts, one record
 * per conversation in `localStorage`, for the hundred used last: the
 * draft and the shelf of its composer, its right panel, the groups the
 * person opened and where they read. A new conversation's screen keeps
 * its record under `new:<app>` until the first message. A realm chat's
 * records are kept apart under `realm:`. A record goes when its
 * conversation is deleted.
 */
import type { ChatDraft, ChatRecord, ChatRecords, PanelState, ShelfItem } from '@hearthscale/ui';
import { client } from '../platform.ts';

const PREFIX = 'shell:mem:';
const KEPT = 100;

/** A composer's part of the record. */
interface ComposerRecord {
  draft: ChatDraft | null;
  shelf: ShelfItem[];
}

interface Stored extends Partial<ChatRecord>, Partial<ComposerRecord> {
  panel?: PanelState;
  /** When the record was written, which decides the ones let go. */
  at: number;
}

function read(key: string): Stored | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}

/** Lets the oldest records go once more than the kept number are held. */
function trim(): void {
  const held: { key: string; at: number }[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const name = localStorage.key(i);
    if (!name?.startsWith(PREFIX)) continue;
    const key = name.slice(PREFIX.length);
    held.push({ key, at: read(key)?.at ?? 0 });
  }
  if (held.length <= KEPT) return;
  held.sort((a, b) => a.at - b.at);
  for (const { key } of held.slice(0, held.length - KEPT)) localStorage.removeItem(PREFIX + key);
}

function write(
  key: string,
  patch: Partial<ChatRecord & ComposerRecord> & { panel?: PanelState },
): void {
  localStorage.setItem(PREFIX + key, JSON.stringify({ ...read(key), ...patch, at: Date.now() }));
  trim();
}

export const chatRecords: ChatRecords = {
  read: (session) => {
    const stored = read(session);
    return stored?.open && stored.scroll !== undefined
      ? { open: stored.open, scroll: stored.scroll }
      : null;
  },
  write: (session, record) => write(session, record),
};

/** A conversation's composer and, once it was opened, its panel. */
export function readShellRecord(key: string): ComposerRecord & { panel?: PanelState } {
  const stored = read(key);
  return {
    draft: stored?.draft ?? null,
    shelf: stored?.shelf ?? [],
    ...(stored?.panel && { panel: stored.panel }),
  };
}

export function writePanel(key: string, panel: PanelState): void {
  write(key, { panel });
}

/** Keeps a composer's draft and shelf; a held file that does not last a
 *  restart is left out. */
export function writeComposer(key: string, record: ComposerRecord): void {
  write(key, {
    draft: record.draft,
    shelf: record.shelf.filter((item) => item.kind !== 'held' || item.lasting),
  });
}

export function dropRecord(key: string): void {
  localStorage.removeItem(PREFIX + key);
  localStorage.removeItem(`${PREFIX}realm:${key}`);
}

/** What a realm chat keeps of one conversation. */
export type RealmRecord = ChatRecord & ComposerRecord;

const SESSION_ID = /^[0-9a-f-]{36}$/i;

/** Where a realm chat keeps its drafts and reading places, by key. */
export interface RealmRecords {
  read(key: string): Promise<RealmRecord | null>;
  write(key: string, record: RealmRecord): Promise<void>;
}

/** One app's realm chat records: `new` for its unsaved screen, else a
 *  conversation of that app, and nothing else the page names. */
export function realmRecords(app: string): RealmRecords {
  const owned = new Map<string, Promise<boolean>>();
  const owns = (key: string) => {
    if (key === 'new') return Promise.resolve(true);
    if (!SESSION_ID.test(key)) return Promise.resolve(false);
    let known = owned.get(key);
    if (!known) {
      known = client.sessions.get(key).then(
        (summary) => summary.app === app,
        () => false,
      );
      owned.set(key, known);
    }
    return known;
  };
  const stored = (key: string) => `realm:${key === 'new' ? `new:${app}` : key}`;
  return {
    read: async (key) => {
      if (!(await owns(key))) return null;
      const held = read(stored(key));
      return held
        ? {
            draft: held.draft ?? null,
            shelf: held.shelf ?? [],
            open: held.open ?? [],
            scroll: held.scroll ?? 'end',
          }
        : null;
    },
    write: async (key, record) => {
      if (await owns(key)) write(stored(key), record);
    },
  };
}
