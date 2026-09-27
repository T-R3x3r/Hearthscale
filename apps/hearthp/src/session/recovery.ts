/**
 * Boot recovery: the index says which sessions have an open turn, and only
 * those logs are read before turns are admitted. A dispatched call
 * without a result settles `unknown`, its turn's cards close, its
 * unstarted calls settle `skipped`, and the turn ends `interrupted`; a
 * turn whose every dispatched call has a result resumes at its batch,
 * with a saved result projected and never re-run. A call that waits on
 * the agent's question has changed nothing, so it counts as not run yet:
 * its turn resumes and the question comes back under its id. A turn cut
 * mid-stream
 * ends `interrupted` with the text its last streamed part kept. A call
 * made inside another call is never resumed, because the body that made
 * it is gone: a dispatched one settles `unknown` and a prepared one
 * `skipped`, beside the tree.
 */
import type { Entry, Origin } from '@hearthscale/contract';
import type { SessionStore } from './store/store.ts';

export interface Recovered {
  /** Sessions whose turn ended interrupted. */
  interrupted: string[];
  /** Turns the runner continues once it exists. */
  resumed: { session: string; app: string; turn: string; origin: Origin }[];
}

export async function recoverOpenTurns(store: SessionStore): Promise<Recovered> {
  const recovered: Recovered = { interrupted: [], resumed: [] };
  for (const row of store.openTurns()) {
    const state = await store.open(row.id);
    if (!state?.openTurn) continue;
    const turn = state.openTurn;
    const started = state.entries.find(
      (e): e is Extract<Entry, { type: 'turn.started' }> =>
        e.type === 'turn.started' && e.turn === turn,
    );
    const by = { kind: 'core' as const };
    const origin: Origin = started?.origin ?? 'user';

    const prepared = new Map<string, Extract<Entry, { type: 'call.prepared' }>>();
    const nested = new Map<string, string>();
    const dispatched = new Set<string>();
    const results = new Set<string>();
    const openAsks = new Map<string, string | undefined>();
    const questions = new Set<string>();
    for (const entry of state.entries) {
      if (entry.type === 'call.prepared' && entry.turn === turn) {
        if (entry.under === undefined) prepared.set(entry.callId, entry);
        else nested.set(entry.callId, entry.under);
      }
      if (entry.type === 'call.dispatched' && entry.turn === turn) dispatched.add(entry.callId);
      if (entry.type === 'tool.result' && entry.turn === turn) results.add(entry.callId);
      if (entry.type === 'ask.opened' && entry.ask.turn === turn) {
        openAsks.set(entry.ask.id, entry.ask.callId);
        if (entry.ask.kind === 'question') questions.add(entry.ask.id);
      }
      if (entry.type === 'ask.closed') openAsks.delete(entry.ask);
    }
    for (const [callId, under] of nested) {
      if (results.has(callId)) continue;
      const ran = dispatched.has(callId);
      await store.append(
        row.id,
        {
          type: 'tool.result',
          turn,
          callId,
          under,
          content: [
            { kind: 'text', text: ran ? 'Interrupted; outcome unknown' : 'skipped: interrupted' },
          ],
          isError: true,
          outcome: ran ? 'unknown' : 'skipped',
        },
        { by, origin, fsync: true },
      );
      for (const [ask, call] of openAsks) {
        if (call !== callId) continue;
        await store.append(
          row.id,
          { type: 'ask.closed', ask, outcome: 'closed', allow: false },
          { by, origin, fsync: true },
        );
        openAsks.delete(ask);
      }
    }
    const waiting = new Set(
      [...openAsks].flatMap(([ask, call]) => (call && questions.has(ask) ? [call] : [])),
    );
    const lost = [...dispatched].filter(
      (id) => !results.has(id) && !nested.has(id) && !waiting.has(id),
    );
    const unstarted = [...prepared.keys()].filter(
      (id) => (!dispatched.has(id) || waiting.has(id)) && !results.has(id),
    );

    if (lost.length > 0) {
      for (const callId of lost) {
        await store.append(
          row.id,
          {
            type: 'tool.result',
            parent: state.leaf,
            turn,
            callId,
            content: [{ kind: 'text', text: 'Interrupted; outcome unknown' }],
            isError: true,
            outcome: 'unknown',
          },
          { by, origin, fsync: true },
        );
      }
      for (const callId of unstarted) {
        await store.append(
          row.id,
          {
            type: 'tool.result',
            parent: state.leaf,
            turn,
            callId,
            content: [{ kind: 'text', text: 'skipped: interrupted' }],
            isError: true,
            outcome: 'skipped',
          },
          { by, origin, fsync: true },
        );
      }
      for (const ask of openAsks.keys()) {
        await store.append(
          row.id,
          { type: 'ask.closed', ask, outcome: 'closed', allow: false },
          { by, origin, fsync: true },
        );
      }
      await store.append(
        row.id,
        { type: 'repair.interrupted', parent: state.leaf, turn, calls: lost },
        { by, origin },
      );
      await store.append(
        row.id,
        { type: 'turn.finished', turn, stopReason: 'interrupted' },
        { by, origin, fsync: true },
      );
      recovered.interrupted.push(row.id);
      continue;
    }

    if (prepared.size > 0) {
      recovered.resumed.push({ session: row.id, app: state.created.app, turn, origin });
      continue;
    }

    let text = '';
    for (const entry of state.entries) {
      if (entry.type === 'agent.part' && entry.turn === turn) text = entry.text;
      if (entry.type === 'agent.message' && entry.turn === turn) text = '';
    }
    await store.append(
      row.id,
      {
        type: 'agent.message',
        parent: state.leaf,
        turn,
        parts: text ? [{ kind: 'text', text }] : [],
        stop: 'interrupted',
        model: started?.model ?? '',
        provider: started?.provider ?? '',
      },
      { by, origin },
    );
    await store.append(
      row.id,
      { type: 'turn.finished', turn, stopReason: 'interrupted' },
      { by, origin, fsync: true },
    );
    recovered.interrupted.push(row.id);
  }
  return recovered;
}
