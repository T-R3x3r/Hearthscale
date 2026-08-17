import { useState } from 'react';
import { CopyIcon } from './icons.js';

export interface CodeBlockProps {
  code: string;
  /** Shown uppercase in the header bar; falls back to "code". */
  language?: string;
}

/**
 * Fenced code inside an assistant reply: a bordered `--panel2` block with the
 * language and a copy control in its header bar.
 *
 * This is the product's only code presentation — inline `code` spans get the
 * `.chat-markdown` treatment instead, never a block.
 * @category Chat
 */
export function CodeBlock({ code, language }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const copy = () => {
    void navigator.clipboard.writeText(code.replace(/\n$/, '')).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1_500);
    });
  };

  return (
    <div
      className="hs-code-block mb-3.5 overflow-hidden rounded-(--r) border"
      style={{ borderColor: 'var(--line)', background: 'var(--panel2)' }}
    >
      <div
        className="flex items-center gap-2 border-b py-[7px] pr-2.5 pl-3 font-mono text-[10.5px] tracking-[0.1em] uppercase"
        style={{ borderColor: 'var(--line)', color: 'var(--fg3)' }}
      >
        {language ?? 'code'}
        <button
          type="button"
          onClick={copy}
          className="ml-auto flex cursor-pointer items-center gap-[5px] rounded border px-[7px] py-[3px] font-mono text-[10px] tracking-[0.06em] hover:border-(--line2) hover:text-(--fg)"
          style={{ borderColor: 'var(--line)', background: 'var(--panel)', color: 'var(--fg2)' }}
        >
          <CopyIcon size={11} strokeWidth={1.6} />
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre
        className="m-0 overflow-x-auto px-3.5 py-[13px] font-mono text-[12.5px] leading-[1.7]"
        style={{ color: 'var(--fg)' }}
      >
        {code}
      </pre>
    </div>
  );
}
