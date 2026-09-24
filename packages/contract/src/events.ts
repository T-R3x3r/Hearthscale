/**
 * What `GET /events` carries: every durable entry as it is appended, and
 * the transient frames that never enter a log.
 */
import type { AppState, Entry } from './session.ts';

export type PlatformEvent =
  | { type: 'entry'; entry: Entry }
  | {
      type: 'text.delta';
      session: string;
      turn: string;
      partId: string;
      delta: string;
      reasoning?: true;
    }
  | { type: 'session.changed'; session: string }
  | { type: 'session.deleted'; id: string }
  | { type: 'app.changed'; id: string; state: AppState; available: boolean; reason?: string }
  | { type: 'grant.changed' }
  | { type: 'level.changed' }
  /** An ask outside any session opened or closed; a window re-reads
   *  `GET /asks`. */
  | { type: 'ask.changed' }
  | { type: 'provider.changed'; provider: string }
  | {
      type: 'model.residency';
      model: string;
      state: string;
      progress?: { receivedBytes: number; totalBytes: number };
    }
  /** The stream is behind the writer or overflowed: the client re-reads
   *  state and opens the stream again from its last `seq`. */
  | { type: 'resync' };
