import { useEffect, useState } from 'react';
import { useCopy } from '../copy.js';
import { CopyGlyph } from '../shell-icons.js';
import { highlight } from './highlight.js';
import { DocsIcon } from './icons.js';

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
  const { copied, copy } = useCopy();
  return (
    <button
      type="button"
      className="hs-docs-code-copy"
      aria-label={copied ? 'Copied' : 'Copy'}
      data-copied={copied}
      onClick={(e) => copy(text, e.currentTarget)}
    >
      {copied ? <DocsIcon name="check-line" size={13} /> : <CopyGlyph size={13} />}
    </button>
  );
}
