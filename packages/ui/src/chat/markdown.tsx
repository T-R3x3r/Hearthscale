/**
 * The Markdown a reply is drawn with: GitHub-flavoured, where a fence
 * tagged `mermaid` draws a diagram, a fence tagged `vega-lite` draws a
 * chart, and every other fence is a code block. Each of the three presents
 * the fence body itself, so the map replaces the `pre` wrapper the parser
 * emits rather than nesting inside it. A web link and a `hearthscale:` link
 * open through the host; a link or a picture that names a file of the
 * reply's turn opens or draws that file.
 *
 * While a reply streams, its diagrams and charts show their source, which
 * draws as one when the reply is whole, and each new frame of words parses
 * only the part after the last closed fence. The map of parts is one for
 * every reply, so a new draw changes what a link or a picture shows
 * without mounting it again.
 */
import {
  Children,
  createContext,
  isValidElement,
  memo,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import ReactMarkdown, { defaultUrlTransform, type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Chart } from '../Chart.js';
import { CodeBlock } from '../CodeBlock.js';
import { Diagram } from '../Diagram.js';
import { incrementalMarkdown } from './markdown-incremental.js';

type FenceCode = ReactElement<{ className?: string; children?: ReactNode }>;

/** What a reply's links reach. */
export interface MarkdownLinks {
  /** A web address or a `hearthscale:` link the reply links to. */
  open(href: string): void;
  /** A file of the reply's turn named by its name: a picture's address
   *  and what opening it does at the press that opened it, or null for no
   *  such file. */
  file(
    name: string,
  ): { picture: string | Promise<string> | null; open(at: HTMLElement): void } | null;
}

function fenceText(children: ReactNode): string {
  return Children.toArray(children)
    .map((child) => (typeof child === 'string' ? child : ''))
    .join('')
    .replace(/\n$/, '');
}

/** The file name a relative target names. */
function nameOf(target: string): string {
  try {
    return decodeURIComponent(target.replace(/^\.\//, ''));
  } catch {
    return target;
  }
}

/** A picture of the turn, drawn once its address is known. */
function FilePicture({
  src,
  alt,
  onOpen,
}: {
  src: string | Promise<string>;
  alt: string;
  onOpen: (at: HTMLElement) => void;
}) {
  const [known, setKnown] = useState(typeof src === 'string' ? src : null);
  useEffect(() => {
    if (typeof src === 'string') return;
    let live = true;
    void src.then(
      (url) => {
        if (live) setKnown(url);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [src]);
  return known ? (
    <button
      type="button"
      className="hs-md-picture"
      aria-label={`Show ${alt}`}
      onClick={(e) => onOpen(e.currentTarget)}
    >
      <img src={known} alt={alt} />
    </button>
  ) : null;
}

/** A link of the window's own scheme opens what it names in the window. */
const APP_LINK = /^hearthscale:/i;

/** The addresses a reply's links keep: the parser's safe ones, and the
 *  window's own links. */
const keptUrl = (url: string) => (APP_LINK.test(url) ? url : defaultUrlTransform(url));

/** What the parts of one reply read: its links, and whether it streams. */
const MarkdownState = createContext<{ links: MarkdownLinks; streaming: boolean } | null>(null);

function useMarkdownState() {
  const state = useContext(MarkdownState);
  if (!state) throw new Error('a part of a reply is drawn outside its Markdown');
  return state;
}

const PARTS: Components = {
  pre: function MarkdownFence({ children }) {
    const { streaming } = useMarkdownState();
    const code = Children.toArray(children).find(isValidElement) as FenceCode | undefined;
    if (!code) return null;
    const source = fenceText(code.props.children);
    const language = /language-([\w-]+)/.exec(code.props.className ?? '')?.[1];
    if (language === 'mermaid' && !streaming) return <Diagram source={source} />;
    if (language === 'vega-lite' && !streaming) return <Chart spec={source} />;
    return <CodeBlock code={source} {...(language && { language })} />;
  },
  a: function MarkdownLink({ href, children: words }) {
    const { links } = useMarkdownState();
    const target = href ?? '';
    const file = /^[a-z][a-z0-9+.-]*:/i.test(target) ? null : links.file(nameOf(target));
    const web = /^https?:\/\//i.test(target);
    const linked = web || APP_LINK.test(target);
    // A link to nothing the conversation holds is words, not a link.
    if (!file && !linked) return <>{words}</>;
    return (
      <a
        href={web ? target : undefined}
        className="hs-md-link"
        onClick={(event) => {
          event.preventDefault();
          if (file) file.open(event.currentTarget);
          else if (linked) links.open(target);
        }}
      >
        {words}
      </a>
    );
  },
  img: function MarkdownPicture({ src, alt }) {
    const { links } = useMarkdownState();
    const target = typeof src === 'string' ? src : '';
    const file = /^[a-z][a-z0-9+.-]*:/i.test(target) ? null : links.file(nameOf(target));
    return file?.picture ? (
      <FilePicture src={file.picture} alt={alt ?? ''} onOpen={file.open} />
    ) : (
      <span className="hs-md-missing">{alt || nameOf(target)}</span>
    );
  },
};

const WHOLE = [remarkGfm];

/** A fence opens somewhere in the words. */
const FENCED = /(?:^|\n) {0,3}(?:`{3}|~{3})/;

/** A reply's text as the transcript draws it. @category Chat */
export const Markdown = memo(function Markdown({
  children,
  links,
  streaming,
}: {
  children: string;
  links: MarkdownLinks;
  /** How the reply shows while it is still arriving: its words as they
   *  come, or a finished block at a time. */
  streaming?: 'tokens' | 'blocks';
}) {
  const arriving = streaming !== undefined;
  const incremental = arriving && FENCED.test(children);
  const plugins = useMemo(
    () => (incremental ? [remarkGfm, incrementalMarkdown()] : WHOLE),
    [incremental],
  );
  const state = useMemo(() => ({ links, streaming: arriving }), [links, arriving]);
  return (
    <div className="hs-md hs-assistant-text" data-streaming={streaming}>
      <MarkdownState.Provider value={state}>
        <ReactMarkdown remarkPlugins={plugins} components={PARTS} urlTransform={keptUrl}>
          {children}
        </ReactMarkdown>
      </MarkdownState.Provider>
    </div>
  );
});
