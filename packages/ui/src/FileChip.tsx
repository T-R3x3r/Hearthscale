import type { ReactNode } from 'react';
import { CloseGlyph } from './shell-icons.js';

/** An attached file as a chip: its mark, its name ellipsised, and in the
 *  composer a dismiss. The mark is the caller's, because the machine's own
 *  icon comes through the desktop and this package never reaches it.
 *  @category Shell */
export function FileChip({
  mark,
  name,
  title,
  onRemove,
}: {
  mark: ReactNode;
  name: string;
  /** The native tooltip: the file's absolute path. */
  title?: string;
  /** Present in the composer, absent in the transcript. */
  onRemove?: () => void;
}) {
  return (
    <span
      className="hs-filechip"
      title={title}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        height: 28,
        padding: onRemove ? '0 5px 0 9px' : '0 9px',
        borderRadius: 'var(--r-row)',
        fontSize: 'var(--fs-sm)',
        color: 'var(--mut)',
        maxWidth: 240,
        userSelect: 'none',
        flex: 'none',
      }}
    >
      {mark}
      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {name}
      </span>
      {onRemove && (
        <span
          className="hs-hovbox-ink"
          onClick={onRemove}
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 20,
            height: 20,
            borderRadius: 'var(--r-ctl)',
            color: 'var(--dim)',
            cursor: 'pointer',
            flex: 'none',
          }}
        >
          <CloseGlyph size={9} />
        </span>
      )}
    </span>
  );
}
