import type { ReactNode } from 'react';

export interface MonoLabelProps {
  children: ReactNode;
  /** 10px is the product default; the code-block header uses 10.5. */
  size?: number;
  /** Letter-spacing in em. 0.12 is the default; wider for standalone captions. */
  tracking?: number;
}

/**
 * The mono, uppercase micro-label. It is the product's one caption voice —
 * section headings inside panels ("Appearance", "Device · model"), the relay
 * readout, the model stamp under a reply, the code block's language.
 *
 * Never set a caption in the UI font at a small size; use this instead.
 * @category Typography
 */
export function MonoLabel({ children, size = 10, tracking = 0.12 }: MonoLabelProps) {
  return (
    <span
      className="hs-mono-label font-mono uppercase"
      style={{
        fontSize: size,
        letterSpacing: `${tracking}em`,
        color: 'var(--dim)',
      }}
    >
      {children}
    </span>
  );
}


export interface PageTitleProps {
  children: ReactNode;
  /** The single explanatory line under the heading. Keep it to one sentence. */
  lead?: ReactNode;
  /** 28px, centred — the chat surface's opening question. */
  hero?: boolean;
}

/**
 * A page's opening heading, with its optional lead paragraph. Every routed
 * screen opens with exactly one.
 * @category Typography
 */
export function PageTitle({ children, lead, hero = false }: PageTitleProps) {
  return (
    <>
      <h1
        className={
          hero
            ? 'hs-page-title m-0 mb-[22px] text-center text-[28px] font-semibold tracking-[-0.02em]'
            : 'hs-page-title m-0 mb-1.5 text-[26px] font-semibold tracking-[-0.02em]'
        }
      >
        {children}
      </h1>
      {lead && (
        <p className="m-0 mb-[26px] text-[14.5px]" style={{ color: 'var(--mut)' }}>
          {lead}
        </p>
      )}
    </>
  );
}

