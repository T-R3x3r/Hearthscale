/**
 * The composer's `@` list: `GET /mentions?q=` asks every app that may run
 * and declares `mentions` for its items, with the words typed after `@`,
 * all at once, and answers one group per app whose tool answered, in the
 * catalogue's order. The search runs inside the app's accepted consent
 * fact `mentions:<tool>`, at every level, as the person's act; what its
 * body asks for keeps its own rules. An app whose search fails or answers
 * no `MentionResult` has no group, and the log keeps why.
 */
import { Hono } from 'hono';
import {
  mentionsFact,
  type MentionGroup,
  type MentionItem,
  type MentionSearch,
  type Structured,
} from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { scoped, type Variables } from '../authority/principals.ts';
import type { LocalLog } from '../boot/log.ts';
import { settledWords, type AppCalls } from './app-calls.ts';

interface MentionRoutesOptions {
  apps: AppCatalogue;
  calls: AppCalls;
  log: LocalLog;
}

/** A value as a `MentionItem`, with its fields alone: a `uri` and a
 *  `name`, and a `title` and a `mimeType` when it has them as text; null
 *  for a value that is not one. */
export function mentionItemOf(value: unknown): MentionItem | null {
  if (typeof value !== 'object' || value === null) return null;
  const { uri, name, title, mimeType } = value as Record<string, unknown>;
  if (typeof uri !== 'string' || !uri || typeof name !== 'string' || !name) return null;
  if (title !== undefined && typeof title !== 'string') return null;
  if (mimeType !== undefined && typeof mimeType !== 'string') return null;
  return { uri, name, ...(title && { title }), ...(mimeType && { mimeType }) };
}

/** The items of a mention tool's structured result; throws what a result
 *  that is not a `MentionResult` lacks. */
function itemsOf(structured: Structured | undefined): MentionItem[] {
  const items = (structured as { items?: unknown } | undefined)?.items;
  if (!Array.isArray(items)) throw new Error('the result has no "items" list');
  return items.map((value: unknown, index) => {
    const item = mentionItemOf(value);
    if (!item) throw new Error(`item ${index} is no { uri, name, title?, mimeType? }`);
    return item;
  });
}

export function mentionRoutes(options: MentionRoutesOptions): Hono<{ Variables: Variables }> {
  const { apps, calls, log } = options;
  const app = new Hono<{ Variables: Variables }>();
  app.get('/', scoped('surface'), async (c) => {
    const query = c.req.query('q') ?? '';
    const searched = apps
      .records()
      .filter((record) => record.manifest.mentions && apps.runnable(record.id) === null);
    const groups = await Promise.all(
      searched.map(async (record): Promise<MentionGroup | null> => {
        try {
          const search: MentionSearch = { query };
          const tool = record.manifest.mentions!.tool;
          const settled = await calls.call(
            record.id,
            tool,
            { ...search },
            {
              label: `@${query}`,
              signal: c.req.raw.signal,
              given: mentionsFact(tool),
            },
          );
          if (settled.isError) throw new Error(settledWords(settled));
          return { app: record.id, items: itemsOf(settled.structured) };
        } catch (e) {
          await log.write(
            `app:${record.id}`,
            'warn',
            `the mention search failed: ${e instanceof Error ? e.message : String(e)}`,
          );
          return null;
        }
      }),
    );
    return c.json(groups.filter((group) => group !== null));
  });
  return app;
}
