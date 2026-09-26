/**
 * The `read` tool: a file's lines, each prefixed with its number, under a
 * cap that scales to the window; a folder's entries; a PDF page by page;
 * an attachment by its asset id. A NUL anywhere marks a file as binary,
 * checked after the PDF magic, because a document can carry pages of
 * ASCII before its first stream.
 */
import { readFile, readdir, stat } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { isInside, isInsideAny } from './paths.ts';
import { nothingAt, resolveForBody, resolveIn } from '../session/roots.ts';
import { numberArg, outputCap, stringArg, text, type CoreTool } from './types.ts';

/** A single line longer than this is cut inside the line. */
const LINE_CAP = 2_000;
const PDF_MAGIC = Buffer.from('%PDF-');

/** Lines as the model sees them: `N|text`, unpadded. */
export function numbered(lines: string[], first: number): string {
  return lines.map((line, i) => `${first + i}|${line}`).join('\n');
}

async function readPdf(bytes: Buffer, pages: string | undefined, cap: number): Promise<string> {
  const { getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const total = pdf.numPages;
  const range = pages?.match(/^(\d+)(?:-(\d+))?$/);
  const first = range ? Math.min(Math.max(1, Number(range[1])), total) : 1;
  const last = range ? Math.min(Number(range[2] ?? range[1]), total) : total;
  let out = '';
  let page = first;
  for (; page <= last; page++) {
    const p = await pdf.getPage(page);
    const content = (await p.getTextContent()) as { items: { str?: string }[] };
    const pageText = `[page ${page}]\n${content.items.map((i) => i.str ?? '').join(' ')}`;
    const next = out ? `${out}\n\n${pageText}` : pageText;
    if (Buffer.byteLength(next) > cap && out) break;
    out = next;
  }
  if (out.replace(/\[page \d+\]/g, '').trim() === '') {
    return `[This PDF has ${total} page${total === 1 ? '' : 's'} and no extractable text layer. It is likely a scan; no OCR is done here.]`;
  }
  const shownTo = Math.min(page - 1, last);
  if (shownTo < total) {
    return `${out}\n\n[Showing pages ${first}-${shownTo} of ${total}. Use pages="${shownTo + 1}-${total}" to continue.]`;
  }
  return out;
}

/** The lines of a file's bytes, or its pages for a PDF, under the cap. */
async function readBytes(
  bytes: Buffer,
  name: string,
  args: Record<string, unknown>,
  cap: number,
): Promise<string> {
  if (extname(name).toLowerCase() === '.pdf' || bytes.subarray(0, 1024).includes(PDF_MAGIC)) {
    return readPdf(bytes, args.pages === undefined ? undefined : String(args.pages), cap);
  }
  if (bytes.includes(0)) throw new Error(`${name} is a binary file`);

  const lines = new TextDecoder().decode(bytes).split(/\r?\n/);
  // A file that ends with a newline has no empty last line.
  if (lines.length > 1 && lines.at(-1) === '') lines.pop();
  const offset = numberArg(args, 'offset');
  // A limit of zero or less is a model's word for the whole file.
  const stated = numberArg(args, 'limit');
  const limit = stated !== undefined && stated > 0 ? stated : undefined;
  const start = offset ? Math.max(0, Math.floor(offset) - 1) : 0;
  if (start >= lines.length) {
    throw new Error(`offset ${offset} is beyond the end of the file (${lines.length} lines)`);
  }
  const wanted =
    limit === undefined ? lines.length : Math.min(start + Math.floor(limit), lines.length);
  const shown: string[] = [];
  let size = 0;
  let end = start;
  for (; end < wanted; end++) {
    let line = lines[end]!;
    if (line.length > LINE_CAP) {
      line = `${line.slice(0, LINE_CAP)} […cut: ${line.length - LINE_CAP} more characters on this line]`;
    }
    size += Buffer.byteLength(line) + String(end + 1).length + 2;
    if (size > cap && shown.length > 0) break;
    shown.push(line);
  }
  let out = numbered(shown, start + 1);
  if (end < lines.length) {
    out += `\n\n[Showing lines ${start + 1}-${end} of ${lines.length}. Use offset=${end + 1} to continue.]`;
  }
  return out;
}

/** The root word that names an attachment instead of a folder: the
 *  runtime's tool-call grammar needs both fields required, so an
 *  attachment is read through the same two fields. */
const ASSET_ROOT = 'asset';

export const readTool: CoreTool = {
  title: 'Read a file',
  definition: {
    name: 'read',
    description:
      'Reads a file as numbered lines (N|text), or lists a folder, or reads an attachment (root "asset", path its asset id). Output stops at a cap and says how to continue with offset; a PDF is read page by page with pages="3-5". Use find or grep to locate a file first.',
    parameters: {
      type: 'object',
      properties: {
        root: {
          type: 'string',
          description: 'The root handle the path is inside, or "asset" for an attachment',
        },
        path: {
          type: 'string',
          description:
            'The path inside the root ("" for the root itself), an absolute path, or the attachment’s asset id',
        },
        offset: { type: 'number', description: 'The first line to read (1-based)' },
        limit: { type: 'number', description: 'How many lines to read' },
        pages: { type: 'string', description: 'For a PDF: a page or a range, such as "2-4"' },
      },
      required: ['root', 'path'],
    },
  },
  mutating: false,
  outbound: false,
  target: (args, roots) =>
    args.root === ASSET_ROOT
      ? null
      : resolveIn(roots, stringArg(args, 'root'), stringArg(args, 'path', false)),
  async body(args, run) {
    const cap = outputCap(run.contextTokens);
    if (args.root === ASSET_ROOT) {
      const id = stringArg(args, 'path');
      const held = await run.readAsset(id);
      if (!held) throw new Error(`this session holds no attachment with the asset id ${id}`);
      return text(await readBytes(held.bytes, held.name ?? id, args, cap));
    }
    const asked = stringArg(args, 'path', false);
    const resolved = resolveForBody(run.roots, stringArg(args, 'root'), asked);
    const target = resolved.path;
    const info = await stat(target).catch((e: NodeJS.ErrnoException) => {
      throw e.code === 'ENOENT' ? nothingAt(resolved, asked) : e;
    });
    if (info.isDirectory()) {
      // A protected folder the ladder let through lists its own entries;
      // protected folders beneath any other stay hidden.
      const deny = run.denyRead.filter((d) => !isInside(target, d));
      const entries = (await readdir(target, { withFileTypes: true }))
        .filter((e) => !isInsideAny(`${target}/${e.name}`, deny))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((e) => (e.isDirectory() ? `${e.name}/` : e.name));
      run.markRead(target);
      return text(entries.length ? entries.join('\n') : '(an empty folder)');
    }
    const bytes = await readFile(target);
    run.markRead(target);
    const ext = extname(target).toLowerCase();
    const converted = ext === '.pdf' ? null : await run.convert(ext, basename(target), bytes);
    if (converted !== null) return text(await readBytes(Buffer.from(converted), target, args, cap));
    return text(await readBytes(bytes, target, args, cap));
  },
};
