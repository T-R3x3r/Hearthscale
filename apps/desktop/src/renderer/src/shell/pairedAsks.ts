/**
 * The models a window asked paired Servers to install, whose install waits
 * for the person on that computer. An ask ends when the Server refuses it,
 * and once its card is no longer absent there.
 */
import { useEffect, useState } from 'react';
import type { ModelsAnswer, ProviderSummary } from '@hearthscale/contract';
import { client } from '../platform.ts';

/** The paired Servers among the providers, by id, with their names. */
export function pairedServers(providers: ProviderSummary[]): Map<string, string> {
  return new Map(
    providers.filter((p) => p.kind === 'hearthd' && p.remote).map((p) => [p.id, p.label]),
  );
}

export function usePairedAsks(models: ModelsAnswer | null) {
  /** The cards asked for. */
  const [asked, setAsked] = useState<string[]>([]);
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
    setAsked((held) => [...held, card]);
    return client.models.pull(card).catch((e: unknown) => {
      setAsked((held) => held.filter((c) => c !== card));
      throw e;
    });
  };
  return { asked, ask };
}
