/**
 * The composer's own commands, one row each: what `/` lists before the
 * skills. A command runs on Enter and sends no message.
 */

/** What a command can reach in the chat it runs in. */
export interface CommandContext {
  /** Folds the history now, as the context ring's Compact does. */
  compact(): void;
  /** Forks the conversation at its last answer and opens the fork. */
  fork(): void;
}

/** What a command's readiness reads of the chat and its host. */
interface CommandState {
  session: boolean;
  answered: boolean;
  running: boolean;
  canCompact: boolean;
  canFork: boolean;
}

interface ComposerCommand {
  name: string;
  words: string;
  run(context: CommandContext): void;
  /** Whether the command can run in the chat as it stands. */
  ready(state: CommandState): boolean;
}

export const COMMANDS: readonly ComposerCommand[] = [
  {
    name: 'compact',
    words: 'Compact the conversation now',
    run: (c) => c.compact(),
    ready: (s) => s.canCompact && s.session && !s.running,
  },
  {
    name: 'fork',
    words: 'Continue from the last answer in a new conversation',
    run: (c) => c.fork(),
    ready: (s) => s.canFork && s.answered && !s.running,
  },
];

/** How well one string answers a query: exact, then prefix, then a hit
 *  at a word boundary, then a plain substring, then the letters in order;
 *  0 for no match. */
function tier(text: string, query: string): number {
  if (text === query) return 5;
  if (text.startsWith(query)) return 4;
  const at = text.indexOf(query);
  if (at > 0) return /[-_/. ]/.test(text[at - 1]!) ? 3 : 2;
  let from = 0;
  for (const letter of query) {
    const next = text.indexOf(letter, from);
    if (next < 0) return 0;
    from = next + 1;
  }
  return 1;
}

/** Rows a query names, best first: a match on the name always outranks a
 *  match on the description. */
export function rank<T>(
  rows: readonly T[],
  query: string,
  name: (row: T) => string,
  description: (row: T) => string,
): T[] {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return [...rows];
  return rows
    .map((row) => {
      const named = tier(name(row).toLowerCase(), wanted);
      return { row, score: named > 0 ? named + 5 : tier(description(row).toLowerCase(), wanted) };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || name(a.row).localeCompare(name(b.row)))
    .map((s) => s.row);
}
