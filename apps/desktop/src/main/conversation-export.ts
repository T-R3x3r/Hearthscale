/**
 * The conversations another AI app exported, read in a worker thread from
 * the file the person picks: a ChatGPT or a Claude data export, as its ZIP
 * or as the `conversations.json` inside it. The worker takes the file's
 * path as its data and answers once, with the conversations or the reason
 * they could not be read.
 *
 * Each conversation comes out as its title and the words of its messages
 * in order, the person's first and the two sides taking turns: consecutive
 * messages of one side join, and what stands before the person's first
 * message is left out. A ZIP is read through its central directory: only
 * `conversations.json` is read from it, and only once its size is known to
 * fit.
 */
import { constants } from 'node:buffer';
import { open, type FileHandle } from 'node:fs/promises';
import { parentPort, workerData } from 'node:worker_threads';
import { inflateRawSync } from 'node:zlib';
import type { ImportedMessage } from '@hearthscale/contract';

interface ExportedConversation {
  title: string;
  messages: ImportedMessage[];
}

export interface ConversationExport {
  /** The app that wrote the export, by the name the person knows it by. */
  source: 'ChatGPT' | 'Claude';
  conversations: ExportedConversation[];
}

/** What the worker answers. */
export type ExportAnswer = { read: ConversationExport } | { failed: string };

/** The largest `conversations.json` the import reads: the longest string
 *  this runtime holds, which `JSON.parse` takes whole. */
const EXPORT_MAX = constants.MAX_STRING_LENGTH;

const megabytes = (bytes: number) => `${Math.ceil(bytes / (1024 * 1024))} MB`;
const tooLarge = (bytes: number) =>
  new Error(
    `This export's conversations.json is ${megabytes(bytes)}, more than the ${megabytes(EXPORT_MAX)} the import reads.`,
  );
const damaged = () => new Error('The archive is damaged.');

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

/** A ChatGPT conversation: the branch its current node ends, root first.
 *  A message with pictures keeps its words; the pictures are left out. */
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
    if (role !== 'user' && role !== 'assistant') return [];
    if (content.content_type !== 'text' && content.content_type !== 'multimodal_text') return [];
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

async function bytesAt(file: FileHandle, at: number, length: number): Promise<Buffer> {
  const out = Buffer.alloc(length);
  const { bytesRead } = await file.read(out, 0, length, at);
  if (bytesRead !== length) throw damaged();
  return out;
}

const END = 0x06054b50;
const END64 = 0x06064b50;
const LOCATOR64 = 0x07064b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const ZIP64_EXTRA = 0x0001;
const FULL16 = 0xffff;
const FULL32 = 0xffffffff;

/** Where a ZIP's central directory starts and how long it is, from its end
 *  record, or from the ZIP64 end record that one points to. */
async function directoryOf(
  file: FileHandle,
  size: number,
): Promise<{ at: number; length: number }> {
  const tailLength = Math.min(size, 22 + FULL16);
  const tailAt = size - tailLength;
  const tail = await bytesAt(file, tailAt, tailLength);
  let end = tail.length - 22;
  while (end >= 0 && tail.readUInt32LE(end) !== END) end--;
  if (end < 0) throw damaged();
  let at = tail.readUInt32LE(end + 16);
  let length = tail.readUInt32LE(end + 12);
  if (tail.readUInt16LE(end + 10) === FULL16 || at === FULL32 || length === FULL32) {
    if (tailAt + end < 20) throw damaged();
    const locator = await bytesAt(file, tailAt + end - 20, 20);
    if (locator.readUInt32LE(0) !== LOCATOR64) throw damaged();
    const recordAt = Number(locator.readBigUInt64LE(8));
    if (recordAt + 56 > size) throw damaged();
    const record = await bytesAt(file, recordAt, 56);
    if (record.readUInt32LE(0) !== END64) throw damaged();
    length = Number(record.readBigUInt64LE(40));
    at = Number(record.readBigUInt64LE(48));
  }
  if (at + length > size) throw damaged();
  return { at, length };
}

/** The bytes of the ZIP's `conversations.json`, wherever in the archive it
 *  stands: its sizes come from the central directory and are checked
 *  before anything of it is read, and inflating it stops at the size the
 *  directory states. */
async function zippedConversations(file: FileHandle, size: number): Promise<Buffer> {
  const where = await directoryOf(file, size);
  const directory = await bytesAt(file, where.at, where.length);
  let at = 0;
  while (at + 46 <= directory.length && directory.readUInt32LE(at) === CENTRAL) {
    const flags = directory.readUInt16LE(at + 8);
    const method = directory.readUInt16LE(at + 10);
    const nameLength = directory.readUInt16LE(at + 28);
    const extraLength = directory.readUInt16LE(at + 30);
    const commentLength = directory.readUInt16LE(at + 32);
    const nameAt = at + 46;
    const name = directory.toString('utf8', nameAt, nameAt + nameLength);
    // A size or offset too large for its field stands in the ZIP64 extra
    // field, in this order, for the fields that are full.
    const sizes = {
      unpacked: directory.readUInt32LE(at + 24),
      packed: directory.readUInt32LE(at + 20),
      local: directory.readUInt32LE(at + 42),
    };
    const extra = directory.subarray(nameAt + nameLength, nameAt + nameLength + extraLength);
    for (let e = 0; e + 4 <= extra.length; e += 4 + extra.readUInt16LE(e + 2)) {
      if (extra.readUInt16LE(e) !== ZIP64_EXTRA) continue;
      let field = e + 4;
      for (const key of ['unpacked', 'packed', 'local'] as const) {
        if (sizes[key] !== FULL32 || field + 8 > extra.length) continue;
        sizes[key] = Number(extra.readBigUInt64LE(field));
        field += 8;
      }
    }
    at = nameAt + nameLength + extraLength + commentLength;
    if (name.split('/').pop() !== 'conversations.json') continue;
    if (sizes.unpacked > EXPORT_MAX) throw tooLarge(sizes.unpacked);
    if (flags & 1 || (method !== 0 && method !== 8)) {
      throw new Error(
        "The archive's conversations.json is packed in a way the import does not read.",
      );
    }
    if (sizes.packed > EXPORT_MAX || sizes.local + 30 > size) throw damaged();
    const local = await bytesAt(file, sizes.local, 30);
    if (local.readUInt32LE(0) !== LOCAL) throw damaged();
    const dataAt = sizes.local + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
    if (dataAt + sizes.packed > size) throw damaged();
    const packed = await bytesAt(file, dataAt, sizes.packed);
    if (method === 0) return packed;
    try {
      return inflateRawSync(packed, { maxOutputLength: Math.max(1, sizes.unpacked) });
    } catch {
      throw damaged();
    }
  }
  throw new Error('The archive holds no conversations.json.');
}

/** The text of the file at `path`: a ZIP's `conversations.json`, or the
 *  file itself. */
async function exportText(path: string): Promise<string> {
  const file = await open(path, 'r');
  try {
    const { size } = await file.stat();
    const head = size >= 2 ? await bytesAt(file, 0, 2) : Buffer.alloc(0);
    const zipped = head[0] === 0x50 && head[1] === 0x4b;
    if (zipped) return new TextDecoder().decode(await zippedConversations(file, size));
    if (size > EXPORT_MAX) throw tooLarge(size);
    return new TextDecoder().decode(await bytesAt(file, 0, size));
  } finally {
    await file.close();
  }
}

/** The conversations of the file at `path`, a ZIP or a JSON file; the
 *  ones with no exchange are left out. */
async function readConversationExport(path: string): Promise<ConversationExport> {
  let json: unknown;
  try {
    json = JSON.parse(await exportText(path));
  } catch (e) {
    if (!(e instanceof SyntaxError)) throw e;
    throw new Error('The file is not a JSON or ZIP data export.');
  }
  const read = conversationsOf(json);
  return {
    source: read.source,
    conversations: read.conversations.filter((c) => c.messages.length > 0),
  };
}

readConversationExport(workerData as string).then(
  (read) => parentPort!.postMessage({ read } satisfies ExportAnswer),
  (e: unknown) =>
    parentPort!.postMessage({
      failed: e instanceof Error ? e.message : String(e),
    } satisfies ExportAnswer),
);
