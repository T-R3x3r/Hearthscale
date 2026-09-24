/**
 * Boot recovery: the index says which sessions have an open turn, and only
 * those logs are read before turns are admitted. A turn a crash cut ends
 * `interrupted`, with the text its last streamed part kept as the reply.
 */
import type { SessionStore } from './store/store.ts';

export async function recoverOpenTurns(store: SessionStore): Promise<string[]> {
  const recovered: string[] = [];
  for (const row of store.openTurns()) {
    const state = await store.open(row.id);
    if (!state?.openTurn) continue;
    const turn = state.openTurn;
    const started = state.entries.find((e) => e.type === 'turn.started' && e.turn === turn);
    let text = '';
    for (const entry of state.entries) {
      if (entry.type === 'agent.part' && entry.turn === turn) text = entry.text;
      if (entry.type === 'agent.message' && entry.turn === turn) text = '';
    }
    const by = { kind: 'core' as const };
    const origin = started?.origin ?? 'user';
    await store.append(
      row.id,
      {
        type: 'agent.message',
        parent: state.leaf,
        turn,
        parts: text ? [{ kind: 'text', text }] : [],
        stop: 'interrupted',
        model: started?.type === 'turn.started' ? started.model : '',
        provider: started?.type === 'turn.started' ? started.provider : '',
      },
      { by, origin },
    );
    await store.append(
      row.id,
      { type: 'turn.finished', turn, stopReason: 'interrupted' },
      { by, origin, fsync: true },
    );
    recovered.push(row.id);
  }
  return recovered;
}
