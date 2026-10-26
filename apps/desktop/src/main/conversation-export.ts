/**
 * The conversations another AI app exported, read from the file the
 * person picks: a ChatGPT or a Claude data export, as its ZIP or as the
 * `conversations.json` inside it. Each conversation comes out as its title
 * and its text messages in order, the person's first and the two sides
 * taking turns: consecutive messages of one side join, and what stands
 * before the person's first message is left out.
 */
import { readFile } from 'node:fs/promises';
import { strFromU8, unzipSync } from 'fflate';
import type { ImportedMessage } from '@hearthscale/contract';

export interface ExportedConversation {
  title: string;
  messages: ImportedMessage[];
}

export interface ConversationExport {
  /** The app that wrote the export, by the name the person knows it by. */
  source: 'ChatGPT' | 'Claude';
  conversations: ExportedConversation[];
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** One side's messages in a row as one message, from the person's first. */
function inTurns(messages: ImportedMessage[]): ImportedMessage[] {
  const turns: ImportedMessage[] = [];
  for (const message of messages) {
    const text = message.text.trim();
    if (!text) continue;
    const last = turns.at(-1);
    if (!last && message.role !== 'user') continue;
    if (last?.role === message.role) last.text = `${last.text}\n\n${text}`;
    else turns.push({ ...message, text });
  }
  return turns;
}

/** A ChatGPT conversation: the branch its current node ends, root first. */
function fromChatGpt(conversation: Json): ExportedConversation {
  const mapping = isObject(conversation.mapping) ? conversation.mapping : {};
  const branch: Json[] = [];
  let node = typeof conversation.current_node === 'string' ? conversation.current_node : null;
  const seen = new Set<string>();
  while (node && !seen.has(node)) {
    seen.add(node);
    const held = mapping[node];
    if (!isObject(held)) break;
    if (isObject(held.message)) branch.unshift(held.message);
    node = typeof held.parent === 'string' ? held.parent : null;
  }
  const messages = branch.flatMap((message): ImportedMessage[] => {
    const role = isObject(message.author) ? message.author.role : null;
    const content = isObject(message.content) ? message.content : {};
    const metadata = isObject(message.metadata) ? message.metadata : {};
    if ((role !== 'user' && role !== 'assistant') || content.content_type !== 'text') return [];
    if (metadata.is_visually_hidden_from_conversation === true) return [];
    const parts = Array.isArray(content.parts) ? content.parts : [];
    const text = parts.filter((p): p is string => typeof p === 'string').join('\n\n');
    const model = typeof metadata.model_slug === 'string' ? metadata.model_slug : null;
    return [{ role, text, ...(role === 'assistant' && model && { model }) }];
  });
  return {
    title: typeof conversation.title === 'string' ? conversation.title : '',
    messages: inTurns(messages),
  };
}

/** A Claude conversation: its messages, the person's as `human`. */
function fromClaude(conversation: Json): ExportedConversation {
  const listed = Array.isArray(conversation.chat_messages) ? conversation.chat_messages : [];
  const messages = listed.filter(isObject).flatMap((message): ImportedMessage[] => {
    const role =
      message.sender === 'human' ? 'user' : message.sender === 'assistant' ? 'assistant' : null;
    if (!role) return [];
    const content = Array.isArray(message.content) ? message.content.filter(isObject) : [];
    const written = content
      .filter((c) => c.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text as string)
      .join('\n\n');
    const text = written || (typeof message.text === 'string' ? message.text : '');
    return [{ role, text }];
  });
  return {
    title: typeof conversation.name === 'string' ? conversation.name : '',
    messages: inTurns(messages),
  };
}

/** The conversations of an export's `conversations.json`, by its shape. */
function conversationsOf(json: unknown): ConversationExport {
  const listed = Array.isArray(json) ? json.filter(isObject) : [];
  if (listed.length > 0 && listed.every((c) => 'mapping' in c)) {
    return { source: 'ChatGPT', conversations: listed.map(fromChatGpt) };
  }
  if (listed.length > 0 && listed.every((c) => 'chat_messages' in c)) {
    return { source: 'Claude', conversations: listed.map(fromClaude) };
  }
  throw new Error('This file holds no ChatGPT or Claude conversations.');
}

/** The conversations of the file at `path`, a ZIP or a JSON file; the
 *  ones with no exchange are left out. */
export async function readConversationExport(path: string): Promise<ConversationExport> {
  const bytes = new Uint8Array(await readFile(path));
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b;
  let text: string;
  if (zipped) {
    const files = unzipSync(bytes, {
      filter: (file) => file.name.split('/').pop() === 'conversations.json',
    });
    const found = Object.values(files)[0];
    if (!found) throw new Error('The archive holds no conversations.json.');
    text = strFromU8(found);
  } else text = new TextDecoder().decode(bytes);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('The file is not a JSON or ZIP data export.');
  }
  const read = conversationsOf(json);
  return {
    source: read.source,
    conversations: read.conversations.filter((c) => c.messages.length > 0),
  };
}
