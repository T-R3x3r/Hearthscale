/**
 * The model's view of a branch: the leaf path as chat messages, with the
 * turn block on the newest user message, every tool result placed after
 * the message that proposed its call in the model's call order, and
 * adjacent messages of one role merged, because some chat templates
 * refuse two in a row.
 */
import type { ChatMessage, Content, Entry } from '@hearthscale/contract';
import { fenced } from './prompt.ts';

/** A result's text as the model reads it. */
export function contentText(content: Content[]): string {
  return content
    .map((part) => {
      switch (part.kind) {
        case 'text':
          return part.text;
        case 'asset':
          return `[asset ${part.asset} (${part.mediaType}${part.name ? `, ${part.name}` : ''})]`;
        case 'json':
          return JSON.stringify(part.json);
        case 'resource_link':
          return `[link ${part.uri}${part.name ? ` ${part.name}` : ''}]`;
      }
    })
    .join('\n');
}

/** The messages a branch sends, oldest first. Entries with no
 *  model-facing role, and replies that carried nothing, are left out. */
export function messagesOf(path: Entry[], turnBlock: string): ChatMessage[] {
  const messages: ChatMessage[] = [];
  let newestUser = -1;
  const results = new Map<string, Extract<Entry, { type: 'tool.result' }>>();
  for (const entry of path) if (entry.type === 'tool.result') results.set(entry.callId, entry);
  for (const entry of path) {
    switch (entry.type) {
      case 'user.message': {
        const text = entry.parts
          .map((p) =>
            p.kind === 'text'
              ? p.text
              : `[attachment "${p.name}" (${p.mediaType}), asset ${p.asset}: read it with read { asset: "${p.asset}" }]`,
          )
          .join('\n');
        messages.push({ role: 'user', content: text });
        newestUser = messages.length - 1;
        break;
      }
      case 'app.entry': {
        if (entry.context === undefined) break;
        messages.push({ role: 'user', content: fenced(`app:${entry.app}`, entry.context) });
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
        for (const call of entry.toolCalls ?? []) {
          const result = results.get(call.id);
          messages.push({
            role: 'tool',
            toolCallId: call.id,
            content: result
              ? contentText(result.content) || '(no output)'
              : 'This call has no result: the turn was interrupted before it finished.',
          });
        }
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
