/**
 * The `find` tool: the workspace walker offered to the model, confined
 * like the rest of the file kit. The root is bound at composition and the
 * model never supplies one; an optional `path` narrows the search and is
 * confined the way `read` confines its path.
 */
import { confine, isInsideAny } from '../paths.ts';
import { rankMatches, relativeTo, walkRoot } from '../walk.ts';
import type { Tool } from '../types.ts';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

export function findTool(
  root: string,
  roots: () => string[],
  deny: () => string[],
  reach: () => boolean,
): Tool {
  return {
    definition: {
      name: 'find',
      description:
        'Find files and folders whose name or path matches a query, ranked by how closely they match. Searches the whole granted root unless path narrows it to one folder. Returns paths, with a trailing slash on a folder.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Text to match against names and paths' },
          path: { type: 'string', description: 'Folder to search in (relative or absolute)' },
          limit: {
            type: 'number',
            description: `Maximum number of matches to return (default ${DEFAULT_LIMIT})`,
          },
        },
        required: ['query'],
      },
    },
    root,
    mutating: false,
    outbound: false,
    async execute(args) {
      const { query, path, limit } = args as { query: string; path?: string; limit?: number };
      const start = path === undefined ? root : confine(root, path, roots, reach);
      const denied = deny();
      if (isInsideAny(start, denied)) {
        throw new Error(`${start} is a protected folder and cannot be searched`);
      }
      const { entries, truncated } = await walkRoot(start, denied);
      const matches = rankMatches(
        entries,
        query,
        root,
        Math.min(limit ?? DEFAULT_LIMIT, MAX_LIMIT),
      );
      if (matches.length === 0) {
        return `No file or folder under ${relativeTo(root, start)} matches "${query}".`;
      }
      const lines = matches.map((m) => (m.dir ? `${m.path}/` : m.path)).join('\n');
      return truncated
        ? `${lines}\n\n[The search stopped at its cap; narrow it with path or a longer query.]`
        : lines;
    },
  };
}
