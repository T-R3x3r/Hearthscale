/**
 * The bridge: the two tools through which an agent reaches every deferred
 * tool, so the `tools` array a model sees stays fixed. Search reads the
 * catalogue, never asks, and answers each match's whole definition, so a
 * found tool can be called at once; `tool_call` is expanded by the loop
 * into calls on the underlying tools, so this file holds only its
 * definition.
 */
import type { Capabilities } from '../capabilities/index.ts';
import type { CoreTool, ToolRun } from './types.ts';

/** Offers the person a package the calling turn found tools of. */
export type Suggest = (run: ToolRun, source: string, name: string) => void;

export function bridgeTools(capabilities: Capabilities, suggest: Suggest): CoreTool[] {
  return [
    {
      title: 'Search for tools',
      definition: {
        name: 'tool_search',
        description:
          "Finds tools beyond the ones listed here by what they do, five by default, and answers each one's whole definition: its description, its input and the type of its result. Call a found tool at once with tool_call.",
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
        return {
          content: [{ kind: 'text', text: answer.text }],
          structured: { found: answer.found },
        };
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
