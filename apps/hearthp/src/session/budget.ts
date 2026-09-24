/**
 * Budgets: the limits of a session and its ancestors, and the room
 * running requests reserve under them. A root session's tree is one
 * ledger: a request charged to a descendant counts against the root's
 * limits and against each ancestor's own limit down to the session that
 * runs it. A request reserves its input estimate plus its longest reply
 * before it starts and one round when it is a loop request; concurrent
 * children wait on each other's reservations rather than overspend; a
 * settled request replaces its reservation with what the runtime
 * reported. A reservation lost to a crash charges nothing, because it
 * lives in memory only.
 */
import type { Budget } from '@hearthscale/contract';
import type { SessionStore } from './store/store.ts';

export interface Reservation {
  session: string;
  tokens: number;
  rounds: number;
}

/** What a session's tree has spent and reserved, against its limits. */
interface Ledger {
  budget: Budget;
  spentTokens: number;
  spentRounds: number;
  reservedTokens: number;
  reservedRounds: number;
}

export class Budgets {
  private readonly reservations = new Set<Reservation>();
  private readonly waiters = new Set<() => void>();

  constructor(private readonly store: SessionStore) {}

  /** The session, its parent, and so on up to the root. */
  private lineage(sessionId: string): string[] {
    const out: string[] = [];
    let cursor: string | null = sessionId;
    while (cursor) {
      out.push(cursor);
      const summary = this.store.summary(cursor);
      cursor = summary?.spawnedBy ?? null;
      if (out.includes(cursor ?? '')) break;
    }
    return out;
  }

  /** Every session under one, itself included. */
  private tree(sessionId: string): string[] {
    const out = [sessionId];
    for (let i = 0; i < out.length; i++) {
      for (const child of this.store.list({ spawnedBy: out[i]! })) out.push(child.id);
    }
    return out;
  }

  private ledger(sessionId: string): Ledger {
    const summary = this.store.summary(sessionId);
    const tree = new Set(this.tree(sessionId));
    let spentTokens = 0;
    let spentRounds = 0;
    for (const id of tree) {
      const s = this.store.summary(id);
      if (!s) continue;
      spentTokens += s.spent.tokens;
      spentRounds += s.spent.rounds;
    }
    let reservedTokens = 0;
    let reservedRounds = 0;
    for (const r of this.reservations) {
      if (!tree.has(r.session)) continue;
      reservedTokens += r.tokens;
      reservedRounds += r.rounds;
    }
    return {
      budget: summary?.budget ?? {},
      spentTokens,
      spentRounds,
      reservedTokens,
      reservedRounds,
    };
  }

  /** What one session's tree has reserved right now. */
  reservedOf(sessionId: string): number {
    let sum = 0;
    const tree = new Set(this.tree(sessionId));
    for (const r of this.reservations) if (tree.has(r.session)) sum += r.tokens;
    return sum;
  }

  /**
   * Reserves room for a request on every ancestor's limit, waiting while
   * other reservations hold the room, and answers the reservation; or
   * answers what ran out, `tokens` or `rounds`, when the limit cannot hold
   * the request even with every reservation released. The signal ends the
   * wait.
   */
  async reserve(
    sessionId: string,
    tokens: number,
    rounds: number,
    signal: AbortSignal,
  ): Promise<Reservation | 'tokens' | 'rounds'> {
    for (;;) {
      let wait = false;
      for (const id of this.lineage(sessionId)) {
        const l = this.ledger(id);
        if (l.budget.rounds !== undefined) {
          if (l.spentRounds + rounds > l.budget.rounds) return 'rounds';
          if (l.spentRounds + l.reservedRounds + rounds > l.budget.rounds) wait = true;
        }
        if (l.budget.tokens !== undefined) {
          // The request must leave room for its input and one output token.
          if (l.spentTokens + tokens > l.budget.tokens) return 'tokens';
          if (l.spentTokens + l.reservedTokens + tokens > l.budget.tokens) wait = true;
        }
      }
      if (!wait) {
        const reservation: Reservation = { session: sessionId, tokens, rounds };
        this.reservations.add(reservation);
        return reservation;
      }
      if (signal.aborted) return 'tokens';
      await new Promise<void>((resolve) => {
        const wake = () => {
          this.waiters.delete(wake);
          signal.removeEventListener('abort', wake);
          resolve();
        };
        this.waiters.add(wake);
        signal.addEventListener('abort', wake, { once: true });
      });
    }
  }

  /** Releases a reservation; what the request cost is in the log by now. */
  settle(reservation: Reservation): void {
    this.reservations.delete(reservation);
    for (const wake of [...this.waiters]) wake();
  }
}
