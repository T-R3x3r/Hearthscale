/**
 * The file tools — read, write, edit — following pi-agent-core's tool
 * shapes (MIT), implemented natively, and the kit that composes them with
 * `find`. Read changes nothing; write and edit are mutating and pass the
 * consent gate.
 */
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import {
  applyEdits,
  detectLineEnding,
  normalizeToLF,
  restoreLineEndings,
  stripBom,
  type Edit,
} from './edit-match.ts';
import { confine } from '../paths.ts';
import { findTool } from './find.ts';
import type { Tool, ToolRun } from '../types.ts';

/** Caps on what one read returns; the output says how to continue. */
const MAX_LINES = 2000;
const MAX_BYTES = 50_000;

/** A PDF's header, which readers accept anywhere in the first kilobyte. */
const PDF_MAGIC = Buffer.from('%PDF-');

/** An attachment token names a file through its handle; anything else is
 *  a path. */
export const FILE_TOKEN = /^file:([0-9a-f]{8})$/;

async function resolveTarget(
  root: string,
  path: string,
  run: ToolRun,
  roots?: () => string[],
  reach?: () => boolean,
): Promise<string> {
  const token = FILE_TOKEN.exec(path.trim());
  if (!token) return confine(root, path, roots, reach);
  const resolved = await run.resolve(token[1]);
  if (!resolved) throw new Error(`no attached file ${path.trim()}`);
  return resolved;
}

/** A registered reader for one file extension: the core does the I/O and
 *  hands the bytes' path; the reader returns extracted text, or names why
 *  it could not (§7.10). */
export type ReaderResolver = (
  ext: string,
  path: string,
  run: ToolRun,
) => Promise<{ text: string; unreadable?: string } | null>;

/** The file tool kit over one granted root: paths resolve against it and
 *  a path outside it is refused before the gate ever sees the call. A
 *  broad root (the home folder the chat app disclosed at enable) makes
 *  the kit as wide as the grant, never wider. The reader resolver serves
 *  extensions no core reader claims; `roots` names the further trees the
 *  user granted, which the kit reaches too, `deny` names the trees `find`
 *  never walks into, and `reach` says whether the kit may open any path
 *  at all, which the gate in front of it then decides on. All three are
 *  read at call time, because a grant or a level can change after the kit
 *  is composed. */
export function fileTools(
  root: string,
  readers: ReaderResolver,
  roots: () => string[],
  deny: () => string[],
  reach: () => boolean,
): Tool[] {
  return [
    readTool(root, readers, roots, reach),
    writeTool(root, roots, reach),
    editTool(root, roots, reach),
    findTool(root, roots, deny, reach),
  ];
}

/** Extracts PDF text page by page with the read caps (§7.10): dispatch on
 *  the magic bytes, walk pages, stop at the cap, reinterpret offset/limit
 *  as first page and page count. No reading-order sort; a scan with no
 *  text layer returns a named message, never an empty string. */
async function readPdf(bytes: Buffer, offset?: number, limit?: number): Promise<string> {
  const { getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const total = pdf.numPages;
  const firstPage = Math.min(Math.max(1, offset ?? 1), total);
  const lastPage = limit === undefined ? total : Math.min(firstPage + limit - 1, total);
  let out = '';
  let scanned = 0;
  let page = firstPage;
  for (; page <= lastPage; page++) {
    scanned++;
    const p = await pdf.getPage(page);
    const content = (await p.getTextContent()) as { items: { str?: string }[] };
    // Content-stream order, no geometric sort (§7.10): three engines
    // agreed on token order and every sort welded columns or tables.
    const pageText = content.items.map((i) => i.str ?? '').join(' ');
    const next = out ? `${out}\n\n${pageText}` : pageText;
    if (Buffer.byteLength(next) > MAX_BYTES && out) break;
    out = next;
  }
  if (out.trim() === '') {
    return `[This PDF has ${total} page${total === 1 ? '' : 's'} and no extractable text layer (0 characters across ${scanned} scanned). It is likely a scan; no OCR is done here.]`;
  }
  const stoppedEarly = page <= lastPage || lastPage < total;
  if (stoppedEarly) {
    const shownTo = Math.min(page - 1, lastPage);
    return `${out}\n\n[Showing pages ${firstPage}-${shownTo} of ${total}. Use offset=${shownTo + 1} to continue.]`;
  }
  return out;
}

/** Atomic replace (§7.10): write a sibling temp file, then rename over
 *  the target, so a crash mid-write never leaves a half-written file. */
async function atomicWrite(target: string, data: string | Buffer): Promise<void> {
  const temp = join(dirname(target), `.${basename(target)}.${randomBytes(4).toString('hex')}.tmp`);
  await writeFile(temp, data);
  await rename(temp, target);
}

function readTool(
  root: string,
  readers?: ReaderResolver,
  roots?: () => string[],
  reach?: () => boolean,
): Tool {
  return {
    definition: {
      name: 'read',
      description: `Read the contents of a text file. Output is truncated to ${MAX_LINES} lines or ${MAX_BYTES / 1000}KB, whichever is hit first; use offset and limit for large files and continue with offset until complete. A PDF is read as text, page by page — offset is the first page and limit the page count. Accepts an attachment token like file:1a2b3c4d in place of a path.`,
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
    root,
    mutating: false,
    outbound: false,
    async execute(args, run: ToolRun) {
      const { path, offset, limit } = args as { path: string; offset?: number; limit?: number };
      const target = await resolveTarget(root, path, run, roots, reach);
      const bytes = await readFile(target);
      // A registered reader for the extension answers before the text/PDF
      // path; a core reader (PDF) always wins its extension (§7.10).
      const ext = extname(target).toLowerCase();
      if (ext !== '.pdf' && readers) {
        const custom = await readers(ext, target, run).catch((e) => ({
          text: '',
          unreadable: e instanceof Error ? e.message : String(e),
        }));
        if (custom) return custom.unreadable ? `[unreadable: ${custom.unreadable}]` : custom.text;
      }
      // A NUL anywhere marks the file as binary, not a NUL in the first few
      // kilobytes: a document format can carry pages of ASCII before its
      // first compressed stream, and emitting those as text hands the model
      // a screenful of mojibake instead of an error. PDFs are the format
      // that reaches this tool by name, and they can carry no NUL at all,
      // so they answer for themselves first.
      if (bytes.subarray(0, 1024).includes(PDF_MAGIC)) {
        return readPdf(bytes, offset, limit);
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

function writeTool(root: string, roots?: () => string[], reach?: () => boolean): Tool {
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
    root,
    mutating: true,
    outbound: false,
    async execute(args, run: ToolRun) {
      const { path, content } = args as { path: string; content: string };
      const target = confine(root, path, roots, reach);
      await mkdir(dirname(target), { recursive: true });
      await atomicWrite(target, content);
      run.wrote(target);
      return `Wrote ${Buffer.byteLength(content)} bytes to ${target}`;
    },
  };
}

function editTool(root: string, roots?: () => string[], reach?: () => boolean): Tool {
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
    root,
    mutating: true,
    outbound: false,
    async execute(args, run: ToolRun) {
      const { path, edits } = args as { path: string; edits: Edit[] };
      const target = confine(root, path, roots, reach);
      const { bom, text } = stripBom(await readFile(target, 'utf8'));
      const ending = detectLineEnding(text);
      const edited = applyEdits(normalizeToLF(text), edits, path);
      await atomicWrite(target, bom + restoreLineEndings(edited, ending));
      run.wrote(target);
      return `Applied ${edits.length} edit${edits.length === 1 ? '' : 's'} to ${target}`;
    },
  };
}
