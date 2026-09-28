/**
 * `hearthscale doctor`: the daemon and what it holds, in the window's
 * words: the listener, the live attachments, every app and its state, the
 * providers and what each kind runs on, this machine's engine, and the
 * one problem a data root can have on its own.
 */
import { join } from 'node:path';
import {
  LOOPBACK_PORT,
  ROLE_KINDS,
  type HealthStatus,
  type InferenceError,
} from '@hearthscale/contract';
import { readInferenceToken } from '../models/hearthd.ts';
import { inferenceDataRoot } from '../boot/paths.ts';
import { withDaemon } from './daemon.ts';
import { choiceWords } from './model.ts';

export async function doctor(dataRoot: string): Promise<void> {
  await withDaemon(dataRoot, async ({ client, url }) => {
    const hello = await client.hello();
    console.log(
      `daemon ${url}: api ${hello.api}, seq ${hello.seq}, ${hello.running.length} running`,
    );
    console.log(
      `fence: ${hello.sandbox.enforced ? 'enforced' : 'not enforced'}, keychain ${hello.sandbox.tries.keychain}, port ${hello.sandbox.tries.port}, ${hello.sandbox.status}`,
    );
    for (const attachment of hello.attachments) {
      console.log(`attachment ${attachment.id}: commands ${attachment.commands}`);
    }
    for (const environment of hello.environments) {
      const e = environment.enforces;
      console.log(
        `environment ${environment.kind}: files ${e.files}, network ${e.network}, children ${e.children}, listen ${e.listen}` +
          (e.reason ? `, ${e.reason}` : ''),
      );
    }
    for (const app of await client.apps.list()) {
      console.log(
        `${app.id}@${app.manifest.version}: ${app.state}, ${app.available ? 'available' : `unavailable, ${app.reason}`}` +
          (app.reason && app.available ? `, ${app.reason}` : ''),
      );
    }
    const models = await client.models.list();
    for (const provider of models.providers) {
      const count = models.cards.filter((c) => c.provider === provider.id).length;
      console.log(
        `provider ${provider.id}: ${provider.kind}, ${provider.status}, ${count} cards` +
          (provider.message ? `, ${provider.message}` : ''),
      );
    }
    for (const kind of ROLE_KINDS) {
      console.log(`${kind}: ${choiceWords(models, kind)}`);
    }
    await engineLine(dataRoot);
    if (/dropbox|onedrive|google drive|icloud/i.test(dataRoot)) {
      console.log(`PROBLEM the data root ${dataRoot} sits inside a synced folder`);
      process.exitCode = 1;
    }
  });
}

/** This machine's engine daemon: its version, each engine's state, and
 *  where its log is. */
async function engineLine(dataRoot: string): Promise<void> {
  const root = inferenceDataRoot(dataRoot);
  const log = join(root, 'logs', 'hearthd.log');
  try {
    const res = await fetch(`http://127.0.0.1:${LOOPBACK_PORT}/control/health`, {
      headers: { authorization: `Bearer ${await readInferenceToken(root)}` },
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as InferenceError | null;
      const said = body?.error?.message;
      console.log(
        `engine hearthd answered HTTP ${res.status}${said ? `: ${said}` : ''}; log ${log}`,
      );
      return;
    }
    const health = (await res.json()) as HealthStatus;
    const engines = health.engines
      .map((e) => `${e.name} ${e.version} ${e.state}${e.reason ? ` (${e.reason})` : ''}`)
      .join(', ');
    console.log(`engine hearthd ${health.version}: ${engines}; log ${log}`);
  } catch (e) {
    console.log(
      `engine hearthd not answering (${e instanceof Error ? e.message : String(e)}); log ${log}`,
    );
  }
}
