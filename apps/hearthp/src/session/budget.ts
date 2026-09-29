/**
 * Budgets: the limits of a turn, and the room running requests reserve
 * under them. A turn runs under the budget its agent declares, read from
 * the manifest when the turn starts, and everything its session's tree
 * spends from that start on counts against it: the turn's requests, the
 * calls' bodies, the descriptions of its pictures, its compaction, and its
 * helpers' work; an Auto review is not charged. A request charged
 * to a helper counts against the helper's own turn and against the
 * newest turn of the session that started it. A request reserves its
 * input estimate plus its longest reply before it starts and one round
 * when it is a loop request; concurrent requests wait on each other's
 * reservations rather than overspend; a settled request replaces its
 * reservation with what the runtime reported. The first request of a turn
 * is held to the limits of the turns above it only, so every turn makes
 * at least one request.
 *
 * The turns and the reservations live in memory. After a restart a
 * resumed turn counts from the resume, a helper whose parent has run no
 * turn since then is held to its own limits only, and a reservation lost
 * to a crash charges nothing.
 */
import type { Budget } from '@hearthscale/contract';
import type { SessionStore } from './store/store.ts';

export interface Reservation {
  session: string;
  tokens: number;
  rounds: number;
}

/** What a session's tree spent, by the log. */
interface Spent {
  tokens: number;
  rounds: number;
}

/** A session's newest turn: its limits, what its tree had spent when it
 *  started, and whether it has reserved a request. */
interface Turn {
  budget: Budget;
  start: Spent;
  requested: boolean;
}

export class Budgets {
  private readonly reservations = new Set<Reservation>();
  private readonly waiters = new Set<() => void>();
  private readonly turns = new Map<string, Turn>();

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
    return [sessionId, ...this.store.helpers(sessionId).map((s) => s.id)];
  }

  private spentOf(sessionId: string): Spent {
    const spent: Spent = { tokens: 0, rounds: 0 };
    for (const id of this.tree(sessionId)) {
      const s = this.store.summary(id);
      if (!s) continue;
      spent.tokens += s.spent.tokens;
      spent.rounds += s.spent.rounds;
    }
    return spent;
  }

  /** Starts a session's turn under its agent's budget: what the session's
   *  tree spends from here on counts against it. */
  begin(sessionId: string, budget: Budget): void {
    this.turns.set(sessionId, { budget, start: this.spentOf(sessionId), requested: false });
  }

  /** Drops the turn held for a deleted session. */
  forget(sessionId: string): void {
    this.turns.delete(sessionId);
  }

  private reservedIn(sessionId: string): Spent {
    const reserved: Spent = { tokens: 0, rounds: 0 };
    const tree = new Set(this.tree(sessionId));
    for (const r of this.reservations) {
      if (!tree.has(r.session)) continue;
      reserved.tokens += r.tokens;
      reserved.rounds += r.rounds;
    }
    return reserved;
  }

  /** What one session's tree has reserved right now. */
  reservedOf(sessionId: string): number {
    return this.reservedIn(sessionId).tokens;
  }

  /**
   * Reserves room for a request under the turn of the session and of
   * each ancestor, waiting while other reservations hold the room, and
   * answers the reservation; or answers what ran out, `tokens` or
   * `rounds`, when a turn's limit cannot hold the request even with every
   * reservation released. The session's own turn holds every request but
   * its first. The signal ends the wait.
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
        const turn = this.turns.get(id);
        if (!turn) continue;
        if (id === sessionId && !turn.requested) continue;
        const now = this.spentOf(id);
        const spentTokens = now.tokens - turn.start.tokens;
        const spentRounds = now.rounds - turn.start.rounds;
        const reserved = this.reservedIn(id);
        const { budget } = turn;
        if (budget.rounds !== undefined) {
          if (spentRounds + rounds > budget.rounds) return 'rounds';
          if (spentRounds + reserved.rounds + rounds > budget.rounds) wait = true;
        }
        if (budget.tokens !== undefined) {
          // The request must fit its input and its longest reply.
          if (spentTokens + tokens > budget.tokens) return 'tokens';
          if (spentTokens + reserved.tokens + tokens > budget.tokens) wait = true;
        }
      }
      if (!wait) {
        const reservation: Reservation = { session: sessionId, tokens, rounds };
        this.reservations.add(reservation);
        const own = this.turns.get(sessionId);
        if (own) own.requested = true;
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
