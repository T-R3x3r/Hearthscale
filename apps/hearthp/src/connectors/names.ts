/**
 * The names a model calls MCP tools by. An MCP tool name may carry dots
 * and slashes, which model APIs refuse in a function name, and a model API
 * takes at most 64 characters. A tool is offered as `<source>_<name>`
 * with every character outside `[A-Za-z0-9_-]` turned into `_`. A name
 * past 64 characters, and a changed name that meets another name of the
 * same source, is cut and ends in eight characters of a hash of the
 * tool's own name, so each tool keeps one name of its own.
 */
import { createHash } from 'node:crypto';

const MAX = 64;
const UNSAFE = /[^A-Za-z0-9_-]/g;

function hashed(name: string, tool: string): string {
  const hash = createHash('sha256').update(tool).digest('hex').slice(0, 8);
  return `${name.slice(0, MAX - hash.length - 1)}_${hash}`;
}

/** The model's name for each of a source's tools. */
export function modelNames(source: string, tools: string[]): Map<string, string> {
  const mapped = (tool: string): string => {
    const name = `${source}_${tool.replace(UNSAFE, '_')}`;
    return name.length <= MAX ? name : hashed(name, tool);
  };
  const counts = new Map<string, number>();
  for (const tool of new Set(tools)) counts.set(mapped(tool), (counts.get(mapped(tool)) ?? 0) + 1);
  const names = new Map<string, string>();
  for (const tool of tools) {
    const name = mapped(tool);
    const shared = counts.get(name)! > 1 && name !== `${source}_${tool}`;
    names.set(tool, shared ? hashed(name, tool) : name);
  }
  return names;
}
