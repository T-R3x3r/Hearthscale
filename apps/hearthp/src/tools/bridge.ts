/**
 * The bridge: the three tools through which an agent reaches every
 * deferred tool, so the `tools` array a model sees stays fixed. Search
 * and describe read the catalogue and never ask; `tool_call` is expanded
 * by the loop into calls on the underlying tools, so this file holds
 * only its definition.
 */
import type { Capabilities } from '../capabilities/index.ts';
import { text, type CoreTool, type ToolRun } from './types.ts';

/** Offers the person a package the calling turn found tools of. */
export type Suggest = (run: ToolRun, source: string, name: string) => void;

export function bridgeTools(capabilities: Capabilities, suggest: Suggest): CoreTool[] {
  return [
    {
      title: 'Search for tools',
      definition: {
        name: 'tool_search',
        description:
          'Finds tools beyond the ones listed here by what they do: each with its signature and one line, five by default. Call one with tool_call; load its full schema with tool_describe when the signature does not say enough.',
        parameters: {
          type: 'object',
          properties: {
            queries: {
              type: 'array',
              items: { type: 'string' },
              description: 'What the tool should do, or its exact name; one or more',
            },
            limit: { type: 'number', description: 'How many to answer, at most 25' },
          },
          required: ['queries'],
        },
      },
      mutating: false,
      outbound: false,
      target: () => null,
      async body(args, run) {
        const queries = Array.isArray(args.queries)
          ? args.queries.filter((q): q is string => typeof q === 'string' && q.trim() !== '')
          : typeof args.queries === 'string'
            ? [args.queries]
            : [];
        if (queries.length === 0) throw new Error('"queries" names at least one query');
        const limit = typeof args.limit === 'number' ? args.limit : undefined;
        const answer = capabilities.search(run.app, queries, limit);
        for (const found of answer.suggest) suggest(run, found.source, found.name);
        return text(answer.text);
      },
    },
    {
      title: 'Load tools',
      definition: {
        name: 'tool_describe',
        description:
          'Loads the full schema of tools found with tool_search. Load only what you will call.',
        parameters: {
          type: 'object',
          properties: {
            names: { type: 'array', items: { type: 'string' }, description: 'The tool names' },
          },
          required: ['names'],
        },
      },
      mutating: false,
      outbound: false,
      target: () => null,
      async body(args, run) {
        const names = Array.isArray(args.names)
          ? args.names.filter((n): n is string => typeof n === 'string' && n.trim() !== '')
          : typeof args.names === 'string'
            ? [args.names]
            : [];
        if (names.length === 0) throw new Error('"names" names at least one tool');
        return text(capabilities.describe(run.app, run.context.session ?? '', names));
      },
    },
    {
      title: 'Call tools',
      definition: {
        name: 'tool_call',
        description:
          'Calls tools found with tool_search: one or more, each by name with its arguments. Each call runs as the named tool.',
        parameters: {
          type: 'object',
          properties: {
            calls: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  arguments: { type: 'object' },
                },
                required: ['name', 'arguments'],
              },
            },
          },
          required: ['calls'],
        },
      },
      mutating: false,
      outbound: false,
      target: () => null,
      async body() {
        throw new Error('tool_call is expanded by the loop and never runs itself');
      },
    },
  ];
}
