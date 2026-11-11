/**
 * The text of Word, Excel and PowerPoint files, read from their zipped
 * XML parts.
 */
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';

function parts(path: string): Record<string, string> {
  const files = unzipSync(readFileSync(path));
  return Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, strFromU8(bytes)]));
}

function unescape(xml: string): string {
  return xml
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
}

/** The joined text of every element named `tag` in an XML fragment. */
function textOf(xml: string, tag: string): string {
  const pattern = new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`, 'g');
  return [...xml.matchAll(pattern)].map((m) => unescape(m[1]!)).join('');
}

export function docxParagraphs(path: string): string[] {
  const body = parts(path)['word/document.xml'];
  if (body === undefined) throw new Error('the file holds no word/document.xml');
  return body.split(/<\/w:p>/).map((p) => textOf(p, 'w:t'));
}

/** Each slide's text, in slide order. */
export function pptxSlides(path: string): string[] {
  const all = parts(path);
  return Object.keys(all)
    .map((name) => /^ppt\/slides\/slide(\d+)\.xml$/.exec(name))
    .filter((m): m is RegExpExecArray => m !== null)
    .sort((a, b) => Number(a[1]) - Number(b[1]))
    .map((m) => textOf(all[m[0]]!, 'a:t'));
}

/** Every sheet's cells by reference, as the text a cell shows. */
export function xlsxSheets(path: string): Map<string, Map<string, string>> {
  const all = parts(path);
  const shared = (all['xl/sharedStrings.xml'] ?? '').split(/<\/si>/).map((si) => textOf(si, 't'));
  const rels = new Map(
    [...(all['xl/_rels/workbook.xml.rels'] ?? '').matchAll(/<Relationship\b[^>]*>/g)].map((m) => [
      /Id="([^"]+)"/.exec(m[0])?.[1],
      /Target="([^"]+)"/.exec(m[0])?.[1],
    ]),
  );
  const sheets = new Map<string, Map<string, string>>();
  for (const m of (all['xl/workbook.xml'] ?? '').matchAll(/<sheet\b[^>]*>/g)) {
    const name = unescape(/name="([^"]*)"/.exec(m[0])?.[1] ?? '');
    const target = rels.get(/r:id="([^"]+)"/.exec(m[0])?.[1]) ?? '';
    const xml = all[target.startsWith('/') ? target.slice(1) : `xl/${target}`] ?? '';
    const cells = new Map<string, string>();
    for (const c of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /r="([A-Z]+\d+)"/.exec(c[1]!)?.[1];
      if (!ref) continue;
      const type = /t="([^"]+)"/.exec(c[1]!)?.[1];
      const inner = c[2] ?? '';
      const value = textOf(inner, 'v');
      cells.set(
        ref,
        type === 's'
          ? (shared[Number(value)] ?? '')
          : type === 'inlineStr'
            ? textOf(inner, 't')
            : value,
      );
    }
    sheets.set(name, cells);
  }
  return sheets;
}
