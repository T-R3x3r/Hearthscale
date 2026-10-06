/**
 * The previews of an open form: `POST /asks/:id/previews` with
 * `AskPreviewRequest` opens the preview the form's server names for one
 * resource a field offers, read from the form itself, so a window shows
 * only what the server offered. A preview that calls one of the server's
 * tools runs as the person's act outside any conversation, on the
 * dispatcher's one path with its consent, and answers the tool's result
 * and the view that renders it; one that names a resource answers the
 * resource's text.
 */
import { Hono } from 'hono';
import type { AppCallResult, Ask } from '@hearthscale/contract';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import type { McpSources } from '../connectors/sources.ts';
import type { Asks } from '../consent/asks.ts';
import type { AppCalls } from './app-calls.ts';

interface PreviewRoutesOptions {
  asks: Asks;
  calls: AppCalls;
  mcp: McpSources;
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What a form names as the preview of one resource of one field: a tool
 *  of its server with its arguments, or a resource it serves; null where
 *  it names none. */
function previewOf(
  schema: Json | undefined,
  field: string,
  uri: string,
): { tool: string; arguments: Json } | { resource: string } | null {
  const property = isObject(schema?.properties) ? schema.properties[field] : undefined;
  const input = isObject(property) ? property['x-openai-input'] : undefined;
  const options = isObject(input) && Array.isArray(input.options) ? input.options : [];
  const option = options.find((o): o is Json => isObject(o) && o.uri === uri);
  const meta = option?._meta;
  const preview = isObject(meta) ? meta['openai/preview'] : undefined;
  const target = isObject(preview) ? preview.target : undefined;
  if (!isObject(target)) return null;
  if (target.type === 'mcp_app_tool' && typeof target.name === 'string' && target.name.trim()) {
    return { tool: target.name, arguments: isObject(target.arguments) ? target.arguments : {} };
  }
  if (target.type === 'resource_link' && typeof target.uri === 'string' && target.uri) {
    return { resource: target.uri };
  }
  return null;
}

/** The server that asked: the tool's source, else the app that asked. */
function sourceOf(ask: Ask): string | null {
  return ask.facts.source ?? (ask.principal.kind === 'app' ? ask.principal.id : null);
}

export function previewRoutes(options: PreviewRoutesOptions): Hono<{ Variables: Variables }> {
  const { asks, calls, mcp } = options;
  const app = new Hono<{ Variables: Variables }>();
  app.post('/:id/previews', scoped('surface'), async (c) => {
    const ask = asks.list().find((a) => a.id === c.req.param('id') && a.kind === 'elicitation');
    if (!ask) throw new Refusal('not-found', 'no open form with this id');
    const body = (await c.req.json().catch(() => null)) as unknown;
    if (!isObject(body) || typeof body.field !== 'string' || typeof body.uri !== 'string') {
      throw new Refusal('invalid', 'the body is { field, uri }');
    }
    const preview = previewOf(ask.facts.schema, body.field, body.uri);
    const source = sourceOf(ask);
    if (!preview || !source) {
      throw new Refusal('not-found', `the form offers no preview of ${body.uri}`);
    }
    if ('tool' in preview) {
      return c.json(
        await calls.answer(source, preview.tool, preview.arguments, {
          label: 'Preview',
          signal: c.req.raw.signal,
        }),
      );
    }
    const read = await mcp.read(source, preview.resource);
    const text = read.contents
      .flatMap((content) =>
        'text' in content && typeof content.text === 'string' ? [content.text] : [],
      )
      .join('\n');
    if (!text) throw new Refusal('unavailable', `${preview.resource} holds no text to preview`);
    const answer: AppCallResult = { content: [{ kind: 'text', text }] };
    return c.json(answer);
  });
  return app;
}
