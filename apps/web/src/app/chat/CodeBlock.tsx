import { useState, type HTMLAttributes, type ReactNode } from 'react';
import { CopyIcon } from '../icons.tsx';

/**
 * Fenced code inside assistant Markdown: a bordered block with the language
 * and a copy control in its header bar, exactly the design study's treatment.
 * Wired as react-markdown's `pre` renderer.
 */
export function CodeBlock(props: HTMLAttributes<HTMLPreElement>) {
  const { children, ...rest } = props;
  const [copied, setCopied] = useState(false);

  const code = extractText(children);
  const language = extractLanguage(children);

  const copy = () => {
    void navigator.clipboard.writeText(code.replace(/\n$/, '')).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1_500);
    });
  };

  return (
    <div
      className="mb-3.5 overflow-hidden rounded-(--r) border"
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
        {...rest}
        className="m-0 overflow-x-auto px-3.5 py-[13px] font-mono text-[12.5px] leading-[1.7]"
        style={{ color: 'var(--fg)' }}
      >
        {children}
      </pre>
    </div>
  );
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
