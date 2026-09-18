import {
  Children,
  isValidElement,
  useState,
  type AnchorHTMLAttributes,
  type ComponentPropsWithoutRef,
  type ReactElement,
  type ReactNode,
} from 'react';
import Markdown, { type Components, type ExtraProps } from 'react-markdown';
import remarkDirective from 'remark-directive';
import remarkGfm from 'remark-gfm';
import { ChevronRightGlyph, CopyGlyph, LinkGlyph } from '../shell-icons.js';
import { remarkDocsDirectives, remarkHeadingIds } from './content.js';

/**
 * A documentation page's body, rendered from its Markdown with the parts a
 * page may write beyond plain Markdown:
 *
 *   :::callout{type="info" title="…"}   an aside, in info, warn, error or success
 *   ::::cards / :::card{title href}     a grid of linked cards
 *   ::::tabs / :::tab{title}            one panel at a time
 *   ::::steps / :::step                 numbered steps
 *   :::accordion{title}                 a heading that opens
 *   ```ts title="file.ts"               a code block with a name
 *   ## Heading {#id}                    a heading with an id of its own
 *
 * A block that holds other blocks opens and closes with one more colon
 * than the blocks inside it.
 *
 * Every heading carries an id and a link to itself. A link to another
 * site opens in a new tab; a link on this site is left to the host, which
 * may take it over for its own navigation.
 * @category Docs
 */
export function DocsMarkdown({
  source,
  onNavigate,
  onExternal,
}: {
  source: string;
  /** Called with a same-site link's address when it is clicked, in place
   *  of the browser's own navigation. */
  onNavigate?: (href: string) => void;
  /** Called with another site's address when it is clicked, in place of
   *  a new tab: a host with no tabs of its own hands the link out. */
  onExternal?: (href: string) => void;
}) {
  const components: Components = {
    h1: heading(1),
    h2: heading(2),
    h3: heading(3),
    h4: heading(4),
    h5: heading(5),
    h6: heading(6),
    pre({ children, node }) {
      const code = Children.toArray(children).find(isValidElement) as
        ReactElement<{ children?: ReactNode }> | undefined;
      if (!code) return null;
      const text = Children.toArray(code.props.children)
        .map((child) => (typeof child === 'string' ? child : ''))
        .join('')
        .replace(/\n$/, '');
      const first = node?.children[0];
      const meta = first?.type === 'element' ? (first.data as { meta?: string })?.meta : undefined;
      const title = /title="([^"]*)"/.exec(meta ?? '')?.[1];
      return <Code text={text} {...(title && { title })} />;
    },
    a({ href, children, ...rest }) {
      const origin = typeof location === 'undefined' ? '' : location.origin;
      const external = /^[a-z]+:/i.test(href ?? '') && !(origin && href?.startsWith(origin));
      const props: AnchorHTMLAttributes<HTMLAnchorElement> =
        external && !onExternal ? { target: '_blank', rel: 'noreferrer' } : {};
      return (
        <a
          {...rest}
          {...props}
          href={href}
          onClick={(event) => {
            if (!href || event.metaKey || event.ctrlKey) return;
            const handler = external ? onExternal : onNavigate;
            if (!handler) return;
            event.preventDefault();
            handler(href);
          }}
        >
          {children}
        </a>
      );
    },
    table({ children }) {
      return (
        <div className="hs-docs-table">
          <table>{children}</table>
        </div>
      );
    },
    div({ node, children, ...rest }) {
      const props = (node?.properties ?? {}) as Record<string, string>;
      const kind = props['data-docs'] ?? props.dataDocs;
      const attr = (name: string): string | undefined =>
        props[`data-${name}`] ?? props[`data${name.charAt(0).toUpperCase()}${name.slice(1)}`];
      switch (kind) {
        case 'callout': {
          const title = attr('title');
          return (
            <Callout
              type={(attr('type') as CalloutType | undefined) ?? 'info'}
              {...(title && { title })}
            >
              {children}
            </Callout>
          );
        }
        case 'cards':
          return <div className="hs-docs-cards">{children}</div>;
        case 'card': {
          const href = attr('href');
          return (
            <DocsCard
              title={attr('title') ?? ''}
              {...(href && { href })}
              {...(onNavigate && { onNavigate })}
            >
              {children}
            </DocsCard>
          );
        }
        case 'tabs':
          return <Tabs>{children}</Tabs>;
        case 'tab':
          return <div data-title={attr('title') ?? 'Tab'}>{children}</div>;
        case 'steps':
          return <div className="hs-docs-steps">{children}</div>;
        case 'step':
          return <div className="hs-docs-step">{children}</div>;
        case 'accordion':
          return (
            <details className="hs-docs-accordion">
              <summary>
                <ChevronRightGlyph size={14} />
                {attr('title')}
              </summary>
              <div className="hs-docs-accordion-body">{children}</div>
            </details>
          );
        default:
          return <div {...rest}>{children}</div>;
      }
    },
  };
  return (
    <div className="hs-docs-prose">
      <Markdown
        remarkPlugins={[remarkGfm, remarkDirective, remarkDocsDirectives, remarkHeadingIds]}
        components={components}
      >
        {source}
      </Markdown>
    </div>
  );
}

type HeadingProps = ComponentPropsWithoutRef<'h1'> & ExtraProps;

/** A heading with its id and a link to itself, shown beside it on hover. */
function heading(depth: 1 | 2 | 3 | 4 | 5 | 6) {
  const Tag = `h${depth}` as const;
  return function Heading({
    id,
    children,
    node: _node,
    className: _className,
    ...rest
  }: HeadingProps) {
    return (
      <Tag {...rest} {...(id && { id })} className="hs-docs-heading">
        {children}
        {id && (
          <a href={`#${id}`} className="hs-docs-anchor" aria-label="Link to this heading">
            <LinkGlyph size={14} />
          </a>
        )}
      </Tag>
    );
  };
}

export type CalloutType = 'info' | 'warn' | 'error' | 'success';

/** An aside set apart from the text: a note, a warning, an error, or a
 *  success, with an optional title. @category Docs */
export function Callout({
  type = 'info',
  title,
  children,
}: {
  type?: CalloutType;
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className="hs-docs-callout" data-type={type}>
      {title && <div className="hs-docs-callout-title">{title}</div>}
      <div className="hs-docs-callout-body">{children}</div>
    </div>
  );
}

/** One card in a grid: a title, a description, and where it leads. @category Docs */
export function DocsCard({
  title,
  href,
  children,
  onNavigate,
}: {
  title: string;
  href?: string;
  children?: ReactNode;
  onNavigate?: (href: string) => void;
}) {
  const body = (
    <>
      <div className="hs-docs-card-title">{title}</div>
      {children && <div className="hs-docs-card-body">{children}</div>}
    </>
  );
  if (!href) return <div className="hs-docs-card">{body}</div>;
  return (
    <a
      href={href}
      className="hs-docs-card"
      onClick={(event) => {
        if (!onNavigate || /^[a-z]+:/i.test(href) || event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        onNavigate(href);
      }}
    >
      {body}
    </a>
  );
}

/** Panels shown one at a time, chosen by the `data-title` each child
 *  carries. @category Docs */
export function Tabs({ children }: { children: ReactNode }) {
  const panels = Children.toArray(children).filter(isValidElement) as ReactElement<{
    'data-title'?: string;
    children?: ReactNode;
  }>[];
  const [selected, setSelected] = useState(0);
  return (
    <div className="hs-docs-tabs">
      <div className="hs-docs-tabs-bar" role="tablist">
        {panels.map((panel, index) => (
          <button
            key={index}
            type="button"
            role="tab"
            aria-selected={index === selected}
            className="hs-docs-tab"
            onClick={() => setSelected(index)}
          >
            {panel.props['data-title'] ?? `Tab ${index + 1}`}
          </button>
        ))}
      </div>
      <div className="hs-docs-tab-panel" role="tabpanel">
        {panels[selected]?.props.children}
      </div>
    </div>
  );
}

/** A code block with a copy button in its corner and, when the fence names
 *  one, a title bar above it. */
function Code({ text, title }: { text: string; title?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="hs-docs-code">
      {title && <div className="hs-docs-code-title">{title}</div>}
      <div className="hs-docs-code-body">
        <pre>
          <code>{text}</code>
        </pre>
        <button
          type="button"
          className="hs-docs-code-copy"
          aria-label={copied ? 'Copied' : 'Copy'}
          data-copied={copied}
          onClick={() => {
            void navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          <CopyGlyph size={13} />
        </button>
      </div>
    </div>
  );
}
