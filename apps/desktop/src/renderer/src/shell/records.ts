/**
 * What the window keeps of each conversation across restarts, one record
 * per conversation in `localStorage`, for the hundred used last. A record
 * goes when its conversation is deleted.
 */
import type { ChatRecord, ChatRecords } from '@hearthscale/ui';

const PREFIX = 'shell:mem:';
const KEPT = 100;

interface Stored extends ChatRecord {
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

export const chatRecords: ChatRecords = {
  read: (session) => {
    const stored = read(session);
    return stored ? { open: stored.open, scroll: stored.scroll } : null;
  },
  write: (session, record) => {
    localStorage.setItem(PREFIX + session, JSON.stringify({ ...record, at: Date.now() }));
    trim();
  },
};

export function dropRecord(session: string): void {
  localStorage.removeItem(PREFIX + session);
}
