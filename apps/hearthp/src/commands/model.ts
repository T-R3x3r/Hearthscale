/**
 * `hearthscale model role <kind> [card]`: without a card, the role of that
 * kind and the cards it could name; with one, sets it.
 */
import { MODEL_KINDS, type ModelKind } from '@hearthscale/contract';
import { withDaemon } from './daemon.ts';

const KINDS = new Set<string>([...MODEL_KINDS, 'utility']);

export async function modelRole(
  dataRoot: string,
  kind: string,
  card: string | undefined,
): Promise<void> {
  if (!KINDS.has(kind)) throw new Error(`no role "${kind}"; one of ${[...KINDS].join(', ')}`);
  await withDaemon(dataRoot, async ({ client }) => {
    if (card !== undefined) {
      const roles = await client.models.setRole(kind as ModelKind | 'utility', card);
      console.log(`${kind}: ${roles[kind as ModelKind | 'utility'] ?? 'none'}`);
      return;
    }
    const models = await client.models.list();
    const wanted: ModelKind = kind === 'utility' ? 'chat' : (kind as ModelKind);
    console.log(`${kind}: ${models.roles[kind as ModelKind | 'utility'] ?? 'none'}`);
    for (const row of models.cards.filter((c) => c.kind === wanted)) {
      console.log(
        `  ${row.id} · ${row.state}` +
          (row.contextTokens ? ` · ${row.contextTokens} tokens` : ' · no window') +
          (row.tools ? ' · tools' : '') +
          (row.vision ? ' · vision' : ''),
      );
    }
  });
}
