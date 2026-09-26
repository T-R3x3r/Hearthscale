/**
 * The 42px grab bar for a window with no decorations: a drag layer under
 * the lockup, and the two caption buttons a fixed-size window has. WebView2
 * offers no caption overlay, so the page draws them and calls the window
 * commands itself.
 */
import type { ReactNode } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Lockup, WinCloseGlyph, WinMinGlyph } from '@hearthscale/ui';

function CaptionButton({
  label,
  danger,
  onClick,
  children,
}: {
  label: string;
  /** The close button, which paints its own plate on hover. */
  danger?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <span
      className="hs-caption-button"
      data-danger={danger ? 'true' : undefined}
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </span>
  );
}

export function TitleBar() {
  const window = getCurrentWindow();
  return (
    <div className="hs-titlebar">
      {/* The whole bar drags, under everything: the caption buttons stand
          above this layer and take their clicks from it. */}
      <div data-tauri-drag-region style={{ position: 'absolute', inset: 0 }} />
      <span className="hs-titlebar-brand" style={{ pointerEvents: 'none' }}>
        <Lockup />
      </span>
      <span style={{ flex: 1 }} />
      <span style={{ position: 'relative', display: 'flex' }}>
        <CaptionButton label="Minimize" onClick={() => void window.minimize()}>
          <WinMinGlyph />
        </CaptionButton>
        <CaptionButton label="Close" danger onClick={() => void window.close()}>
          <WinCloseGlyph />
        </CaptionButton>
      </span>
    </div>
  );
}
