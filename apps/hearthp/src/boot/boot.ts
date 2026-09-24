/**
 * The daemon's start sequence and its two-phase close. Start: the data
 * root and its format, the lock, the local log, the keychain and the
 * bootstrap token, the stores, the recovery of open turns, the model
 * registry, the app catalogue, the listener, and the discovery file last.
 * Close: nothing new starts, running turns drain under a bound, then
 * everything is torn down in a fixed order and the discovery file and the
 * lock go. A boot that fails tears down what already started.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { PLATFORM_API } from '@hearthscale/contract';
import { AppCatalogue } from '../apps/catalogue.ts';
import { AuthorityLog } from '../authority/log.ts';
import { Attachments } from '../authority/tokens.ts';
import { ModelRegistry } from '../models/registry.ts';
import { EventBus } from '../session/bus.ts';
import { recoverOpenTurns } from '../session/recovery.ts';
import { SessionStore } from '../session/store/store.ts';
import { TurnRunner } from '../session/turn.ts';
import { startServer } from '../surfaces/server.ts';
import { describeHolder, removeDiscovery, writeDiscovery } from './discovery.ts';
import { ensureFormat } from './format.ts';
import { acquireDataRootLock } from './lock.ts';
import { LocalLog } from './log.ts';
import { inferenceDataRoot } from './paths.ts';
import { checkKeychain, platformSecrets } from './secrets.ts';

/** How long the close waits for running turns. */
const DRAIN_MS = 30_000;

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
  const started: (() => Promise<void> | void)[] = [];
  const teardown = async () => {
    for (const step of started.reverse()) await step();
  };
  try {
    const secrets = platformSecrets(dataRoot);
    checkKeychain(secrets);
    const authority = new AuthorityLog(join(dataRoot, 'authority.jsonl'));
    await authority.init();
    let bootstrapToken = secrets.get('bootstrap');
    if (!bootstrapToken) {
      bootstrapToken = randomBytes(32).toString('hex');
      secrets.set('bootstrap', bootstrapToken);
      await authority.append({ kind: 'core' }, { type: 'token.minted', kind: 'bootstrap' });
    }
    const attachments = new Attachments((attachment, reason) => {
      void authority.append(
        { kind: 'core' },
        { type: 'surface.detached', id: attachment.id, reason },
      );
    });

    const bus = new EventBus();
    await mkdir(join(dataRoot, 'sessions'), { recursive: true });
    await mkdir(join(dataRoot, 'prompt'), { recursive: true });
    const store = new SessionStore(
      join(dataRoot, 'sessions'),
      join(dataRoot, 'index.db'),
      join(dataRoot, 'seq'),
    );
    started.push(() => store.close());
    await store.init();
    for (const id of await recoverOpenTurns(store)) {
      await log.write('recovery', 'info', `session ${id}: the open turn ended interrupted`);
    }
    // A transcript nobody reads leaves memory; one with a running turn stays.
    const eviction = setInterval(() => store.evictIdle(new Set(turns.running())), 30_000);
    eviction.unref();
    started.push(() => clearInterval(eviction));

    const models = new ModelRegistry({
      dataRoot,
      inferenceDataRoot: inferenceDataRoot(dataRoot),
      emit: (event) => bus.emit(event),
    });
    started.push(() => models.close());
    await models.init();

    const apps = new AppCatalogue({
      appsDir: join(dataRoot, 'apps'),
      stateFile: join(dataRoot, 'apps.json'),
      log,
      authority,
      emit: (event) => bus.emit(event),
    });
    await apps.init();

    const turns = new TurnRunner({
      store,
      models,
      apps,
      bus,
      log,
      personPromptDir: join(dataRoot, 'prompt'),
    });

    let closing: Promise<void> | null = null;
    const runClose = async (): Promise<void> => {
      await log.write('boot', 'info', 'closing');
      // Phase 1: nothing new starts. Phase 2: the running turns finish
      // under the bound. Phase 3: what the bound cut is aborted and awaited
      // until it has stopped writing, then the teardown in reverse order
      // of start.
      turns.stopAccepting();
      const stillRunning = await turns.drain(DRAIN_MS);
      if (stillRunning > 0)
        await log.write('boot', 'warn', `${stillRunning} turns were cut by the drain`);
      await turns.closeAll();
      attachments.endAll('restart');
      await removeDiscovery(dataRoot);
      await teardown();
      lock.release();
    };
    const close = () => (closing ??= runClose());

    const server = await startServer({
      instanceId,
      port: options.port,
      dataRoot,
      bootstrapToken,
      attachments,
      authority,
      log,
      bus,
      store,
      apps,
      models,
      turns,
      shutdown: () => void close().then(() => process.exit(0)),
    });
    started.push(() => server.close());
    await writeDiscovery(dataRoot, {
      pid: process.pid,
      port: server.port,
      instanceId,
      api: PLATFORM_API,
    });
    await log.write('boot', 'info', `listening on 127.0.0.1:${server.port} as ${instanceId}`);
    return { dataRoot, port: server.port, instanceId, close };
  } catch (error) {
    await teardown();
    lock.release();
    throw error;
  }
}
