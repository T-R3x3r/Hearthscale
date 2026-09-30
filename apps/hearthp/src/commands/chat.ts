/**
 * `hearthscale chat <text>`: one completion on the effective chat card,
 * streamed to the terminal, with the Server's load of that card shown
 * while it lasts. Reasoning the model streams is left out; the answer is
 * what prints.
 */
import { loadingWords } from '@hearthscale/contract';
import { withDaemon } from './daemon.ts';

export async function chat(dataRoot: string, text: string): Promise<void> {
  if (!text.trim()) throw new Error('usage: hearthscale chat <text>');
  await withDaemon(dataRoot, async ({ client }) => {
    const controller = new AbortController();
    process.once('SIGINT', () => controller.abort());
    const models = await client.models.list();
    const chosen = models.effective.chat;
    if (chosen.card === null) throw new Error(chosen.reason);
    const card = chosen.card;
    const label = models.cards.find((c) => c.id === card)?.label ?? card;
    const done = new AbortController();
    let loading = false;
    const watching = (async () => {
      const signal = AbortSignal.any([controller.signal, done.signal]);
      for await (const event of client.events((await client.hello()).seq, signal)) {
        if (event.type !== 'model.residency' || event.model !== card) continue;
        if (event.state === 'loading') {
          loading = true;
          process.stdout.write(`\r${event.waiting ?? loadingWords(label, event.load ?? null)}`);
        } else if (loading) {
          loading = false;
          process.stdout.write('\n');
        }
      }
    })().catch(() => {});
    try {
      for await (const delta of client.models.complete(
        { messages: [{ role: 'user', content: text }] },
        controller.signal,
      )) {
        if ('done' in delta) {
          process.stdout.write('\n');
          if (delta.error) throw new Error(delta.error);
          if (delta.usage)
            console.log(`(${delta.usage.input} in, ${delta.usage.output} out, ${delta.stop})`);
          return;
        }
        if (loading) {
          loading = false;
          process.stdout.write('\n');
        }
        if (!delta.reasoning) process.stdout.write(delta.text);
      }
    } finally {
      done.abort();
      await watching;
    }
  });
}
