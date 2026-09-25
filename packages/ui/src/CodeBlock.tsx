import { useState } from 'react';
import { CopyGlyph } from './shell-icons.js';

export interface CodeBlockProps {
  code: string;
  /** Shown in the header bar; falls back to "code". */
  language?: string;
  /** One line in the header bar saying why the code is shown as text. */
  reason?: string;
}

/**
 * Fenced code inside an assistant reply: a bordered `--card` block with the
 * language and a copy control in its header bar.
 *
 * This is the product's only code presentation — an inline `code` span is
 * never a block. Every size inside is `em`, so the block follows the body it
 * is set in.
 * @category Chat
 */
export function CodeBlock({ code, language, reason }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const copy = () => {
    void navigator.clipboard.writeText(code.replace(/\n$/, '')).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1_500);
    });
  };

  return (
    <div className="hs-code-block">
      <div className="hs-code-head">
        <span className="hs-code-language">{language ?? 'code'}</span>
        {reason && <span className="hs-code-reason">{reason}</span>}
        <button type="button" onClick={copy} className="hs-code-copy">
          <CopyGlyph size={11} />
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="hs-code-pre">{code}</pre>
    </div>
  );
}
