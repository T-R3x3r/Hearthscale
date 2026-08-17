import { DownloadIcon } from './icons.js';

export interface DownloadButtonProps {
  href: string;
  children: string;
  /** The pair flow stretches it edge to edge; menus and cards do not. */
  fullWidth?: boolean;
}

/**
 * The client-installer link. It is a real `<a download>`, not a button, and
 * its gold-stroked arrow is the only place the accent appears on an otherwise
 * neutral control.
 *
 * Offer exactly one — the visitor's own operating system. Showing every
 * platform makes the reader do the detection work.
 * @category Actions
 */
export function DownloadButton({ href, children, fullWidth = true }: DownloadButtonProps) {
  return (
    <a
      href={href}
      download
      className={[
        'hs-download-button',
        'inline-flex cursor-pointer items-center justify-center gap-[9px] rounded-(--r-sm) border px-3.5 py-2.5 text-[13.5px] font-medium text-(--fg) no-underline hover:border-(--gold)',
        fullWidth ? 'w-full' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ borderColor: 'var(--line2)', background: 'var(--panel)' }}
    >
      <DownloadIcon size={15} stroke="var(--gold)" strokeWidth={1.8} />
      {children}
    </a>
  );
}
