/**
 * `hearthscale sandbox status|setup`: the fence's probe, both tries
 * printed, and the one elevated step that provisions the Windows sandbox
 * account and its network fence. Runs alone; a running daemon on the same
 * root is asked for its own report instead of probing a second time.
 */
import { join } from 'node:path';
import { readDiscovery } from '../boot/discovery.ts';
import { LocalLog } from '../boot/log.ts';
import { platformService } from '../boot/secrets.ts';
import { Fence, setupWindowsSandbox } from '../env/fence.ts';
import { denyReadRoots } from '../tools/deny-read.ts';
import { attach } from './daemon.ts';

export async function sandbox(dataRoot: string, verb: string | undefined): Promise<void> {
  if (verb === 'setup') {
    const outcome = await setupWindowsSandbox();
    console.log(outcome.status);
    process.exitCode = outcome.cancelled ? 1 : 0;
    return;
  }
  if (verb !== undefined && verb !== 'status') {
    throw new Error('usage: hearthscale sandbox <status | setup>');
  }
  const running = await readDiscovery(dataRoot);
  let report;
  if (running) {
    const attached = await attach(dataRoot);
    try {
      report = (await attached.client.hello()).sandbox;
    } finally {
      await attached.detach();
    }
  } else {
    const fence = new Fence({
      dataRoot,
      denyRead: denyReadRoots(dataRoot),
      appsDir: join(dataRoot, 'apps'),
      appDataDir: join(dataRoot, 'app-data'),
      keychainService: platformService(dataRoot),
      // With no daemon up, the port try proves nothing and stays untested.
      daemonPort: () => 1,
      log: new LocalLog(join(dataRoot, 'logs')),
    });
    try {
      report = await fence.probe();
    } finally {
      await fence.close();
    }
  }
  console.log(`keychain try: ${report.tries.keychain} · port try: ${report.tries.port}`);
  console.log(report.status);
  process.exitCode = report.enforced ? 0 : 1;
}
