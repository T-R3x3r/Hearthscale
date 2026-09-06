/**
 * One documentation source to the pieces its page is built from: the four
 * front-matter keys, the article HTML, and the headings the on-this-page
 * column lists. Heading ids come from the explicit `{#id}` suffix a source
 * writes, or from the heading text where it writes none.
 */
import yaml from 'js-yaml';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkHeadingId from 'remark-heading-id';
import remarkRehype from 'remark-rehype';
import rehypeSlug from 'rehype-slug';
import rehypeAutolinkHeadings from 'rehype-autolink-headings';
import rehypeStringify from 'rehype-stringify';
import type { Element, Root } from 'hast';

export const SECTIONS = [
  'Start here',
  'Everyday use',
  'Extending',
  'Settings and privacy',
] as const;
export type Section = (typeof SECTIONS)[number];

export interface FrontMatter {
  title: string;
  description: string;
  section: Section;
  order: number;
}

export interface Heading {
  depth: 2 | 3;
  id: string;
  text: string;
}

export interface Rendered extends FrontMatter {
  html: string;
  headings: Heading[];
  /** The source below the front matter, byte for byte. */
  body: string;
}

const FRONT = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/;

function frontMatter(source: string, name: string): { data: FrontMatter; body: string } {
  const match = FRONT.exec(source);
  if (!match) throw new Error(`${name}: no front matter`);
  const raw = yaml.load(match[1] ?? '');
  if (typeof raw !== 'object' || raw === null) throw new Error(`${name}: front matter is not a map`);
  const keys = Object.keys(raw).sort().join(',');
  if (keys !== 'description,order,section,title') {
    throw new Error(`${name}: front matter must carry exactly title, description, section, order`);
  }
  const data = raw as Record<string, unknown>;
  if (typeof data.title !== 'string' || typeof data.description !== 'string') {
    throw new Error(`${name}: title and description must be strings`);
  }
  if (!(SECTIONS as readonly string[]).includes(String(data.section))) {
    throw new Error(`${name}: section must be one of ${SECTIONS.join(', ')}`);
  }
  if (typeof data.order !== 'number') throw new Error(`${name}: order must be a number`);
  return {
    data: {
      title: data.title,
      description: data.description,
      section: data.section as Section,
      order: data.order,
    },
    body: source.slice(match[0].length),
  };
}

function textOf(node: Element | Root): string {
  return node.children
    .map((child) => {
      if (child.type === 'text') return child.value;
      if (child.type === 'element') return textOf(child);
      return '';
    })
    .join('');
}

/** Collects every `h2` and `h3` with its id; runs before the anchor mark
 *  is appended so the text is the heading alone. */
function collectHeadings(into: Heading[]) {
  return () => (tree: Root) => {
    for (const node of tree.children) {
      if (node.type !== 'element') continue;
      if (node.tagName !== 'h2' && node.tagName !== 'h3') continue;
      const id = node.properties.id;
      if (typeof id !== 'string') continue;
      into.push({ depth: node.tagName === 'h2' ? 2 : 3, id, text: textOf(node) });
    }
  };
}

export async function renderMarkdown(source: string, name: string): Promise<Rendered> {
  const { data, body } = frontMatter(source, name);
  if (/^#\s/m.test(body)) throw new Error(`${name}: the title is the front matter's; headings start at ##`);
  const headings: Heading[] = [];
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkHeadingId)
    .use(remarkRehype)
    .use(rehypeSlug)
    .use(collectHeadings(headings))
    .use(rehypeAutolinkHeadings, {
      behavior: 'append',
      properties: { 'data-anchor': '', 'aria-hidden': 'true', tabIndex: -1 },
      content: { type: 'text', value: '#' },
    })
    .use(rehypeStringify)
    .process(body);
  return { ...data, html: String(file), headings, body };
}
