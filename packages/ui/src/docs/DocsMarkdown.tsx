import {
  Children,
  isValidElement,
  useEffect,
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
import { useFloatingTips } from '../ShellMenu.js';
import { remarkCodeTabs, remarkDocsDirectives, remarkHeadingIds } from './content.js';
import { highlight } from './highlight.js';
import { DocsIcon } from './icons.js';

/**
 * A documentation page's body, rendered from its Markdown with the parts a
 * page may write beyond plain Markdown:
 *
 *   :::callout{type="info" title="…"}       an aside: info, warn, error, success or idea
 *   ::::cards{cols="3"} / :::card{title href icon}   a grid of cards, two across unless told
 *   ::::tabs / :::tab{title}                one panel at a time
 *   ::::steps / :::step                     numbered steps
 *   :::accordion{title}                     a heading that opens
 *   :::figure{caption}                      an image with a visible caption
 *   ![alt](/docs/images/name-light.png)     with `name-dark.png` beside it, one per scheme
 *   ```ts title="file.ts" lineNumbers noCopy   a code block with a name, numbers, no copy button
 *   ```sh tab="npm" … ```sh tab="pnpm"       fences side by side become tabs
 *   ## Heading {#id}                        a heading with an id of its own
 *
 * A block that holds other blocks opens and closes with one more colon
 * than the blocks inside it. An icon is a Remix Icon name from
 * `icons.tsx`.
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
  pictureOf,
}: {
  source: string;
  /** Called with a same-site link's address when it is clicked, in place
   *  of the browser's own navigation. */
  onNavigate?: (href: string) => void;
  /** Called with another site's address when it is clicked, in place of
   *  a new tab: a host with no tabs of its own hands the link out. */
  onExternal?: (href: string) => void;
  /** Where a picture is read from, by the address the page names; the
   *  link to it at full size keeps that address. */
  pictureOf?: (src: string) => string;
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
        ReactElement<{ className?: string; children?: ReactNode }> | undefined;
      if (!code) return null;
      const text = Children.toArray(code.props.children)
        .map((child) => (typeof child === 'string' ? child : ''))
        .join('')
        .replace(/\n$/, '');
      const first = node?.children[0];
      const meta = (first?.type === 'element' ? (first.data as { meta?: string })?.meta : '') ?? '';
      const language = /language-([\w-]+)/.exec(code.props.className ?? '')?.[1] ?? '';
      const title = /title="([^"]*)"/.exec(meta)?.[1];
      const numbered = /(?:^|\s)lineNumbers(?:=(\d+))?(?:\s|$)/.exec(meta);
      return (
        <DocsCode
          code={text}
          language={language}
          {...(title && { title })}
          {...(numbered && { firstLine: numbered[1] ? Number(numbered[1]) : 1 })}
          copy={!/(?:^|\s)noCopy(?:\s|$)/.test(meta)}
        />
      );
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
    img({ node: _node, src, ...rest }) {
      const host = onExternal && { onExternal };
      if (typeof src !== 'string') return <img {...rest} />;
      const picture = (href: string) => ({ href, src: pictureOf ? pictureOf(href) : href });
      const dark = src.replace(/-light(\.\w+)$/, '-dark$1');
      if (dark === src) return <DocsImage {...rest} {...picture(src)} {...host} />;
      return (
        <>
          <DocsImage {...rest} {...picture(src)} {...host} only="light" />
          <DocsImage {...rest} {...picture(dark)} {...host} only="dark" />
        </>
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
      /** An attribute the block cannot do without; a block that leaves it
       *  out fails the render, and so the build, by name. */
      const required = (name: string): string => {
        const value = attr(name);
        if (value === undefined) throw new Error(`docs: a ${kind} block names no ${name}`);
        return value;
      };
      switch (kind) {
        case 'figure':
          return (
            <figure className="hs-docs-figure">
              {children}
              <figcaption>{required('caption')}</figcaption>
            </figure>
          );
        case 'callout': {
          const title = attr('title');
          const type = attr('type') ?? 'info';
          if (!(type in CALLOUT_ICON)) throw new Error(`docs: no callout type "${type}"`);
          return (
            <Callout type={type as CalloutType} {...(title && { title })}>
              {children}
            </Callout>
          );
        }
        case 'cards':
          return <Cards cols={Number(attr('cols') ?? 2)}>{children}</Cards>;
        case 'card': {
          const href = attr('href');
          const icon = attr('icon');
          return (
            <DocsCard
              title={required('title')}
              {...(href && { href })}
              {...(icon && { icon })}
              {...(onNavigate && { onNavigate })}
            >
              {children}
            </DocsCard>
          );
        }
        case 'tabs':
          return <Tabs>{children}</Tabs>;
        case 'tab':
          return <div data-title={required('title')}>{children}</div>;
        case 'steps':
          return <div className="hs-docs-steps">{children}</div>;
        case 'step':
          return <div className="hs-docs-step">{children}</div>;
        case 'accordion':
          return (
            <details className="hs-docs-accordion">
              <summary>
                <ChevronRightGlyph size={14} />
                {required('title')}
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
        remarkPlugins={[
          remarkGfm,
          remarkDirective,
          remarkDocsDirectives,
          remarkCodeTabs,
          remarkHeadingIds,
        ]}
        components={components}
      >
        {source}
      </Markdown>
    </div>
  );
}

/** A picture in a page, and a link to it at full size; one of a pair is
 *  shown in its own colour scheme only. */
function DocsImage({
  onExternal,
  only,
  href,
  ...rest
}: ComponentPropsWithoutRef<'img'> & {
  /** The picture at full size. */
  href: string;
  onExternal?: (href: string) => void;
  only?: 'light' | 'dark';
}) {
  const tips = useFloatingTips();
  const { hover, tip } = tips('image', 'Open full-size image');
  return (
    <a
      className={only ? `hs-docs-image-link hs-${only}-only` : 'hs-docs-image-link'}
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => {
        if (!onExternal || event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        onExternal(new URL(href, location.href).href);
      }}
      {...hover}
    >
      <img {...rest} className="hs-docs-image" loading="lazy" />
      {tip}
    </a>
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

type CalloutType = 'info' | 'warn' | 'error' | 'success' | 'idea';

const CALLOUT_ICON: Record<CalloutType, string> = {
  info: 'information-line',
  warn: 'alert-line',
  error: 'close-circle-line',
  success: 'checkbox-circle-line',
  idea: 'lightbulb-line',
};

/** An aside set apart from the text — a note, a warning, an error, a
 *  success or an idea — with a rail and an icon in the type's colour, and
 *  an optional title. */
function Callout({
  type,
  title,
  children,
}: {
  type: CalloutType;
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className="hs-docs-callout" data-type={type}>
      <span className="hs-docs-callout-rail" />
      <span className="hs-docs-callout-icon">
        <DocsIcon name={CALLOUT_ICON[type]} size={16} />
      </span>
      <div className="hs-docs-callout-text">
        {title && <div className="hs-docs-callout-title">{title}</div>}
        <div className="hs-docs-callout-body">{children}</div>
      </div>
    </div>
  );
}

/** A grid of cards, `cols` across on a wide page and one across on a
 *  narrow one. */
function Cards({ cols, children }: { cols: number; children: ReactNode }) {
  return (
    <div className="hs-docs-cards" style={{ '--cols': cols } as React.CSSProperties}>
      {children}
    </div>
  );
}

/** One card in a grid: an icon, a title, a description, and where it
 *  leads. */
function DocsCard({
  title,
  href,
  icon,
  children,
  onNavigate,
}: {
  title: string;
  href?: string;
  icon?: string;
  children?: ReactNode;
  onNavigate?: (href: string) => void;
}) {
  const body = (
    <>
      {icon && (
        <span className="hs-docs-card-icon">
          <DocsIcon name={icon} size={16} />
        </span>
      )}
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
 *  carries. */
function Tabs({ children }: { children: ReactNode }) {
  const panels = Children.toArray(children).filter(isValidElement) as ReactElement<{
    'data-title': string;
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
            {panel.props['data-title']}
          </button>
        ))}
      </div>
      <div className="hs-docs-tab-panel" role="tabpanel">
        {panels[selected]?.props.children}
      </div>
    </div>
  );
}

/**
 * A code block: the code in its language's colours once the highlighter
 * has them, plain until then; a title bar when the fence names one; line
 * numbers on request; and a copy button, in the bar or floating in the
 * corner.
 * @category Docs
 */
export function DocsCode({
  code,
  language,
  title,
  firstLine,
  copy = true,
}: {
  code: string;
  language: string;
  title?: string;
  /** The number of the first line, when lines are numbered. */
  firstLine?: number;
  copy?: boolean;
}) {
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setHtml(null);
    void highlight(code, language).then((out) => {
      if (live && out) setHtml(out);
    });
    return () => {
      live = false;
    };
  }, [code, language]);
  const button = copy && <CopyButton text={code} />;
  return (
    <figure className="hs-docs-code" data-numbered={firstLine !== undefined}>
      {title && (
        <div className="hs-docs-code-title">
          <span>{title}</span>
          {button}
        </div>
      )}
      <div
        className="hs-docs-code-body"
        style={firstLine === undefined ? undefined : { counterReset: `line ${firstLine - 1}` }}
      >
        {html ? (
          <div dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <pre>
            <code>
              {code.split('\n').map((line, i) => (
                <span key={i}>
                  <span className="line">{line}</span>
                  {'\n'}
                </span>
              ))}
            </code>
          </pre>
        )}
        {!title && button}
      </div>
    </figure>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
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
      {copied ? <DocsIcon name="check-line" size={13} /> : <CopyGlyph size={13} />}
    </button>
  );
}
