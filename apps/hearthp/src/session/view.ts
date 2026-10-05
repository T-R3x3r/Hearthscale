/**
 * The model's view of a branch: the leaf path as chat messages, with the
 * turn block on the newest user message, every tool result placed after
 * the message that proposed its call in the model's call order, and
 * adjacent messages of one role merged, because some chat templates
 * refuse two in a row. A picture, the person's or one a tool answered,
 * reaches a vision card as pixels on the newest two user turns and as its
 * description before that; the pictures of tool results follow the
 * results of their message as one message of their own. A card that
 * cannot see reads the description in place of every picture, fenced as
 * untrusted with a nonce of its own, or a one-line placeholder that says
 * why there is none. The files a person named reach the model as one
 * block of root handles and paths to open with the read tool, a skill
 * named for the turn as the root to read its SKILL.md from, and the items
 * mentioned from apps as one fenced block of names, apps and addresses.
 * The context a view pushed reaches the model fenced as untrusted text
 * from its app.
 */
import { statSync } from 'node:fs';
import {
  structuredText,
  type AgentPart,
  type ChatContentPart,
  type ChatMessage,
  type ContextPart,
  type Entry,
  type MentionPart,
  type SessionRoot,
  type SkillRow,
  type UserPart,
} from '@hearthscale/contract';
import { isImage } from '../models/vision.ts';
import { fenced } from './prompt.ts';
import { resolveIn } from './roots.ts';
import { skillHandle } from './skills.ts';
import type { Described } from './store/store.ts';

/** How many of the newest user turns a vision card gets pixels for. */
const PIXEL_TURNS = 2;

/** The entries of a branch whose pictures a vision card gets as pixels:
 *  those of its newest `PIXEL_TURNS` user turns. Every other picture goes
 *  as its description. */
export function pixelEntries(path: Entry[]): Set<string> {
  const userTurns = path.filter((e) => e.type === 'user.message').length;
  const pixelled = new Set<string>();
  let userSeen = 0;
  for (const entry of path) {
    if (entry.type === 'user.message') userSeen += 1;
    if (userSeen > userTurns - PIXEL_TURNS) pixelled.add(entry.id);
  }
  return pixelled;
}

type ToolResult = Extract<Entry, { type: 'tool.result' }>;

/** A result as the model reads it: its text, with its structured object
 *  written out and cut when no text carries it, and its pictures as
 *  pixels when `pixels` holds, else as their descriptions. */
function resultOf(
  result: ToolResult,
  pixels: boolean,
  descriptions: Map<string, Described>,
): { text: string; pictures: ChatContentPart[] } {
  const pictures: ChatContentPart[] = [];
  const lines = result.content.map((part) => {
    switch (part.kind) {
      case 'text':
        return part.text;
      case 'asset': {
        if (!isImage(part.mediaType)) {
          return `[asset ${part.asset} (${part.mediaType}${part.name ? `, ${part.name}` : ''})]`;
        }
        const name = part.name ?? part.asset;
        if (!pixels) return describedWords(name, descriptions.get(part.asset));
        pictures.push({ type: 'image', asset: part.asset, mediaType: part.mediaType });
        return `[picture "${name}", shown after the results]`;
      }
      case 'resource_link':
        return `[link ${part.uri}${part.name ? ` ${part.name}` : ''}]`;
    }
  });
  if (result.structured && !result.content.some((p) => p.kind === 'text')) {
    lines.push(structuredText(result.structured));
  }
  return { text: lines.join('\n'), pictures };
}

export interface ViewOptions {
  /** Whether the card reads image parts. */
  vision: boolean;
  descriptions: Map<string, Described>;
  /** The fold's summary, sent first as derived and untrusted text, or
   *  null while nothing is folded. */
  summary: string | null;
  /** The roots the session reaches, which the named files resolve in. */
  roots: SessionRoot[];
  /** The skills the session's agent carries. */
  skills: SkillRow[];
}

/** Whether a named path is a folder of its root. */
function isFolder(part: Extract<UserPart, { kind: 'file' }>, roots: SessionRoot[]): boolean {
  const resolved = resolveIn(roots, part.root, part.path);
  if (typeof resolved === 'string' || 'outside' in resolved) return false;
  try {
    return statSync(resolved.path).isDirectory();
  } catch {
    return false;
  }
}

/** The words a message's named files, skills and mentioned items become:
 *  one block for the files, one line per skill, then one fenced block for
 *  the items. Empty when it names none. */
function namedWords(parts: UserPart[], roots: SessionRoot[], skills: SkillRow[]): string {
  const lines: string[] = [];
  const files = parts.filter((p): p is Extract<UserPart, { kind: 'file' }> => p.kind === 'file');
  if (files.length > 0) {
    lines.push(
      'Attached files, to open with the read tool:',
      ...files.map(
        (f) => `- root ${f.root}, path ${f.path || '.'}${isFolder(f, roots) ? ' (a folder)' : ''}`,
      ),
    );
  }
  for (const part of parts) {
    if (part.kind !== 'skill') continue;
    const skill = skills.find((s) => s.name === part.name);
    lines.push(
      skill
        ? `Use the skill ${part.name}: read root ${skillHandle(skill.path)}, path SKILL.md first.`
        : `The person named the skill ${part.name}, which you no longer carry.`,
    );
  }
  const mentions = parts.filter((p): p is MentionPart => p.kind === 'mention');
  if (mentions.length > 0) {
    lines.push(
      'Items the person mentioned, each to reach through the tools of its app:',
      fenced('mentions', mentions.map(mentionLine).join('\n')),
    );
  }
  return lines.join('\n');
}

/** One mentioned item as the model reads it: its name, its title and
 *  media type when the app gave them, its app and its address. */
function mentionLine({ app, item }: MentionPart): string {
  const title = item.title ? ` "${item.title}"` : '';
  const type = item.mimeType ? ` (${item.mimeType})` : '';
  return `- ${item.name}${title}${type}, from the app ${app}: ${item.uri}`;
}

/** The words a picture becomes for a model that does not get its pixels. */
function describedWords(name: string, described: Described | undefined): string {
  if (described?.text !== undefined) {
    return `[picture "${name}", described by ${described.model}]\n${fenced(`picture ${name}`, described.text)}`;
  }
  const reason =
    described?.reason === 'over_budget'
      ? 'it did not fit the window'
      : described?.reason === 'vision_model_absent'
        ? 'this computer has no vision model'
        : described?.reason === 'engine_failed'
          ? 'the vision model failed'
          : 'it has not been described';
  return `[picture "${name}": no description, ${reason}]`;
}

/** A context chip a message carries, as the model reads it: fenced as
 *  text from the app whose view pushed it, a picture as a picture or its
 *  description, any other file as an attachment to read. */
function contextOf(
  part: ContextPart,
  pixels: boolean,
  descriptions: Map<string, Described>,
): ChatContentPart[] {
  const source = `app:${part.app}`;
  const label = part.title ? `${part.title}:\n` : '';
  const { content } = part;
  switch (content.kind) {
    case 'text':
      return [{ type: 'text', text: fenced(source, `${label}${content.text}`) }];
    case 'resource_link':
      return [
        {
          type: 'text',
          text: fenced(
            source,
            `${label}[link ${content.uri}${content.name ? ` ${content.name}` : ''}]`,
          ),
        },
      ];
    case 'asset': {
      const name = content.name ?? content.asset;
      if (!isImage(content.mediaType)) {
        return [
          {
            type: 'text',
            text: `[attachment "${name}" (${content.mediaType}) from the ${part.app} app, asset ${content.asset}: read it with read { root: "asset", path: "${content.asset}" }]`,
          },
        ];
      }
      if (!pixels) {
        return [{ type: 'text', text: describedWords(name, descriptions.get(content.asset)) }];
      }
      return [
        { type: 'text', text: `[picture "${name}" from the ${part.app} app]` },
        { type: 'image', asset: content.asset, mediaType: content.mediaType },
      ];
    }
  }
}

/** The messages a branch sends, oldest first. Entries with no
 *  model-facing role, and replies that carried nothing, are left out. */
export function messagesOf(path: Entry[], turnBlock: string, options: ViewOptions): ChatMessage[] {
  const messages: ChatMessage[] = [];
  let newestUser = -1;
  const results = new Map<string, ToolResult>();
  for (const entry of path) if (entry.type === 'tool.result') results.set(entry.callId, entry);
  const pixelled = options.vision ? pixelEntries(path) : new Set<string>();
  if (options.summary) {
    messages.push({
      role: 'user',
      content: `Earlier messages of this conversation were summarised to fit the window:
${fenced('summary of earlier messages', options.summary)}`,
    });
  }
  for (const entry of path) {
    switch (entry.type) {
      case 'user.message': {
        const pixels = pixelled.has(entry.id);
        const parts: ChatContentPart[] = [];
        for (const p of entry.parts) {
          if (p.kind === 'mention') continue;
          if (p.kind === 'file' || p.kind === 'skill') continue;
          if (p.kind === 'context') {
            parts.push(...contextOf(p, pixels, options.descriptions));
          } else if (p.kind === 'text') {
            parts.push({ type: 'text', text: p.text });
          } else if (isImage(p.mediaType)) {
            if (pixels) parts.push({ type: 'image', asset: p.asset, mediaType: p.mediaType });
            else
              parts.push({
                type: 'text',
                text: describedWords(p.name, options.descriptions.get(p.asset)),
              });
          } else {
            parts.push({
              type: 'text',
              text: `[attachment "${p.name}" (${p.mediaType}), asset ${p.asset}: read it with read { root: "asset", path: "${p.asset}" }]`,
            });
          }
        }
        const named = namedWords(entry.parts, options.roots, options.skills);
        if (named) parts.push({ type: 'text', text: named });
        messages.push({ role: 'user', content: compact(parts) });
        newestUser = messages.length - 1;
        break;
      }
      case 'app.entry': {
        if (entry.context === undefined) break;
        messages.push({ role: 'user', content: fenced(`app:${entry.app}`, entry.context) });
        break;
      }
      case 'agent.message': {
        const text = replyText(entry.parts);
        if (!text && !entry.toolCalls?.length) break;
        messages.push({
          role: 'assistant',
          content: text,
          ...(entry.toolCalls?.length && { toolCalls: entry.toolCalls }),
        });
        const pixels = pixelled.has(entry.id);
        const pictures: ChatContentPart[] = [];
        for (const call of entry.toolCalls ?? []) {
          const result = results.get(call.id);
          const read = result && resultOf(result, pixels, options.descriptions);
          if (read) pictures.push(...read.pictures);
          messages.push({
            role: 'tool',
            toolCallId: call.id,
            content: read
              ? read.text || '(no output)'
              : 'This call has no result: the turn was interrupted before it finished.',
          });
        }
        // A tool message carries text only, so the pictures the calls
        // answered follow them in a message of their own.
        if (pictures.length > 0) {
          messages.push({
            role: 'user',
            content: [
              { type: 'text', text: 'The pictures the tool results above answered:' },
              ...pictures,
            ],
          });
        }
        break;
      }
    }
  }
  if (newestUser >= 0 && turnBlock) {
    const user = messages[newestUser]!;
    user.content = appended(user.content, turnBlock);
  }
  return merged(messages);
}

/** The text parts of a reply, joined. */
export function replyText(parts: AgentPart[]): string {
  return parts
    .filter((p) => p.kind === 'text')
    .map((p) => p.text)
    .join('');
}

/** Text parts joined by newlines; a run of text only is one string. */
function compact(parts: ChatContentPart[]): string | ChatContentPart[] {
  const out: ChatContentPart[] = [];
  for (const part of parts) {
    const last = out.at(-1);
    if (part.type === 'text' && last?.type === 'text') last.text = `${last.text}\n${part.text}`;
    else out.push({ ...part });
  }
  if (out.every((p) => p.type === 'text'))
    return out.map((p) => (p as { text: string }).text).join('\n');
  return out;
}

/** More text on the end of a message, whatever shape its content has. */
function appended(content: ChatMessage['content'], text: string, gap = ''): ChatMessage['content'] {
  if (typeof content === 'string') return `${content}${gap}${text}`;
  const last = content.at(-1);
  if (last?.type === 'text')
    return [...content.slice(0, -1), { type: 'text', text: `${last.text}${gap}${text}` }];
  return [...content, { type: 'text', text }];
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
      !last.toolCalls &&
      !message.toolCalls
    ) {
      if (typeof message.content === 'string') {
        last.content = appended(last.content, message.content, '\n\n');
      } else {
        const head =
          typeof last.content === 'string'
            ? [{ type: 'text' as const, text: last.content }]
            : last.content;
        last.content = [...head, ...message.content.map((p) => ({ ...p }))];
      }
      continue;
    }
    out.push({ ...message });
  }
  return out;
}
