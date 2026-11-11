/**
 * The person's own Server on this device's loopback port, read with the
 * keychain's inference token: whether it answers, what it runs on, and
 * the chat cards a scratch daemon lists of it.
 */
import type { ModelCard } from '../../../packages/contract/src/index.ts';
import { keyring, type Daemon } from './daemon.ts';

const BASE = 'http://127.0.0.1:7283';

export interface ServerHost {
  version: string;
  devices: { name: string; totalMib: number }[];
  memoryMib: number;
}

function token(): string {
  const found = new keyring.Entry('hearthscale', 'inference-token').getPassword();
  if (!found)
    throw new Error(
      'the keychain holds no inference token: the Server has never run on this device',
    );
  return found;
}

/** The Server's host facts; throws in words when it does not answer. */
export async function serverHost(): Promise<ServerHost> {
  const answer = await fetch(`${BASE}/local/host`, {
    headers: { authorization: `Bearer ${token()}` },
    signal: AbortSignal.timeout(10_000),
  }).catch((e: unknown) => {
    throw new Error(`the Server does not answer on ${BASE}: ${String(e)}`);
  });
  if (!answer.ok) throw new Error(`the Server answered ${answer.status}: ${await answer.text()}`);
  return (await answer.json()) as ServerHost;
}

/** The chat cards of this device's Server, once the daemon has reached it
 *  and listed them; throws in the daemon's words when it cannot. */
export async function serverChatCards(daemon: Daemon): Promise<ModelCard[]> {
  const end = Date.now() + 60_000;
  for (;;) {
    const here = (await daemon.client.models.servers()).find((s) => s.here);
    const cards = (await daemon.client.models.list()).cards.filter(
      (c) => c.kind === 'chat' && here && c.id.startsWith(`${here.id}/`),
    );
    if (here?.status === 'ready' && cards.length > 0) return cards;
    if (Date.now() > end) {
      throw new Error(
        `the daemon lists no chat card of this device's Server: ${here?.message ?? here?.status ?? 'no Server'}`,
      );
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}
