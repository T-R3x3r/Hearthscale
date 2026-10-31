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
      className={framed ? 'hs-walk' : 'hs-walk hs-scrim'}
      data-host={host}
      {...(!framed && { onClick: onClose })}
    >
      <div
        className="hs-walk-card"
        role="dialog"
        aria-label={card.title}
        onClick={(e) => e.stopPropagation()}
        // One plate for the whole sequence: the height is the size asked
        // for and never the card's content, so a press changes what is
        // inside the plate and never the plate. A window too small for it
        // clamps it, and the middle region is what gives way. A window
        // host is the card, and takes all of what holds it.
        style={framed ? undefined : { width: size.width, height: size.height }}
      >
        {!framed && (
          <div
            className={card.imageTheme ? 'hs-walk-close hs-shell' : 'hs-walk-close'}
            data-theme={card.imageTheme}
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
              height: framed ? '40%' : Math.round(size.height * 0.4),
            }}
          >
            {card.image}
          </div>
        )}

        <div
          className={card.scrollable === false ? 'hs-walk-main' : 'hs-walk-main hs-scroll'}
          data-image={card.image ? 'true' : undefined}
          style={{
            flex: card.scrollable === false ? '1 0 auto' : 1,
            overflow: card.scrollable === false ? 'visible' : 'hidden auto',
          }}
        >
          <span className="hs-walk-title">{card.title}</span>
          {card.text && <span className="hs-walk-sub">{card.text}</span>}

          {card.rows && card.rows.length > 0 && (
            <div className="hs-walk-rows" data-layout={card.rowLayout ?? 'list'}>
              {card.rows.map((row) => (
                <div key={row.title} className="hs-walk-row">
                  <span className="hs-walk-row-mark">{row.icon}</span>
                  <span className="hs-walk-row-text">
                    <span className="hs-walk-row-title">{row.title}</span>
                    {row.text && <span className="hs-walk-row-sub">{row.text}</span>}
                  </span>
                </div>
              ))}
            </div>
          )}

          {card.body && <div className="hs-walk-body">{card.body}</div>}
        </div>

        <div className="hs-walk-foot">
          <span className="hs-walk-foot-start">
            {shown > 0 && <SettingsButton label="Back" onClick={() => onIndex(shown - 1)} />}
            {card.aside && <SettingsButton label={card.aside.label} onClick={card.aside.onPress} />}
          </span>
          {/* A dot goes back to its card. The forward press is the one way
              on, since a card can hold it. */}
          <span className="hs-walk-dots">
            {cards.map((each, n) => (
              <i
                key={each.title}
                className="hs-walk-dot"
                data-sel={n === shown ? 'true' : undefined}
                data-back={n < shown ? 'true' : undefined}
                {...(n < shown && { onClick: () => onIndex(n) })}
              />
            ))}
          </span>
          <span style={{ justifySelf: 'end' }}>
            {card.nextDisabled ? (
              <span className="hs-glassbtn hs-inkdim hs-walk-next-off">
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
