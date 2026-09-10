/**
 * The 42px grab bar, the client's title bar built for a window with no
 * decorations: a drag layer under the lockup, and three caption buttons
 * that take their own clicks. WebView2 offers no caption overlay, so the
 * page draws these buttons and calls the window commands itself; the Snap
 * Layouts flyout is the one behaviour this window does not have.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Lockup, WinCloseGlyph, WinMaxGlyph, WinMinGlyph, WinRestoreGlyph } from '@hearthscale/ui';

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
  const [over, setOver] = useState(false);
  return (
    <span
      aria-label={label}
      onClick={onClick}
      onMouseEnter={() => setOver(true)}
      onMouseLeave={() => setOver(false)}
      style={{
        display: 'grid',
        placeItems: 'center',
        width: 46,
        height: 42,
        cursor: 'pointer',
        color: over ? (danger ? '#ffffff' : 'var(--text)') : 'var(--capt)',
        background: over ? (danger ? '#c42b1c' : 'var(--hov)') : undefined,
        transition: 'color var(--dur-fast)',
      }}
    >
      {children}
    </span>
  );
}

export function TitleBar() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const window = getCurrentWindow();
    const read = () => void window.isMaximized().then(setMaximized);
    read();
    const unlisten = window.onResized(read);
    return () => void unlisten.then((stop) => stop());
  }, []);

  const window = getCurrentWindow();
  return (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        height: 42,
        flex: 'none',
      }}
    >
      {/* The whole bar drags, under everything: the caption buttons stand
          above this layer and take their clicks from it. */}
      <div data-tauri-drag-region style={{ position: 'absolute', inset: 0 }} />
      <span
        style={{ display: 'flex', alignItems: 'center', paddingLeft: 1, pointerEvents: 'none' }}
      >
        <Lockup server />
      </span>
      <span style={{ flex: 1 }} />
      <span style={{ position: 'relative', display: 'flex' }}>
        <CaptionButton label="Minimize" onClick={() => void window.minimize()}>
          <WinMinGlyph />
        </CaptionButton>
        <CaptionButton
          label={maximized ? 'Restore' : 'Maximize'}
          onClick={() => void window.toggleMaximize()}
        >
          {maximized ? <WinRestoreGlyph /> : <WinMaxGlyph />}
        </CaptionButton>
        {/* Closing the window leaves the daemon serving; the tray and the
            nav's own Quit own the real exit. */}
        <CaptionButton label="Close" danger onClick={() => void window.hide()}>
          <WinCloseGlyph />
        </CaptionButton>
      </span>
    </div>
  );
}
