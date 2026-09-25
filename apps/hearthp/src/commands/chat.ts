/**
 * `hearthscale chat <text>`: one completion on the chat role, streamed to
 * the terminal. Reasoning the model streams is left out; the answer is
 * what prints.
 */
import { withDaemon } from './daemon.ts';

export async function chat(dataRoot: string, text: string): Promise<void> {
  if (!text.trim()) throw new Error('usage: hearthscale chat <text>');
  await withDaemon(dataRoot, async ({ client }) => {
    const controller = new AbortController();
    process.once('SIGINT', () => controller.abort());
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
      if (!delta.reasoning) process.stdout.write(delta.text);
    }
  });
}
