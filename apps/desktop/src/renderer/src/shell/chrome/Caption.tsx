/**
 * The window's caption controls at the far right of the top lane row, set
 * apart from the lane by a hairline. On Windows the system's buttons lie
 * there, an overlay of the row's height with no plate and no symbols of
 * its own, and the page draws the symbols under them; on Linux the system
 * draws its own; macOS keeps its traffic lights at the left.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { WinCloseGlyph, WinMaxGlyph, WinMinGlyph, WinRestoreGlyph } from '@hearthscale/ui';

const noDrag = { WebkitAppRegion: 'no-drag' } as CSSProperties;

/**
 * The symbols on the system's caption buttons, on Windows, where the
 * overlay draws none of its own — which is what lets a single button
 * answer the pointer. They never take a click: the system's buttons lie
 * over them and own every event, including the hit test Snap Layouts
 * reads. The close button is the exception Chromium keeps for itself, a
 * white symbol over its red plate, painted above this one.
 */
function CaptionSymbols() {
  const [hovered, setHovered] = useState(-1);
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const stops = [
      window.hearthscale.onCaptionHover(setHovered),
      window.hearthscale.onMaximized(setMaximized),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }, []);

  const glyphs = [
    <WinMinGlyph />,
    maximized ? <WinRestoreGlyph /> : <WinMaxGlyph />,
    <WinCloseGlyph />,
  ];
  return (
    <CaptionStrip>
      {glyphs.map((glyph, i) => (
        <span
          key={i}
          className="hs-caption-glyph"
          data-hovered={hovered === i ? 'true' : undefined}
          // The hovered close button is Chromium's own white symbol over
          // its red plate; a second one under it only thickens the mark.
          style={{ visibility: hovered === 2 && i === 2 ? 'hidden' : undefined }}
        >
          {glyph}
        </span>
      ))}
    </CaptionStrip>
  );
}

/** The strip the system's caption buttons take, and the hairline before
 *  it. */
function CaptionStrip({ children }: { children?: ReactNode }) {
  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        // Where the page's half of the bar ends is the environment's to
        // say, and it says it again on every resize, maximize and restore.
        left: 'calc(env(titlebar-area-x, 0px) + env(titlebar-area-width, 100%))',
        right: 0,
        height: 42,
        display: 'flex',
        pointerEvents: 'none',
        ...noDrag,
      }}
    >
      <span className="hs-caption-rule" />
      {children}
    </div>
  );
}

export function Caption() {
  const platform = window.hearthscale.platformName;
  if (platform === 'win32') return <CaptionSymbols />;
  return platform === 'linux' ? <CaptionStrip /> : null;
}
