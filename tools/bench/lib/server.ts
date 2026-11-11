/**
 * The person's own Server on this device's loopback port, read with the
 * keychain's inference token: whether it answers, and what it runs on.
 */
import { keyring } from './daemon.ts';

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
