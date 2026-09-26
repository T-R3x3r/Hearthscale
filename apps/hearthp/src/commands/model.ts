/**
 * `hearthscale model role <kind> [card]`: without a card, what the kind
 * runs on and the cards it could name; with one, sets the role.
 */
import { MODEL_KINDS, type ModelKind, type ModelsAnswer } from '@hearthscale/contract';
import { withDaemon } from './daemon.ts';

const KINDS = new Set<string>([...MODEL_KINDS, 'utility']);

/** What a kind runs on outside any app, in words: "automatic (<label>)"
 *  for the daemon's own choice, the card's label for a role the person
 *  set, or the reason none can run. */
export function choiceWords(models: ModelsAnswer, kind: ModelKind | 'utility'): string {
  const chosen = models.effective[kind];
  if (chosen.card === null) return `none, ${chosen.reason}`;
  const label = models.cards.find((c) => c.id === chosen.card)?.label ?? chosen.card;
  return chosen.source === 'automatic' ? `automatic (${label})` : label;
}

export async function modelRole(
  dataRoot: string,
  kind: string,
  card: string | undefined,
): Promise<void> {
  if (!KINDS.has(kind)) throw new Error(`no role "${kind}"; one of ${[...KINDS].join(', ')}`);
  const role = kind as ModelKind | 'utility';
  await withDaemon(dataRoot, async ({ client }) => {
    if (card !== undefined) await client.models.setRole(role, card);
    const models = await client.models.list();
    console.log(`${kind}: ${choiceWords(models, role)}`);
    if (card !== undefined) return;
    const wanted: ModelKind = role === 'utility' ? 'chat' : role;
    for (const row of models.cards.filter((c) => c.kind === wanted)) {
      const facts = [
        row.state,
        row.contextTokens ? `${row.contextTokens} tokens` : 'no window',
        ...(row.tools ? ['tools'] : []),
        ...(row.vision ? ['vision'] : []),
      ];
      console.log(`  ${row.label} (${row.id}): ${facts.join(', ')}`);
    }
  });
}
