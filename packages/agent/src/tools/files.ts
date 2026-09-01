/**
 * The file tools — read, write, edit — following pi-agent-core's tool
 * shapes (MIT), implemented natively. Read changes nothing; write and edit
 * are mutating and pass the consent gate.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import {
  applyEdits,
  detectLineEnding,
  normalizeToLF,
  restoreLineEndings,
  stripBom,
  type Edit,
} from './edit-match.ts';
import { isInside } from '../paths.ts';
import type { Tool, ToolRun } from '../types.ts';

/** Caps on what one read returns; the output says how to continue. */
const MAX_LINES = 2000;
const MAX_BYTES = 50_000;

/** A PDF's header, which readers accept anywhere in the first kilobyte. */
const PDF_MAGIC = Buffer.from('%PDF-');

export function resolvePath(cwd: string, path: string): string {
  if (path === '~' || path.startsWith('~/') || path.startsWith('~\\')) {
    return join(homedir(), path.slice(1));
  }
  return isAbsolute(path) ? resolve(path) : resolve(cwd, path);
}

/** An attachment token names a file through its handle; anything else is
 *  a path. */
export const FILE_TOKEN = /^file:([0-9a-f]{8})$/;

async function resolveTarget(root: string, path: string, run: ToolRun): Promise<string> {
  const token = FILE_TOKEN.exec(path.trim());
  if (!token) return confine(root, path);
  const resolved = await run.resolve(token[1]);
  if (!resolved) throw new Error(`no attached file ${path.trim()}`);
  return resolved;
}

/** The file tool kit over one granted root: paths resolve against it and
 *  a path outside it is refused before the gate ever sees the call. A
 *  broad root (the home folder the chat app disclosed at enable) makes
 *  the kit as wide as the grant, never wider. */
export function fileTools(root: string): Tool[] {
  return [readTool(root), writeTool(root), editTool(root)];
}

function confine(root: string, path: string): string {
  const resolved = resolvePath(root, path);
  if (!isInside(resolved, root)) {
    throw new Error(`${path} is outside the granted root ${root}`);
  }
  return resolved;
}

function readTool(root: string): Tool {
  return {
    definition: {
      name: 'read',
      description: `Read the contents of a text file. Output is truncated to ${MAX_LINES} lines or ${MAX_BYTES / 1000}KB, whichever is hit first; use offset and limit for large files and continue with offset until complete. Accepts an attachment token like file:1a2b3c4d in place of a path.`,
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description:
              'Path to the file to read (relative or absolute), or an attachment token (file:<id>)',
          },
          offset: { type: 'number', description: 'Line number to start reading from (1-indexed)' },
          limit: { type: 'number', description: 'Maximum number of lines to read' },
        },
        required: ['path'],
      },
    },
    mutating: false,
    outbound: false,
    async execute(args, run: ToolRun) {
      const { path, offset, limit } = args as { path: string; offset?: number; limit?: number };
      const bytes = await readFile(await resolveTarget(root, path, run));
      // A NUL anywhere marks the file as binary, not a NUL in the first few
      // kilobytes: a document format can carry pages of ASCII before its
      // first compressed stream, and emitting those as text hands the model
      // a screenful of mojibake instead of an error. PDFs are the format
      // that reaches this tool by name, and they can carry no NUL at all,
      // so they answer for themselves first.
      if (bytes.subarray(0, 1024).includes(PDF_MAGIC)) {
        throw new Error(`${path} is a PDF; this tool reads text files`);
      }
      if (bytes.includes(0)) {
        throw new Error(`${path} is a binary file`);
      }

      const lines = bytes.toString('utf8').split('\n');
      const start = offset ? Math.max(0, offset - 1) : 0;
      if (start >= lines.length) {
        throw new Error(`offset ${offset} is beyond the end of the file (${lines.length} lines)`);
      }
      const requested = limit === undefined ? lines.length : Math.min(start + limit, lines.length);

      // Head-clip the selection to the caps, counting bytes as emitted.
      let end = start;
      let size = 0;
      while (end < requested && end - start < MAX_LINES) {
        size += Buffer.byteLength(lines[end]) + 1;
        if (size > MAX_BYTES && end > start) break;
        end++;
      }

      let text = lines.slice(start, end).join('\n');
      // One line alone can exceed the byte cap (a minified bundle, a data
      // blob); it is cut inside the line, never returned whole.
      if (Buffer.byteLength(text) > MAX_BYTES) {
        text =
          Buffer.from(text).subarray(0, MAX_BYTES).toString('utf8').replace(/�+$/, '') +
          `\n\n[Line ${start + 1} exceeds the ${MAX_BYTES / 1000}KB cap and was cut inside the line.]`;
      }
      if (end < lines.length) {
        return `${text}\n\n[Showing lines ${start + 1}-${end} of ${lines.length}. Use offset=${end + 1} to continue.]`;
      }
      return text;
    },
  };
}

function writeTool(root: string): Tool {
  return {
    definition: {
      name: 'write',
      description:
        "Write content to a file. Creates the file if it doesn't exist, overwrites if it does. Automatically creates parent directories.",
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Path to the file to write (relative or absolute)' },
          content: { type: 'string', description: 'Content to write to the file' },
        },
        required: ['path', 'content'],
      },
    },
    mutating: true,
    outbound: false,
    async execute(args) {
      const { path, content } = args as { path: string; content: string };
      const target = confine(root, path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, content);
      return `Wrote ${Buffer.byteLength(content)} bytes to ${target}`;
    },
  };
}

function editTool(root: string): Tool {
  return {
    definition: {
      name: 'edit',
      description:
        'Edit a file by replacing exact text. Each oldText must appear exactly once; include enough surrounding lines to make it unique. Minor whitespace and typographic differences are tolerated.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Path to the file to edit (relative or absolute)' },
          edits: {
            type: 'array',
            description: 'Replacements to apply, in order.',
            items: {
              type: 'object',
              properties: {
                oldText: { type: 'string', description: 'Exact text to replace' },
                newText: { type: 'string', description: 'Text to replace it with' },
              },
              required: ['oldText', 'newText'],
            },
          },
        },
        required: ['path', 'edits'],
      },
    },
    mutating: true,
    outbound: false,
    async execute(args) {
      const { path, edits } = args as { path: string; edits: Edit[] };
      const target = confine(root, path);
      const { bom, text } = stripBom(await readFile(target, 'utf8'));
      const ending = detectLineEnding(text);
      const edited = applyEdits(normalizeToLF(text), edits, path);
      await writeFile(target, bom + restoreLineEndings(edited, ending));
      return `Applied ${edits.length} edit${edits.length === 1 ? '' : 's'} to ${target}`;
    },
  };
}
