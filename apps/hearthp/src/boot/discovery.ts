/**
 * The discovery file, `<data>/hearthp.json`: how a client on this machine
 * finds the running daemon. Written last at boot, removed at close, and
 * never holding a token.
 */
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { DiscoveryFile } from '@hearthscale/contract';

export const discoveryPath = (dataRoot: string): string => join(dataRoot, 'hearthp.json');

/** Reads the discovery file; a file whose pid is dead is treated as
 *  absent. The caller still compares `instanceId` and `api` against
 *  `GET /hello` before using the port. */
export async function readDiscovery(dataRoot: string): Promise<DiscoveryFile | null> {
  try {
    const parsed = JSON.parse(await readFile(discoveryPath(dataRoot), 'utf8')) as DiscoveryFile;
    if (typeof parsed.pid !== 'number' || typeof parsed.port !== 'number') return null;
    process.kill(parsed.pid, 0);
    return parsed;
  } catch {
    return null;
  }
}

export async function writeDiscovery(dataRoot: string, file: DiscoveryFile): Promise<void> {
  await writeFile(discoveryPath(dataRoot), `${JSON.stringify(file, null, 2)}\n`);
}

export async function removeDiscovery(dataRoot: string): Promise<void> {
  await rm(discoveryPath(dataRoot), { force: true });
}

/** Who holds a busy data root, for the refusal a second start prints. */
export async function describeHolder(dataRoot: string): Promise<string> {
  const discovery = await readDiscovery(dataRoot);
  return discovery
    ? `another hearthp (pid ${discovery.pid}, port ${discovery.port}) holds ${dataRoot}`
    : `another process holds ${dataRoot}`;
}
