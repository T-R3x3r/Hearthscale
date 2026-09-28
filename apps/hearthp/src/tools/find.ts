/**
 * The `find` tool: files and folders under a root whose name or path
 * matches a glob or a plain query, ranked by how closely they match, with
 * a trailing slash on a folder. The walk prunes the deny-read set and says
 * when it stopped at its cap.
 */
import { isInside } from './paths.ts';
import { resolveForBody, resolveIn } from '../session/roots.ts';
import { numberArg, stringArg, text, type CoreTool } from './types.ts';
import { rankMatches, relativeTo, walkRoot, type WalkEntry } from './walk.ts';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

/** A glob over a relative path with `/` separators: `*` inside a segment,
 *  `**` across segments, `?` one character. */
export function globToRegExp(glob: string): RegExp {
  let out = '^';
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i]!;
    if (ch === '*') {
      if (glob[i + 1] === '*') {
        out += '.*';
        i++;
        if (glob[i + 1] === '/') i++;
      } else out += '[^/]*';
    } else if (ch === '?') out += '[^/]';
    else out += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`${out}$`, 'i');
}

const isGlob = (query: string) => /[*?[]/.test(query);

export const findTool: CoreTool = {
  title: 'Find files',
  definition: {
    name: 'find',
    description:
      'Finds files and folders by name under a root: a glob such as "**/*.md" or a plain name, ranked by closeness, folders with a trailing slash. 50 results by default, 200 at most; narrow with path. Use grep to search inside files.',
    parameters: {
      type: 'object',
      properties: {
        root: { type: 'string', description: 'The root handle to search in' },
        query: { type: 'string', description: 'A glob or a name to match' },
        path: {
          type: 'string',
          description: 'A folder inside the root, or an absolute folder, to narrow the search to',
        },
        limit: { type: 'number', description: `How many results (default ${DEFAULT_LIMIT})` },
      },
      required: ['root', 'query'],
    },
  },
  mutating: false,
  outbound: false,
  target: (args, roots) =>
    resolveIn(roots, stringArg(args, 'root'), stringArg(args, 'path', false)),
  async body(args, run) {
    const resolved = resolveForBody(
      run.roots,
      stringArg(args, 'root'),
      stringArg(args, 'path', false),
    );
    const start = resolved.path;
    const query = stringArg(args, 'query').trim();
    // A protected folder the ladder let through is walked; protected
    // folders beneath any other are pruned.
    const deny = run.denyRead.filter((d) => !isInside(start, d));
    const { entries, truncated } = await walkRoot(start, deny, { fresh: true });
    const limit = Math.min(
      Math.max(1, Math.floor(numberArg(args, 'limit') ?? DEFAULT_LIMIT)),
      MAX_LIMIT,
    );
    let matches: WalkEntry[];
    if (isGlob(query)) {
      const pattern = globToRegExp(query.replaceAll('\\', '/'));
      matches = entries
        .map((e) => ({ path: relativeTo(start, e.path), dir: e.dir }))
        .filter(
          (e) => pattern.test(e.path) || pattern.test(e.path.slice(e.path.lastIndexOf('/') + 1)),
        )
        .sort((a, b) => a.path.length - b.path.length || a.path.localeCompare(b.path))
        .slice(0, limit);
    } else {
      matches = rankMatches(entries, query, start, limit);
    }
    const where =
      relativeTo(resolved.root.path, start) === start
        ? resolved.root.handle
        : `${resolved.root.handle}/${relativeTo(resolved.root.path, start)}`;
    if (matches.length === 0) {
      return text(
        `No file or folder under ${where} matches "${query}".${truncated ? ' The walk stopped at its cap, so narrow it with path.' : ''}`,
      );
    }
    const lines = matches.map((m) => (m.dir ? `${m.path}/` : m.path)).join('\n');
    return text(
      truncated
        ? `${lines}\n\n[The walk stopped at its cap; narrow it with path or a longer query.]`
        : lines,
    );
  },
};
