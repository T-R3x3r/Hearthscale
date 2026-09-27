/**
 * Apps written on the fly for a test: a folder with its manifest and the
 * files it names, linked into a daemon the way `hearthscale dev` links a
 * folder (the link raises a card that the test answers as the person).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { MANIFEST_API, type Ask, type AppRecord } from '../../packages/contract/src/index.ts';
import type { Daemon } from './daemon.ts';

export { MANIFEST_API };

/** Writes an app folder in the daemon's scratch folder; answers its path. */
export async function writeApp(
  daemon: Daemon,
  manifest: Record<string, unknown>,
  files: Record<string, string> = {},
): Promise<string> {
  const dir = join(daemon.scratch, 'apps', String(manifest.id));
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, 'app.json'),
    JSON.stringify({ api: MANIFEST_API, ...manifest }, null, 2),
  );
  for (const [name, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, name)), { recursive: true });
    await writeFile(join(dir, name), text);
  }
  return dir;
}

/** Answers the first open card that matches, as the person would. */
export async function answerAsk(
  daemon: Daemon,
  match: (ask: Ask) => boolean,
  answer: { allow: boolean; option?: string; path?: string },
  ms = 30_000,
): Promise<Ask> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const ask = (await daemon.client.asks.list()).find(match);
    if (ask) {
      await daemon.client.asks.answer(ask.id, answer);
      return ask;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('no matching card opened');
}

/** Links a folder as an app and answers the link card with yes. */
export async function linkApp(daemon: Daemon, dir: string): Promise<AppRecord> {
  const linking = daemon.client.apps.dev(dir);
  await answerAsk(daemon, (ask) => ask.kind === 'app.dev', { allow: true, option: 'yes' });
  return linking;
}

/** A chat app with one agent on the chat model, and a prompt file. */
export async function chatApp(
  daemon: Daemon,
  id: string,
  agent: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
): Promise<AppRecord> {
  const dir = await writeApp(
    daemon,
    {
      id,
      name: `Test ${id}`,
      version: '1.0.0',
      description: `A test chat app named ${id}.`,
      agent: {
        name: `Agent of ${id}`,
        model: { kind: 'chat', tools: true },
        prompt: ['prompt.md'],
        ...agent,
      },
      contributes: { main: { kind: 'chat', title: id } },
      ...extra,
    },
    { 'prompt.md': `You are the test agent of ${id}.` },
  );
  return linkApp(daemon, dir);
}
