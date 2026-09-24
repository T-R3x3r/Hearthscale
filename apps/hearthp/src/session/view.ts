/**
 * The model's view of a branch: the leaf path as chat messages, with the
 * turn block on the newest user message and adjacent messages of one role
 * merged, because some chat templates refuse two in a row.
 */
import type { ChatMessage, Entry } from '@hearthscale/contract';

/** The messages a branch sends, oldest first. Entries with no
 *  model-facing role, and replies that carried nothing, are left out. */
export function messagesOf(path: Entry[], turnBlock: string): ChatMessage[] {
  const messages: ChatMessage[] = [];
  let newestUser = -1;
  for (const entry of path) {
    switch (entry.type) {
      case 'user.message': {
        const text = entry.parts
          .map((p) => (p.kind === 'text' ? p.text : `[attachment: ${p.name}]`))
          .join('\n');
        messages.push({ role: 'user', content: text });
        newestUser = messages.length - 1;
        break;
      }
      case 'agent.message': {
        const text = entry.parts
          .filter((p) => p.kind === 'text')
          .map((p) => p.text)
          .join('');
        if (!text && !entry.toolCalls?.length) break;
        messages.push({
          role: 'assistant',
          content: text,
          ...(entry.toolCalls?.length && { toolCalls: entry.toolCalls }),
        });
        break;
      }
    }
  }
  if (newestUser >= 0 && turnBlock) {
    const user = messages[newestUser]!;
    if (typeof user.content === 'string') user.content += turnBlock;
  }
  return merged(messages);
}

/** Adjacent messages of one role become one, joined by a blank line. */
function merged(messages: ChatMessage[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const message of messages) {
    const last = out.at(-1);
    if (
      last &&
      last.role === message.role &&
      last.role !== 'tool' &&
      typeof last.content === 'string' &&
      typeof message.content === 'string' &&
      !last.toolCalls &&
      !message.toolCalls
    ) {
      last.content = `${last.content}\n\n${message.content}`;
      continue;
    }
    out.push({ ...message });
  }
  return out;
}
