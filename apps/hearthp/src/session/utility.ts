/**
 * The requests a session makes beside its turns: the card they run on
 * and one completion collected to its text, as the reviewer, a title and
 * a fold's summary read it.
 */
import type { CompletionDelta, CompletionStop, Usage } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { ModelRegistry, ResolvedCard } from '../models/registry.ts';
import type { Loaded } from './store/store.ts';

/** The utility card of a session: the utility model the person set, or
 *  else the session's own chat card. Throws the reason in words where
 *  there is none. */
export function utilityCard(
  apps: AppCatalogue,
  models: ModelRegistry,
  state: Loaded,
): ResolvedCard {
  const agent = apps.agentOf(state.created.app, state.created.agent);
  if (typeof agent === 'string') throw new Error(agent);
  const choice = models.choose('utility', {
    app: state.created.app,
    agent: agent.agent,
    session: state.model,
  });
  if (typeof choice === 'string') throw new Error(choice);
  return choice.card as ResolvedCard;
}

/** One completion collected: the text of its deltas without their
 *  reasoning, how it stopped, and what it used. */
export async function completeText(
  deltas: AsyncIterable<CompletionDelta>,
): Promise<{ text: string; stop: CompletionStop; usage?: Usage }> {
  let text = '';
  for await (const delta of deltas) {
    if ('done' in delta)
      return { text, stop: delta.stop, ...(delta.usage && { usage: delta.usage }) };
    if (!delta.reasoning) text += delta.text;
  }
  return { text, stop: 'end_turn' };
}
