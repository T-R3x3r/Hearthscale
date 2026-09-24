/**
 * The daemon's start sequence and its two-phase close. Start: the data
 * root and its format, the lock, the local log, the listener, and the
 * discovery file last. Close: nothing new starts, running work drains
 * under a bound, then everything is torn down in a fixed order and the
 * discovery file and the lock go.
 */
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { PLATFORM_API } from '@hearthscale/contract';
import { describeHolder, removeDiscovery, writeDiscovery } from './discovery.ts';
import { ensureFormat } from './format.ts';
import { acquireDataRootLock } from './lock.ts';
import { LocalLog } from './log.ts';
import { startServer } from '../surfaces/server.ts';

export interface DaemonOptions {
  dataRoot: string;
  /** 0 binds an ephemeral port. */
  port: number;
}

export interface DaemonHandle {
  dataRoot: string;
  port: number;
  instanceId: string;
  /** The one shutdown path. Calling it again answers the first call's
   *  promise. */
  close(): Promise<void>;
}

export async function startDaemon(options: DaemonOptions): Promise<DaemonHandle> {
  const { dataRoot } = options;
  await mkdir(dataRoot, { recursive: true });
  await ensureFormat(dataRoot);
  const lock = acquireDataRootLock(join(dataRoot, 'hearthp.lock'), await describeHolder(dataRoot));
  const log = new LocalLog(join(dataRoot, 'logs'));
  const instanceId = randomUUID();
  try {
    const server = await startServer({ instanceId, port: options.port });
    await writeDiscovery(dataRoot, {
      pid: process.pid,
      port: server.port,
      instanceId,
      api: PLATFORM_API,
    });
    await log.write('boot', 'info', `listening on 127.0.0.1:${server.port} as ${instanceId}`);

    const runClose = async (): Promise<void> => {
      await log.write('boot', 'info', 'closing');
      await removeDiscovery(dataRoot);
      await server.close();
      lock.release();
    };
    let closing: Promise<void> | null = null;
    return {
      dataRoot,
      port: server.port,
      instanceId,
      close: () => (closing ??= runClose()),
    };
  } catch (error) {
    lock.release();
    throw error;
  }
}
