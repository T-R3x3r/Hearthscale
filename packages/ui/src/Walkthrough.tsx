/**
 * A walkthrough: a short sequence of cards. One card is an optional picture
 * band across the top two fifths, a large title, a line under it and then
 * rows, a live card, or both, all bare on the card.
 * The foot carries Back, the page dots and the forward press, which reads
 * Done on the last card.
 *
 * Two hosts draw it. As a `dialog` it is a plate over the surface it
 * introduces, in the shell's dialog recipe, and Escape, the close mark and
 * a click on the backdrop close it; what closing means belongs to the
 * sequence, not to this component. As a `window` the card is the whole of
 * its container, with no backdrop and no plate of its own, and the
 * window's own caption is the way out. It renders inside `.hs-shell`.
 */
import { useEffect, type ReactNode } from 'react';
import { IconButton } from './Button.js';
import { CloseGlyph } from './shell-icons.js';
import { SettingsButton } from './settings.js';

export interface WalkthroughRow {
  icon: ReactNode;
  title: string;
  /** The line under the title; a node where a word in it is a link. */
  text?: ReactNode;
  /** The row's state or its control, at the end of the row. */
  trailing?: ReactNode;
}

export interface WalkthroughCard {
  /** Drawn in the picture band across the top of the card. */
  image?: ReactNode;
  /** The palette for controls over a picture with a fixed background. */
  imageTheme?: 'light' | 'dark';
  title: string;
  /** The line under the title; a node where a word in it is a link. */
  text?: ReactNode;
  rows?: WalkthroughRow[];
  /** How the rows sit: a hairline list with strong titles, the same list
   *  with more air and plain titles, or a two-column grid. */
  rowLayout?: 'list' | 'open' | 'grid';
  scrollable?: boolean;
  /** A live card — a control, a list, a download — under the rows. */
  body?: ReactNode;
  /** The forward press's words where "Next" is not what it does. */
  nextLabel?: string;
  /** A card the reader cannot move past: the forward press is inert. */
  nextDisabled?: boolean;
  /** A second way off the card, drawn beside Back: its words and what
   *  the press does. */
  aside?: { label: string; onPress: () => void };
}

export interface WalkthroughProps {
  cards: WalkthroughCard[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
  /** The last card's forward press. */
  onDone: () => void;
  /** That press's words; "Done" where none is given. */
  doneLabel?: string;
  /** The plate, in pixels; the portrait default where none is given. It is
   *  one size for the whole sequence, and it is clamped to the window.
   *  Ignored under `host: 'window'`, where the container is the size. */
  size?: { width: number; height: number };
  /** Where the cards are drawn: over a surface, or as the whole of a
   *  window that holds nothing else. */
  host?: 'dialog' | 'window';
}

/** The portrait plate the reference draws. */
const SIZE = { width: 520, height: 560 };

/** @category Overlays */
export function Walkthrough({
  cards,
  index,
  onIndex,
  onClose,
  onDone,
  doneLabel = 'Done',
  size = SIZE,
  host = 'dialog',
}: WalkthroughProps) {
  const framed = host === 'window';
  useEffect(() => {
    if (framed) return;
    const onKey = (e: KeyboardEvent) => {
      // The dialog owns Escape while it is open: the surface underneath
      // listens on the same window and must not close with it.
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [framed, onClose]);

  const shown = Math.min(Math.max(index, 0), cards.length - 1);
  const card = cards[shown];
  if (!card) return null;
  const last = shown === cards.length - 1;

  return (
    <div
      className="hs-walk"
      {...(!framed && { onClick: onClose })}
      style={
        framed
          ? { position: 'relative', flex: 1, minHeight: 0, display: 'flex' }
          : {
              position: 'fixed',
              inset: 0,
              zIndex: 80,
              display: 'grid',
              placeItems: 'center',
              background: 'rgba(4, 9, 18, 0.45)',
            }
      }
    >
      <div
        className="hs-walk-card"
        role="dialog"
        aria-label={card.title}
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          // One plate for the whole sequence: the height is the size asked
          // for and never the card's content, so a press changes what is
          // inside the plate and never the plate. A window too small for it
          // clamps it, and the middle region is what gives way. A window
          // host is the card, and takes all of what holds it.
          ...(framed
            ? { flex: 1, minWidth: 0 }
            : {
                width: size.width,
                height: size.height,
                maxWidth: 'calc(100% - 48px)',
                maxHeight: 'calc(100% - 48px)',
                borderRadius: 'var(--r-card)',
                background: 'var(--tipbg)',
                backdropFilter: 'var(--blur-overlay)',
                WebkitBackdropFilter: 'var(--blur-overlay)',
                border: 'var(--bw) solid var(--tipline)',
                boxShadow: 'inset 0 1px 0 var(--glossline), var(--shadow-modal)',
              }),
        }}
      >
        {!framed && (
          <div
            className={card.imageTheme ? 'hs-app hs-shell' : undefined}
            data-theme={card.imageTheme}
            style={{
              position: 'absolute',
              top: 10,
              right: 10,
              zIndex: 1,
              background: 'transparent',
            }}
          >
            <IconButton aria-label="Close" onClick={onClose}>
              <CloseGlyph size={12} />
            </IconButton>
          </div>
        )}

        {card.image && (
          <div
            className="hs-walk-image"
            style={{
              flex: card.scrollable === false ? '0 1 auto' : 'none',
              minHeight: 0,
              height: framed ? '40%' : Math.round(size.height * 0.4),
              display: 'grid',
              placeItems: 'center',
              overflow: 'hidden',
              borderRadius: '0 0 var(--r-card) var(--r-card)',
              background: 'var(--bg)',
              borderBottom: 'var(--bw) solid var(--line)',
            }}
          >
            {card.image}
          </div>
        )}

        <div
          className={card.scrollable === false ? undefined : 'hs-scroll'}
          style={{
            flex: card.scrollable === false ? '1 0 auto' : 1,
            minHeight: 0,
            overflow: card.scrollable === false ? 'visible' : 'hidden auto',
            // Under a picture the title follows close; with none it drops
            // down the card, so the words sit in the plate, not at its rim.
            padding: card.image ? '28px 30px 8px' : '56px 30px 8px',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <span
            className="hs-walk-title"
            style={{
              // Larger than any token: the title is the card, and the
              // plate is drawn around it.
              fontSize: 40,
              fontWeight: 'var(--fw-strong)',
              lineHeight: 1.15,
              color: 'var(--text)',
              textAlign: 'center',
            }}
          >
            {card.title}
          </span>
          {card.text && (
            <span
              className="hs-walk-sub"
              style={{
                marginTop: 8,
                // A window is the card, so its line takes the whole width
                // a plate over a surface would not give it.
                maxWidth: framed ? 'none' : 400,
                alignSelf: 'center',
                fontSize: 'var(--fs-lead)',
                lineHeight: 1.5,
                color: 'var(--mut)',
                textAlign: 'center',
              }}
            >
              {card.text}
            </span>
          )}

          {card.rows && card.rows.length > 0 && (
            <div
              className="hs-walk-rows"
              data-layout={card.rowLayout ?? 'list'}
              style={{
                marginTop: 20,
                ...(card.rowLayout === 'grid' && {
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: 0,
                }),
              }}
            >
              {card.rows.map((row, n) => (
                <div
                  key={row.title}
                  className="hs-walk-row"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    padding:
                      card.rowLayout === 'grid'
                        ? '20px 14px'
                        : card.rowLayout === 'open'
                          ? '16px 2px'
                          : '12px 2px',
                    ...(card.rowLayout === 'grid' && {
                      position: 'relative',
                      minHeight: 90,
                    }),
                    ...(card.rowLayout !== 'grid' &&
                      n > 0 && { borderTop: 'var(--bw) solid var(--line)' }),
                  }}
                >
                  <span
                    style={{
                      flex: 'none',
                      display: 'grid',
                      placeItems: 'center',
                      width: card.rowLayout === 'grid' ? 30 : 22,
                      color: 'var(--text)',
                    }}
                  >
                    {row.icon}
                  </span>
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 'var(--fs-md)',
                        lineHeight: card.rowLayout === 'grid' ? 1.5 : 1.4,
                        fontWeight:
                          (card.rowLayout ?? 'list') === 'list' ? 'var(--fw-strong)' : 'inherit',
                        color: card.rowLayout === 'grid' ? 'var(--mut)' : 'var(--text)',
                      }}
                    >
                      {row.title}
                    </span>
                    {row.text && (
                      <span
                        style={{ fontSize: 'var(--fs-row)', lineHeight: 1.45, color: 'var(--mut)' }}
                      >
                        {row.text}
                      </span>
                    )}
                  </span>
                  {row.trailing && <span style={{ flex: 'none' }}>{row.trailing}</span>}
                  {card.rowLayout === 'grid' && n % 2 === 0 && (
                    <span
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        right: 0,
                        top: 8,
                        bottom: 8,
                        width: 'var(--bw)',
                        background:
                          'linear-gradient(to bottom, transparent, var(--sline) 25%, var(--sline) 75%, transparent)',
                        pointerEvents: 'none',
                      }}
                    />
                  )}
                  {card.rowLayout === 'grid' && n >= 2 && (
                    <span
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 8,
                        right: 8,
                        height: 'var(--bw)',
                        background:
                          'linear-gradient(to right, transparent, var(--sline) 25%, var(--sline) 75%, transparent)',
                        pointerEvents: 'none',
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          {card.body && (
            <div
              className="hs-walk-body"
              style={{ marginTop: 20, display: 'flex', flexDirection: 'column' }}
            >
              {card.body}
            </div>
          )}
        </div>

        <div
          className="hs-walk-foot"
          style={{
            flex: 'none',
            display: 'grid',
            gridTemplateColumns: '1fr auto 1fr',
            alignItems: 'center',
            padding: '14px 20px 20px',
          }}
        >
          <span style={{ justifySelf: 'start', display: 'flex', gap: 8 }}>
            {shown > 0 && <SettingsButton label="Back" onClick={() => onIndex(shown - 1)} />}
            {card.aside && <SettingsButton label={card.aside.label} onClick={card.aside.onPress} />}
          </span>
          <span className="hs-walk-dots" style={{ display: 'flex', gap: 6 }}>
            {cards.map((each, n) => (
              <i
                key={each.title}
                className="hs-walk-dot"
                data-sel={n === shown ? 'true' : undefined}
                onClick={() => onIndex(n)}
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 'var(--r-round)',
                  background: n === shown ? 'var(--text)' : 'var(--dim)',
                  opacity: n === shown ? 1 : 0.5,
                  cursor: 'pointer',
                }}
              />
            ))}
          </span>
          <span style={{ justifySelf: 'end' }}>
            {card.nextDisabled ? (
              <span
                className="hs-glassbtn hs-inkdim"
                style={{
                  display: 'inline-flex',
                  padding: '5px 14px',
                  fontSize: 'var(--fs-body)',
                  userSelect: 'none',
                }}
              >
                {last ? doneLabel : (card.nextLabel ?? 'Next')}
              </span>
            ) : (
              <SettingsButton
                strong
                label={last ? doneLabel : (card.nextLabel ?? 'Next')}
                onClick={() => (last ? onDone() : onIndex(shown + 1))}
              />
            )}
          </span>
        </div>
      </div>
    </div>
  );
}
