/**
 * Session titles. After a turn finishes, a session that no title entry has
 * named and that is not a helper gets a title of two or three words from
 * the utility role, read from its first exchange; a fork is named from the
 * first exchange after the fork point. It runs detached from the turn and
 * checks for a title again before it appends, so a name the person gave
 * in the meantime wins. A failed attempt writes nothing, and the next turn
 * tries again.
 */
import type { AgentPart, Entry, UserPart } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { LocalLog } from '../boot/log.ts';
import type { ModelRegistry, ResolvedCard } from '../models/registry.ts';
import type { EventBus } from './bus.ts';
import { pathTo, type SessionStore } from './store/store.ts';

const TITLE_CHARS = 32;
const TITLE_DEADLINE_MS = 20_000;

const INSTRUCTIONS = [
  'You name conversations for a sidebar.',
  `Answer with a title of two or three words, never more, at most ${TITLE_CHARS} characters, in the language of the message, that says what the conversation is about.`,
  'Examples: "Greeting", "Blue sky physics", "Python list sorting", "Trip to Lisbon".',
].join(' ');

const TITLE_SCHEMA = {
  type: 'object',
  properties: { title: { type: 'string', maxLength: TITLE_CHARS } },
  required: ['title'],
  additionalProperties: false,
};

export interface TitlesOptions {
  store: SessionStore;
  models: ModelRegistry;
  apps: AppCatalogue;
  bus: EventBus;
  log: LocalLog;
}

function textOf(parts: readonly (UserPart | AgentPart)[]): string {
  return parts
    .map((p) => (p.kind === 'text' ? p.text : ''))
    .join(' ')
    .trim();
}

/** A title without quotes, labels, markup or end punctuation, cut at a
 *  word to its length. */
function clean(raw: string): string {
  const bare = raw
    .replace(/^(title|name)\s*:\s*/i, '')
    .replace(/[*`#]+/g, '')
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .replace(/[.。!?:;,]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (bare.length <= TITLE_CHARS) return bare;
  const clipped = bare.slice(0, TITLE_CHARS);
  const space = clipped.lastIndexOf(' ');
  return (space > 0 ? clipped.slice(0, space) : clipped).trim();
}

export class Titles {
  /** The sessions a title is being made for, so two turns ask once. */
  private readonly naming = new Set<string>();

  constructor(private readonly options: TitlesOptions) {}

  /** Names the session when it has no title yet; never throws. */
  async after(sessionId: string): Promise<void> {
    if (this.naming.has(sessionId)) return;
    this.naming.add(sessionId);
    try {
      await this.name(sessionId);
    } catch (e) {
      await this.options.log.write(
        'titles',
        'info',
        `${sessionId.slice(0, 8)}: no title: ${e instanceof Error ? e.message : String(e)}`,
      );
    } finally {
      this.naming.delete(sessionId);
    }
  }

  private async name(sessionId: string): Promise<void> {
    const { store, models, apps, bus } = this.options;
    const state = await store.open(sessionId);
    if (!state || state.titled || state.created.spawnedBy) return;
    const exchange = await this.exchangeOf(sessionId);
    if (!exchange) return;
    const agent = apps.agentOf(state.created.app, state.created.agent);
    if (typeof agent === 'string') throw new Error(agent);
    const choice = models.choose('utility', {
      app: state.created.app,
      agent: agent.agent,
      session: state.model,
    });
    if (typeof choice === 'string') throw new Error(choice);
    const card = choice.card as ResolvedCard;
    const deadline = new AbortController();
    const timer = setTimeout(() => deadline.abort(), TITLE_DEADLINE_MS);
    let raw = '';
    try {
      for await (const delta of models.complete(
        card,
        {
          messages: [
            { role: 'system', content: INSTRUCTIONS },
            { role: 'user', content: exchange },
          ],
          format: { name: 'title', schema: TITLE_SCHEMA },
          reasoning: 'none',
          sampling: { temperature: 0.3, maxTokens: 64 },
        },
        deadline.signal,
      )) {
        if ('done' in delta) {
          if (delta.error) throw new Error(delta.error);
          break;
        }
        if (!delta.reasoning) raw += delta.text;
      }
    } finally {
      clearTimeout(timer);
    }
    const answer = JSON.parse(raw.trim()) as { title?: unknown };
    const title = typeof answer.title === 'string' ? clean(answer.title) : '';
    if (!title) throw new Error(`the answer named no title: ${raw.slice(0, 200)}`);
    const fresh = await store.open(sessionId);
    if (!fresh || fresh.titled) return;
    bus.emit({
      type: 'entry',
      entry: await store.append(
        sessionId,
        { type: 'session.title', title },
        { by: { kind: 'core' }, origin: 'user' },
      ),
    });
    bus.emit({ type: 'session.changed', session: sessionId });
  }

  /** The first message and the first reply with text on the leaf path,
   *  after the fork point for a fork; null until both exist. */
  private async exchangeOf(sessionId: string): Promise<string | null> {
    const { store } = this.options;
    const state = (await store.open(sessionId))!;
    let path: Entry[] = await store.leafPath(sessionId);
    const from = state.created.forkedFrom;
    if (from) {
      const source = await store.open(from.session);
      if (source) path = path.slice(pathTo(source, from.leaf).length);
    }
    const message = path.find((e) => e.type === 'user.message');
    const reply = path.find(
      (e) => e.type === 'agent.message' && e.parts.some((p) => p.kind === 'text' && p.text.trim()),
    );
    if (message?.type !== 'user.message' || reply?.type !== 'agent.message') return null;
    return [
      `Message: ${textOf(message.parts).slice(0, 600)}`,
      '',
      `Reply: ${textOf(reply.parts).slice(0, 300)}`,
    ].join('\n');
  }
}
