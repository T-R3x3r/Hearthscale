/**
 * The component map every markdown surface in the shell renders with. A fence
 * tagged `mermaid` draws a diagram, a fence tagged `vega-lite` draws a chart,
 * and every other fence is a code block. Each of the three presents the fence
 * body itself, so the map replaces the `pre` wrapper the parser emits rather
 * than nesting inside it.
 */
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import type { Components } from 'react-markdown';
import { Chart, CodeBlock, Diagram } from '@hearthscale/ui';

type FenceCode = ReactElement<{ className?: string; children?: ReactNode }>;

function fenceText(children: ReactNode): string {
  return Children.toArray(children)
    .map((child) => (typeof child === 'string' ? child : ''))
    .join('')
    .replace(/\n$/, '');
}

export const MARKDOWN_COMPONENTS: Components = {
  pre({ children }) {
    const code = Children.toArray(children).find(isValidElement) as FenceCode | undefined;
    if (!code) return null;
    const source = fenceText(code.props.children);
    const language = /language-([\w-]+)/.exec(code.props.className ?? '')?.[1];
    if (language === 'mermaid') return <Diagram source={source} />;
    if (language === 'vega-lite') return <Chart spec={source} />;
    return <CodeBlock code={source} language={language} />;
  },
};
