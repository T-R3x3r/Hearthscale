/**
 * How a CLI command reaches the running daemon: the discovery file names
 * the port, `/hello` confirms the instance and the api, the keychain holds
 * the bootstrap token, and the command registers one attachment of its
 * own with `commands: false`, which it detaches when it is done.
 */
import { connect, hello, register, type Client } from '@hearthscale/client';
import { PLATFORM_API } from '@hearthscale/contract';
import { readDiscovery } from '../boot/discovery.ts';
import { platformSecrets } from '../boot/secrets.ts';

export interface Attached {
  client: Client;
  url: string;
  dataRoot: string;
  surfaceId: string;
  /** Ends the attachment. */
  detach(): Promise<void>;
}

/** Attaches to the daemon of a data root, or throws with the reason. */
export async function attach(dataRoot: string): Promise<Attached> {
  const discovery = await readDiscovery(dataRoot);
  if (!discovery)
    throw new Error(`no daemon is running on ${dataRoot}; start one with \`hearthscale serve\``);
  const url = `http://127.0.0.1:${discovery.port}`;
  const answer = await hello(url).catch((e: unknown) => {
    throw new Error(
      `the daemon named in ${dataRoot} does not answer on ${url}: ${e instanceof Error ? e.message : String(e)}`,
    );
  });
  if (answer.instanceId !== discovery.instanceId)
    throw new Error(`${url} is not the daemon the discovery file names`);
  if (answer.api !== PLATFORM_API)
    throw new Error(`the daemon serves api ${answer.api}; this command speaks api ${PLATFORM_API}`);
  const token = platformSecrets(dataRoot).get('bootstrap');
  if (!token) throw new Error(`the keychain holds no bootstrap token for ${dataRoot}`);
  const registered = await register(url, token, { commands: false });
  const client = connect({ url, token: registered.token });
  return {
    client,
    url,
    dataRoot,
    surfaceId: registered.surface.id,
    detach: () => client.detach(registered.surface.id).catch(() => {}),
  };
}

/** Runs one command against the daemon and detaches afterwards. */
export async function withDaemon(
  dataRoot: string,
  run: (attached: Attached) => Promise<void>,
): Promise<void> {
  const attached = await attach(dataRoot);
  try {
    await run(attached);
  } finally {
    await attached.detach();
  }
}
