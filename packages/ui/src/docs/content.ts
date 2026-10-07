/**
 * What a documentation page is made of, read from its Markdown: the front
 * matter, the headings with their ids, and the text under each heading for
 * search. Runs at build time and in the browser alike, so it holds no
 * React; the remark plugins here are the ones `DocsMarkdown` renders with,
 * so a heading has one id everywhere.
 */
import remarkDirective from 'remark-directive';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { SKIP, visit } from 'unist-util-visit';
import type { Root } from 'mdast';

interface FrontMatter {
  title: string;
  description: string;
  /** Every other key the front matter carries, as written. */
  [key: string]: string;
}

/** The front matter between the leading `---` fences, one `key: value` per
 *  line, and the Markdown after it. A page without front matter has an
 *  empty title. */
export function parseFrontMatter(source: string): { data: FrontMatter; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
  const data: FrontMatter = { title: '', description: '' };
  if (!match) return { data, body: source };
  for (const line of (match[1] ?? '').split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim();
    let value = line.slice(colon + 1).trim();
    if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    data[key] = value;
  }
  return { data, body: source.slice(match[0].length) };
}

/** A heading's id from its text, the way GitHub makes one. */
function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
}

const EXPLICIT_ID = /\s*\{#([A-Za-z0-9_-]+)\}\s*$/;

/** The plain text of a node: its own value and its children's, in order. */
function textOf(node: { value?: string; children?: unknown[] }): string {
  if (typeof node.value === 'string') return node.value;
  if (!Array.isArray(node.children)) return '';
  return node.children.map((child) => textOf(child as typeof node)).join('');
}

/**
 * Gives every heading an id: the one written after it as `{#id}`, or one
 * made from its text, made unique down the page. The `{#id}` suffix is
 * removed from the heading's last text node.
 */
export function remarkHeadingIds() {
  return (tree: Root) => {
    const seen = new Map<string, number>();
    visit(tree, 'heading', (node) => {
      let id: string | undefined;
      const last = node.children[node.children.length - 1];
      if (last && last.type === 'text') {
        const match = EXPLICIT_ID.exec(last.value);
        if (match) {
          id = match[1];
          last.value = last.value.slice(0, match.index);
          if (!last.value) node.children.pop();
        }
      }
      if (!id) {
        const base = slugify(textOf(node)) || 'section';
        const count = seen.get(base) ?? 0;
        seen.set(base, count + 1);
        id = count === 0 ? base : `${base}-${count}`;
      }
      node.data = { ...node.data, hProperties: { ...(node.data?.hProperties ?? {}), id } };
    });
  };
}

/** The directive names a page may use. */
const DIRECTIVES = new Set([
  'callout',
  'cards',
  'card',
  'tabs',
  'tab',
  'steps',
  'step',
  'accordion',
  'figure',
]);

/**
 * Turns the `:::name{attr="…"}` blocks a page writes into elements the
 * renderer knows: a `div` carrying `data-docs="name"` and the attributes
 * written on the directive. An unknown directive is left as it is, so a
 * typo shows on the page instead of vanishing.
 */
export function remarkDocsDirectives() {
  return (tree: Root) => {
    visit(tree, (node) => {
      if (
        node.type !== 'containerDirective' &&
        node.type !== 'leafDirective' &&
        node.type !== 'textDirective'
      ) {
        return;
      }
      if (!DIRECTIVES.has(node.name)) return;
      const attributes = Object.fromEntries(
        Object.entries(node.attributes ?? {}).map(([key, value]) => [`data-${key}`, value ?? '']),
      );
      node.data = {
        ...node.data,
        hName: 'div',
        hProperties: { 'data-docs': node.name, ...attributes },
      };
    });
  };
}

/**
 * Groups a run of code fences that each carry `tab="…"` in their meta into
 * one tabbed block: the fences become the panels, and the tab text their
 * titles, so a page writes one fence per package manager or platform
 * without wrapping them by hand.
 */
export function remarkCodeTabs() {
  return (tree: Root) => {
    visit(tree, (node) => {
      // A group made here holds the fences it grouped; going into it would
      // group them again, without end.
      if (node.type === 'containerDirective' && node.name === 'tabs') return SKIP;
      if (!('children' in node)) return undefined;
      const children = node.children as Root['children'];
      for (let i = 0; i < children.length; i++) {
        const tab = (child: Root['children'][number]): string | null =>
          child.type === 'code'
            ? (/(?:^|\s)tab="([^"]*)"/.exec(child.meta ?? '')?.[1] ?? null)
            : null;
        if (tab(children[i]!) === null) continue;
        let end = i;
        while (end + 1 < children.length && tab(children[end + 1]!) !== null) end++;
        const panels = children.slice(i, end + 1).map((code) => ({
          type: 'containerDirective' as const,
          name: 'tab',
          attributes: {},
          children: [code],
          data: { hName: 'div', hProperties: { 'data-docs': 'tab', 'data-title': tab(code) } },
        }));
        children.splice(i, end - i + 1, {
          type: 'containerDirective',
          name: 'tabs',
          attributes: {},
          children: panels,
          data: { hName: 'div', hProperties: { 'data-docs': 'tabs' } },
        } as Root['children'][number]);
      }
      return undefined;
    });
  };
}

/** `::include{file="…" section="…"}` on a line of its own. */
const INCLUDE = /^::include\{file="([^"]+)" section="([^"]+)"\}[ \t]*$/gm;

/** The files a page's `::include` lines name, as written. */
export function includedFiles(body: string): string[] {
  return [...body.matchAll(INCLUDE)].map((match) => match[1]!);
}

/**
 * A page's body with each `::include{file="…" section="…"}` line replaced
 * by the body of that `##` section of a Markdown file, up to the next
 * heading of its level or above, so a generated reference shows on a page
 * as its generator wrote it. `read` gives a file's text by the path the
 * line names.
 */
export function withIncludes(body: string, read: (file: string) => string): string {
  return body.replace(INCLUDE, (_line, file: string, section: string) => {
    const lines = read(file).split(/\r?\n/);
    const start = lines.indexOf(`## ${section}`);
    if (start === -1) throw new Error(`docs: ${file} has no section "## ${section}"`);
    const rest = lines.slice(start + 1);
    const end = rest.findIndex((line) => /^#{1,2} /.test(line));
    return rest
      .slice(0, end === -1 ? undefined : end)
      .join('\n')
      .trim();
  });
}

/**
 * A page as one Markdown file, read away from the site: the title as a
 * heading, the description, and the body with every picture named in
 * full at `origin`.
 */
export function markdownTwin(
  page: { title: string; description: string; body: string },
  origin: string,
): string {
  const body = page.body.replace(/!\[([^\]]*)\]\(\//g, `![$1](${origin}/`);
  return `# ${page.title}\n\n${page.description}\n\n${body}`;
}

export interface Heading {
  depth: number;
  id: string;
  text: string;
}

/** One stretch of a page for search: the heading it stands under, and the
 *  words beneath it up to the next heading. */
export interface Section {
  id: string;
  heading: string;
  text: string;
}

const parser = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkDirective)
  .use(remarkDocsDirectives)
  .use(remarkHeadingIds);

/** The headings of a page and its text by section, for the contents column
 *  and for search. The title is the section before the first heading. */
export function outline(body: string, title: string): { headings: Heading[]; sections: Section[] } {
  const tree = parser.runSync(parser.parse(body)) as Root;
  const headings: Heading[] = [];
  const sections: Section[] = [{ id: '', heading: title, text: '' }];
  for (const node of tree.children) {
    if (node.type === 'heading') {
      const { id } = node.data!.hProperties as { id: string };
      const text = textOf(node).trim();
      headings.push({ depth: node.depth, id, text });
      sections.push({ id, heading: text, text: '' });
    } else {
      const words = textOf(node as { value?: string; children?: unknown[] })
        .replace(/\s+/g, ' ')
        .trim();
      const current = sections[sections.length - 1];
      if (words && current) current.text = current.text ? `${current.text} ${words}` : words;
    }
  }
  return { headings, sections };
}
