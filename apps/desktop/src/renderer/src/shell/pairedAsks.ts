/**
 * The models a window asked paired Servers to install, whose install waits
 * for the person on that computer. The Servers' plans say where each ask
 * stands, read at the start and at each `installs.changed` frame: a plan
 * that awaits approval waits, also after a reload; a denied, expired,
 * cancelled or failed one ends the wait with its words; an ask also ends
 * once its card is no longer absent there. A Hugging Face file a Server lists
 * no card of is asked for all the same, and its plan names it.
 */
import { useEffect, useRef, useState } from 'react';
import type {
  ModelsAnswer,
  PairedInstall,
  PlanState,
  ProviderSummary,
} from '@hearthscale/contract';
import type { EventFanout } from '../events.ts';
import { client } from '../platform.ts';

const ENDED: PlanState[] = ['failed', 'cancelled', 'denied', 'expired'];

/** The paired Servers among the providers, by id, with their names. */
export function pairedServers(providers: ProviderSummary[]): Map<string, string> {
  return new Map(
    providers.filter((p) => p.kind === 'hearthd' && p.remote).map((p) => [p.id, p.label]),
  );
}

/** Why a plan ended an ask, in words; none for a Server no longer paired. */
function endedWords(plan: PairedInstall, models: ModelsAnswer | null): string | null {
  const server = models && pairedServers(models.providers).get(plan.server);
  if (!server) return null;
  const { label } = plan;
  switch (plan.state) {
    case 'denied':
      return `${server} did not approve installing ${label}.`;
    case 'expired':
      return `The request to install ${label} on ${server} expired.`;
    case 'cancelled':
      return `The install of ${label} on ${server} was cancelled.`;
    case 'failed':
      return `${label} did not install on ${server}${plan.reason ? `: ${plan.reason}` : '.'}`;
    default:
      return null;
  }
}

/** The cards asked for, the plans that wait for their person, and the ask.
 *  `onEnded` hears the words of an ask that a Server's plan ended. */
export function usePairedAsks(
  models: ModelsAnswer | null,
  subscribe: EventFanout,
  onEnded?: (words: string) => void,
) {
  const [asked, setAsked] = useState<string[]>([]);
  const [waiting, setWaiting] = useState<PairedInstall[]>([]);
  const live = useRef({ models, onEnded });
  live.current = { models, onEnded };
  /** The cards seen waiting, whose end this window tells. */
  const waited = useRef(new Set<string>());
  /** The cards whose ask is on its way to their Server. */
  const sending = useRef(new Set<string>());
  useEffect(() => {
    const read = () =>
      void client.models
        .installs()
        .then((installs) => {
          const ended = new Set(
            installs
              .filter((a) => ENDED.includes(a.state) && !sending.current.has(a.card))
              .map((a) => a.card),
          );
          const open = installs.filter((a) => a.state === 'awaiting_approval');
          const told = installs.filter((a) => ended.has(a.card) && waited.current.has(a.card));
          for (const { card } of told) waited.current.delete(card);
          for (const { card } of open) waited.current.add(card);
          setWaiting(open);
          setAsked((held) => [
            ...new Set([...held.filter((card) => !ended.has(card)), ...open.map((a) => a.card)]),
          ]);
          for (const plan of told) {
            const said = endedWords(plan, live.current.models);
            if (said) live.current.onEnded?.(said);
          }
        })
        .catch(() => {});
    read();
    return subscribe((event) => {
      if (event.type === 'installs.changed' || event.type === 'resync') read();
    });
  }, [subscribe]);
  useEffect(() => {
    if (!models) return;
    setAsked((held) => {
      const waiting = held.filter(
        (id) => models.cards.find((c) => c.id === id)?.state === 'absent',
      );
      return waiting.length === held.length ? held : waiting;
    });
  }, [models]);
  /** Asks a card's Server to install it; rejects with the Server's
   *  refusal. */
  const ask = (card: string): Promise<void> => {
    sending.current.add(card);
    waited.current.add(card);
    setAsked((held) => (held.includes(card) ? held : [...held, card]));
    return client.models
      .pull(card)
      .catch((e: unknown) => {
        setAsked((held) => held.filter((c) => c !== card));
        throw e;
      })
      .finally(() => sending.current.delete(card));
  };
  return { asked, waiting, ask };
}
