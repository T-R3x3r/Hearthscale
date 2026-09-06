/**
 * The server-side entry the docs build runs: every source under `docs/`
 * rendered once, in `order`, and a page's body markup on request.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { DocPage, type DocEntry } from './DocPage.tsx';
import { renderMarkdown } from './markdown.ts';

const sources = import.meta.glob('../../docs/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

export async function pages(): Promise<DocEntry[]> {
  const entries: DocEntry[] = [];
  for (const [file, source] of Object.entries(sources)) {
    const name = file.slice(file.lastIndexOf('/') + 1, -'.md'.length);
    const rendered = await renderMarkdown(source, `docs/${name}.md`);
    entries.push({ ...rendered, path: name === 'index' ? '' : name });
  }
  entries.sort((a, b) => a.order - b.order);
  const orders = new Set<number>();
  for (const entry of entries) {
    if (orders.has(entry.order)) throw new Error(`docs: two pages carry order ${entry.order}`);
    orders.add(entry.order);
  }
  return entries;
}

export function render(entry: DocEntry, all: DocEntry[]): string {
  return renderToStaticMarkup(<DocPage entry={entry} all={all} />);
}
