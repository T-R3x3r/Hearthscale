/**
 * `hearthscale dev [dir]`: builds a project into a folder outside it,
 * dev-links that folder into the running daemon, and rebuilds it on every
 * change until the command ends. The first link of a path raises the
 * `app.dev` card; the command answers it here, in the terminal, when no
 * window does first.
 */
import { watch } from 'node:fs';
import { cp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Ask } from '@hearthscale/contract';
import { ClientError } from '@hearthscale/client';
import { attach } from './daemon.ts';
import { buildFolder, buildPackage } from './pack.ts';

/** Asks in the terminal; answers whether the person allowed the link. */
async function askInTerminal(ask: Ask): Promise<boolean> {
  const lines = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise<string>((resolve) =>
    lines.question(`Link ${ask.facts.path} as an app on this daemon? [y/N] `, resolve),
  );
  lines.close();
  return /^y(es)?$/i.test(answer.trim());
}

export async function dev(dataRoot: string, source: string): Promise<void> {
  const manifest = JSON.parse(await readFile(join(source, 'app.json'), 'utf8')) as { id?: string };
  if (typeof manifest.id !== 'string') throw new Error(`${source} holds no app.json with an id`);
  const built = buildFolder(source, 'dev');
  const attached = await attach(dataRoot);
  const { client } = attached;
  const controller = new AbortController();
  const stop = async () => {
    controller.abort();
    await attached.detach();
    process.exit(0);
  };
  process.once('SIGINT', () => void stop());
  process.once('SIGTERM', () => void stop());

  // The card the daemon raises for a first link is answered here unless a
  // window answers it first.
  void (async () => {
    try {
      for await (const event of client.events((await client.hello()).seq, controller.signal)) {
        if (event.type === 'ask.changed') {
          const ask = (await client.asks.list()).find(
            (a) => a.kind === 'app.dev' && a.facts.path === built,
          );
          if (ask) {
            const allow = await askInTerminal(ask);
            await client.asks
              .answer(ask.id, { allow, ...(allow && { option: 'yes' }) })
              .catch(() => {});
          }
        }
        if (event.type === 'app.changed' && event.id === manifest.id) {
          console.log(`${event.id}: ${event.state}${event.reason ? ` (${event.reason})` : ''}`);
        }
      }
    } catch {
      // The stream ends with the command.
    }
  })();

  const build = async (): Promise<void> => {
    await buildPackage(source, built);
    if (!(await rm(join(built, 'views'), { recursive: true, force: true }).then(() => true)))
      return;
    await cp(join(source, 'views'), join(built, 'views'), { recursive: true }).catch(() => {});
  };
  // A build or a link that fails ends the command.
  try {
    await build();
    const record = await client.apps.dev(built);
    console.log(`linked ${record.id}@${record.revision} from ${built}`);
  } catch (e) {
    controller.abort();
    await attached.detach();
    if (e instanceof ClientError) throw new Error(`the daemon refused the link: ${e.message}`);
    throw e;
  }

  // Every change to the sources rebuilds the linked folder; the daemon's
  // own watch tells an update from a prompt edit.
  let timer: NodeJS.Timeout | null = null;
  let building = false;
  let again = false;
  const rebuild = async () => {
    if (building) {
      again = true;
      return;
    }
    building = true;
    try {
      await build();
      console.log('rebuilt');
    } catch (e) {
      console.error(`build failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      building = false;
      if (again) {
        again = false;
        void rebuild();
      }
    }
  };
  watch(source, { recursive: true }, () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void rebuild(), 300);
  });
  console.log(`watching ${source}; press Ctrl-C to stop`);
  await new Promise<never>(() => {});
}
