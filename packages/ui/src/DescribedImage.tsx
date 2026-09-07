import { useState, type ReactNode } from 'react';

export interface DescribedImageProps {
  /** The picture itself, drawn by the caller: this package never reaches
   *  the machine that holds the file. */
  picture: ReactNode;
  name: string;
  /** The words the model read in place of the picture, or null where
   *  there are none. */
  text: string | null;
  /** The model that wrote them. */
  model: string | null;
  /** In place of a description: why there is none, in words. */
  gap?: string;
  onReprocess: () => void;
  /** True while the vision model is reading the picture again. */
  busy: boolean;
}

/**
 * A picture in the transcript, with what the model actually read behind a
 * disclosure. The picture stays as the person attached it; the description
 * is the model's view of it, named and openable, because a reply shaped by
 * words the reader never saw is a reply they cannot judge.
 * @category Chat
 */
export function DescribedImage({
  picture,
  name,
  text,
  model,
  gap,
  onReprocess,
  busy,
}: DescribedImageProps) {
  const [open, setOpen] = useState(false);
  const line = text !== null ? `described by ${model}` : gap;
  return (
    <div
      className="hs-described-image"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        maxWidth: '62%',
        alignItems: 'flex-end',
      }}
    >
      {picture}
      {line !== undefined && (
        <div
          style={{
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            fontSize: 'var(--fs-sm)',
            color: 'var(--dim)',
          }}
        >
          <span
            className="hs-hovink hs-inkdim"
            onClick={() => setOpen((shown) => !shown)}
            style={{ cursor: 'pointer', userSelect: 'none', alignSelf: 'flex-end' }}
          >
            {open ? '▾' : '▸'} {name} — {line}
          </span>
          {open && (
            <div
              style={{
                padding: '8px 12px',
                borderRadius: 'var(--r-row)',
                border: 'var(--bw) solid var(--tipline)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              {text !== null && (
                <p
                  style={{
                    margin: 0,
                    whiteSpace: 'pre-wrap',
                    color: 'var(--mut)',
                    lineHeight: 1.5,
                  }}
                >
                  {text}
                </p>
              )}
              {text !== null && (
                <p style={{ margin: 0, color: 'var(--dim)' }}>
                  This model cannot see images; it read a description written by {model}. Ask on a
                  model that sees images for anything that needs the pixels themselves.
                </p>
              )}
              <span
                className="hs-hovink hs-inkdim"
                onClick={busy ? undefined : onReprocess}
                style={{
                  alignSelf: 'flex-start',
                  cursor: busy ? 'default' : 'pointer',
                  userSelect: 'none',
                }}
              >
                {busy ? 'Reading the picture…' : 'Read the picture again'}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
