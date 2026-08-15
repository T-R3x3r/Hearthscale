import type { HTMLAttributes, ReactNode } from 'react';
import { CodeBlock as UiCodeBlock } from '@hearthscale/ui';

/**
 * react-markdown's `pre` renderer.
 *
 * The block itself is the design system's `CodeBlock`, which takes the code as
 * a string. All this adapter does is dig the text and the language back out of
 * the element tree react-markdown hands us.
 */
export function CodeBlock({ children }: HTMLAttributes<HTMLPreElement>) {
  const language = extractLanguage(children);
  return <UiCodeBlock code={extractText(children)} {...(language ? { language } : {})} />;
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (node && typeof node === 'object' && 'props' in node) {
    return extractText((node.props as { children?: ReactNode }).children);
  }
  return '';
}

function extractLanguage(node: ReactNode): string | null {
  if (node && typeof node === 'object' && 'props' in node) {
    const props = node.props as { className?: string; children?: ReactNode };
    const match = /language-([\w-]+)/.exec(props.className ?? '');
    if (match) return match[1] ?? null;
    return extractLanguage(props.children);
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = extractLanguage(child);
      if (found) return found;
    }
  }
  return null;
}
