/**
 * What the window keeps of each conversation across restarts, one record
 * per conversation in `localStorage`, for the hundred used last: the
 * draft and the shelf of its composer, the groups the person opened and
 * where they read. A new conversation's screen keeps
 * its record under `new:<app>` until the first message. A record goes
 * when its conversation is deleted.
 */
import type { ChatDraft, ChatRecord, ChatRecords, ShelfItem } from '@hearthscale/ui';

const PREFIX = 'shell:mem:';
const KEPT = 100;

/** A composer's part of the record. */
interface ComposerRecord {
  draft: ChatDraft | null;
  shelf: ShelfItem[];
}

interface Stored extends Partial<ChatRecord>, Partial<ComposerRecord> {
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

function write(key: string, patch: Partial<ChatRecord & ComposerRecord>): void {
  localStorage.setItem(PREFIX + key, JSON.stringify({ ...read(key), ...patch, at: Date.now() }));
  trim();
}

export const chatRecords: ChatRecords = {
  read: (session) => {
    const stored = read(session);
    const scroll = stored?.scroll;
    const place =
      scroll === 'end' ||
      (typeof scroll === 'object' &&
        typeof scroll.row === 'string' &&
        typeof scroll.offset === 'number');
    return stored?.open && scroll && place ? { open: stored.open, scroll } : null;
  },
  write: (session, record) => write(session, record),
};

/** A conversation's composer. */
export function readShellRecord(key: string): ComposerRecord {
  const stored = read(key);
  return { draft: stored?.draft ?? null, shelf: stored?.shelf ?? [] };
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
}
