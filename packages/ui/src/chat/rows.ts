/**
 * The transcript's rows, folded from a session's entries: a prompt, and a
 * reply with what its turn ended on. Only the leaf path is drawn; the
 * whole log answers which prompts share a parent, for the branch pager.
 */
import type { AgentStop, Entry, Usage } from '@hearthscale/contract';

export interface UserRow {
  kind: 'user';
  id: string;
  parent: string | null;
  at: string;
  text: string;
}

export interface AgentRow {
  kind: 'agent';
  id: string;
  parent: string | null;
  turn: string;
  at: string;
  text: string;
  reasoning: string;
  stop: AgentStop;
  error?: string;
  usage?: Usage;
  model: string;
  /** From the prompt to this reply, in milliseconds. */
  workedMs?: number;
}

export type Row = UserRow | AgentRow;

/** The text of a prompt: its text parts, one per line. */
export function promptText(entry: Extract<Entry, { type: 'user.message' }>): string {
  return entry.parts.map((p) => (p.kind === 'text' ? p.text : `[${p.name}]`)).join('\n');
}

/** The leaf path as rows. A reply that carried nothing and ended cleanly
 *  is left out; one that ended on a refusal, an error, a cancel or an
 *  interruption is kept, because the ending is what the row says. */
export function rowsOf(path: Entry[]): Row[] {
  const rows: Row[] = [];
  let promptAt: string | null = null;
  for (const entry of path) {
    if (entry.type === 'user.message') {
      promptAt = entry.at;
      rows.push({
        kind: 'user',
        id: entry.id,
        parent: entry.parent,
        at: entry.at,
        text: promptText(entry),
      });
      continue;
    }
    if (entry.type !== 'agent.message') continue;
    const text = entry.parts
      .filter((p) => p.kind === 'text')
      .map((p) => p.text)
      .join('');
    const reasoning = entry.parts
      .filter((p) => p.kind === 'reasoning')
      .map((p) => p.text)
      .join('');
    if (!text && !reasoning && entry.stop === 'end_turn') continue;
    rows.push({
      kind: 'agent',
      id: entry.id,
      parent: entry.parent,
      turn: entry.turn,
      at: entry.at,
      text,
      reasoning,
      stop: entry.stop,
      ...(entry.error && { error: entry.error }),
      ...(entry.usage && { usage: entry.usage }),
      model: entry.model,
      ...(promptAt && { workedMs: Math.max(0, Date.parse(entry.at) - Date.parse(promptAt)) }),
    });
    promptAt = null;
  }
  return rows;
}

const isTree = (e: Entry): e is Entry & { parent: string | null } => 'parent' in e;

/** The prompts that share a parent with one prompt, oldest first: the
 *  branches the pager steps through. */
export function siblingsOf(tree: Entry[], id: string): Entry[] {
  const me = tree.find((e) => e.id === id);
  if (!me || !isTree(me)) return [];
  return tree
    .filter((e) => e.type === 'user.message' && e.parent === me.parent)
    .sort((a, b) => a.at.localeCompare(b.at));
}

/** The newest leaf under an entry: where a branch switch lands. */
export function newestLeafUnder(tree: Entry[], id: string): string {
  let cursor = id;
  for (;;) {
    const children = tree
      .filter((e) => isTree(e) && e.parent === cursor)
      .sort((a, b) => a.at.localeCompare(b.at));
    const last = children.at(-1);
    if (!last) return cursor;
    cursor = last.id;
  }
}

/** The branch tip a path holds: its last tree entry. */
export function leafOf(path: Entry[]): string | null {
  for (let i = path.length - 1; i >= 0; i--) {
    const entry = path[i]!;
    if (isTree(entry)) return entry.id;
  }
  return null;
}

/** The turn a loaded path holds open, and the text its last streamed
 *  part kept, for a session opened while its turn runs. */
export function openTurnOf(
  all: Entry[],
): { turn: string; text: string; reasoning: string; since: string } | null {
  let open: { turn: string; since: string } | null = null;
  let text = '';
  for (const entry of all) {
    if (entry.type === 'turn.started') open = { turn: entry.turn, since: entry.at };
    if (entry.type === 'turn.finished' && open?.turn === entry.turn) open = null;
    if (entry.type === 'agent.part' && open && entry.turn === open.turn) text = entry.text;
    if (entry.type === 'agent.message' && open && entry.turn === open.turn) text = '';
  }
  return open ? { ...open, text, reasoning: '' } : null;
}
