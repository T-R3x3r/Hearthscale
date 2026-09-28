/**
 * The `grep` tool: content search under a root as a Node walk, grouped by
 * file with `N: text` lines cut at 500 characters, honouring the roots and
 * the deny-read set. Binary files and files over a size bound are skipped.
 */
import { readFile, stat } from 'node:fs/promises';
import { isInside } from './paths.ts';
import { resolveForBody, resolveIn } from '../session/roots.ts';
import { globToRegExp } from './find.ts';
import { numberArg, outputCap, stringArg, text, type CoreTool } from './types.ts';
import { relativeTo, walkRoot } from './walk.ts';

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;
const LINE_CAP = 500;
/** Files larger than this are not searched. */
const FILE_CAP = 4 * 1024 * 1024;

export const grepTool: CoreTool = {
  title: 'Search in files',
  definition: {
    name: 'grep',
    description:
      'Searches inside files under a root for a regular expression (or a literal with literal=true), answering hits grouped by file as "N: text". 100 hits by default; narrow with path or glob. Use read to open a file it names.',
    parameters: {
      type: 'object',
      properties: {
        root: { type: 'string', description: 'The root handle to search in' },
        pattern: {
          type: 'string',
          description: 'A regular expression, or a literal string with literal=true',
        },
        path: {
          type: 'string',
          description: 'A folder inside the root, or an absolute folder, to narrow the search to',
        },
        glob: { type: 'string', description: 'Only files whose path matches, such as "**/*.ts"' },
        ignoreCase: { type: 'boolean' },
        literal: { type: 'boolean', description: 'Match the pattern as plain text' },
        context: { type: 'number', description: 'Lines of context around each hit' },
        limit: { type: 'number', description: `How many hits (default ${DEFAULT_LIMIT})` },
      },
      required: ['root', 'pattern'],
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
    const deny = run.denyRead.filter((d) => !isInside(start, d));
    const raw = stringArg(args, 'pattern');
    const flags = args.ignoreCase === true || args.ignoreCase === 'true' ? 'i' : '';
    let pattern: RegExp;
    try {
      pattern = new RegExp(
        args.literal === true || args.literal === 'true'
          ? raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          : raw,
        flags,
      );
    } catch (e) {
      throw new Error(`the pattern does not parse: ${e instanceof Error ? e.message : String(e)}`);
    }
    const only =
      typeof args.glob === 'string' && args.glob
        ? globToRegExp(args.glob.replaceAll('\\', '/'))
        : null;
    const context = Math.max(0, Math.floor(numberArg(args, 'context') ?? 0));
    const limit = Math.min(
      Math.max(1, Math.floor(numberArg(args, 'limit') ?? DEFAULT_LIMIT)),
      MAX_LIMIT,
    );
    const cap = outputCap(run.contextTokens);

    const { entries, truncated } = await walkRoot(start, deny, { fresh: true });
    const files = entries.filter((e) => !e.dir).map((e) => e.path);
    const single = !(await stat(start)).isDirectory();
    const candidates = single ? [start] : files;
    const groups: string[] = [];
    let hits = 0;
    let size = 0;
    let stopped = false;
    for (const file of candidates) {
      if (run.signal.aborted) break;
      const rel = relativeTo(start, file);
      if (only && !only.test(rel) && !only.test(rel.slice(rel.lastIndexOf('/') + 1))) continue;
      let bytes: Buffer;
      try {
        if ((await stat(file)).size > FILE_CAP) continue;
        bytes = await readFile(file);
      } catch {
        continue;
      }
      if (bytes.subarray(0, 8192).includes(0)) continue;
      const lines = bytes.toString('utf8').split(/\r?\n/);
      const rows: string[] = [];
      for (let i = 0; i < lines.length; i++) {
        if (!pattern.test(lines[i]!)) continue;
        hits++;
        const from = Math.max(0, i - context);
        const to = Math.min(lines.length, i + context + 1);
        for (let k = from; k < to; k++) {
          const line = lines[k]!;
          const shown = line.length > LINE_CAP ? `${line.slice(0, LINE_CAP)} […]` : line;
          rows.push(`${k + 1}${k === i ? ':' : '-'} ${shown}`);
        }
        if (context > 0) rows.push('--');
        if (hits >= limit) break;
      }
      if (rows.length === 0) continue;
      const group = `${single ? resolved.root.handle : rel}\n${rows.join('\n')}`;
      size += Buffer.byteLength(group) + 2;
      if (size > cap) {
        stopped = true;
        break;
      }
      groups.push(group);
      if (hits >= limit) {
        stopped = true;
        break;
      }
    }
    if (groups.length === 0) {
      return text(
        `No line under ${resolved.root.handle} matches /${raw}/.${truncated ? ' The walk stopped at its cap.' : ''}`,
      );
    }
    let out = groups.join('\n\n');
    if (stopped)
      out += `\n\n[Stopped at ${hits} hits; narrow the search with path, glob or a longer pattern.]`;
    else if (truncated) out += '\n\n[The walk stopped at its cap; narrow it with path.]';
    return text(out);
  },
};
