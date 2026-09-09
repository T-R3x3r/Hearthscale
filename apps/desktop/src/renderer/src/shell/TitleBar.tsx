/**
 * The 42px grab bar — part of the continuous glass sheet. The one
 * OS-specific place in the frame: Windows and Linux put the system's
 * caption buttons far right with the lockup top-left, and on Windows the
 * page draws the symbols on them; macOS keeps its traffic lights at the
 * left and centers the lockup. The utility icons sit right of the lockup
 * on every platform. The whole bar drags the window; every interactive
 * element opts out.
 */
import {
  useEffect,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import {
  GearGlyph,
  HelpGlyph,
  Lockup,
  PersonGlyph,
  ProgressGlyph,
  RestartGlyph,
  ServerGlyph,
  Tip,
  UpdateGlyph,
  WinCloseGlyph,
  WinMaxGlyph,
  WinMinGlyph,
  WinRestoreGlyph,
} from '@hearthscale/ui';
import { useUpdates } from './updates.tsx';

const drag = { WebkitAppRegion: 'drag' } as CSSProperties;
const noDrag = { WebkitAppRegion: 'no-drag' } as CSSProperties;

function UtilityButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  /** Lit while the surface the button opens is showing. */
  active?: boolean;
  /** The event is what a menu measures its anchor from. */
  onClick?: (e: ReactMouseEvent<HTMLElement>) => void;
  children: ReactNode;
}) {
  return (
    <span
      onClick={onClick}
      className="hs-utilbtn hs-tipwrap"
      style={{
        position: 'relative',
        display: 'grid',
        placeItems: 'center',
        width: 34,
        height: 34,
        cursor: 'pointer',
        color: active ? 'var(--text)' : undefined,
        ...noDrag,
      }}
    >
      {children}
      {/* Centered under the icon, below the bar and over the inner
          window, whose header sits above the tip's own layer. */}
      <Tip
        style={{ top: 36, left: '50%', transform: 'translateX(-50%)', zIndex: 30 }}
        title={label}
      />
    </span>
  );
}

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
    window.hearthscale.onCaptionHover(setHovered);
    window.hearthscale.onMaximized(setMaximized);
  }, []);

  const glyphs = [
    <WinMinGlyph />,
    maximized ? <WinRestoreGlyph /> : <WinMaxGlyph />,
    <WinCloseGlyph />,
  ];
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
      {glyphs.map((glyph, i) => (
        <span
          key={i}
          style={{
            flex: 1,
            display: 'grid',
            placeItems: 'center',
            // The hovered close button is Chromium's own white symbol over
            // its red plate; a second one under it only thickens the mark.
            visibility: hovered === 2 && i === 2 ? 'hidden' : undefined,
            color: hovered === i ? 'var(--text)' : 'var(--capt)',
            transition: 'color var(--dur-fast)',
          }}
        >
          {glyph}
        </span>
      ))}
    </div>
  );
}

/**
 * The update mark, and the whole announcement: no pill, no toast, no
 * banner. It is chrome only while there is something to press — an offer,
 * a download in flight, or an install waiting on a restart — and the
 * accent is what makes it read as one.
 */
function UpdateMark({ updates }: { updates: ReturnType<typeof useUpdates> }) {
  const state = updates.state;
  if (!state) return null;
  const accent = { color: 'var(--accent)' };
  if (state.status === 'available') {
    return (
      <UtilityButton label={`Update ${state.availableVersion}`} onClick={updates.download}>
        <UpdateGlyph size={17} style={accent} />
      </UtilityButton>
    );
  }
  if (state.status === 'downloading') {
    const percent = state.percent ?? 0;
    return (
      <UtilityButton label={`Downloading ${Math.round(percent)}%`}>
        <ProgressGlyph eighth={Math.max(1, Math.ceil(percent / 12.5))} size={17} style={accent} />
      </UtilityButton>
    );
  }
  if (state.status === 'downloaded') {
    return (
      <UtilityButton
        label={`Restart to install ${state.downloadedVersion}`}
        onClick={updates.askRestart}
      >
        <RestartGlyph size={17} style={accent} />
      </UtilityButton>
    );
  }
  return null;
}

export function TitleBar({
  accountOpen,
  onAccount,
  onHelp,
  settingsOpen,
  onSettings,
}: {
  accountOpen: boolean;
  onAccount: (e: ReactMouseEvent<HTMLElement>) => void;
  onHelp: () => void;
  settingsOpen: boolean;
  onSettings: () => void;
}) {
  const isMac = window.hearthscale.platform === 'darwin';
  const isWindows = window.hearthscale.platform === 'win32';
  const updates = useUpdates();
  return (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        height: 42,
        flex: 'none',
        // The system's caption buttons occupy the right of the bar; the
        // environment reports the strip left over for us.
        paddingRight: isMac ? undefined : 'calc(100% - env(titlebar-area-width, 100%))',
        boxSizing: 'border-box',
        ...drag,
      }}
    >
      {isMac ? (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%,-50%)',
          }}
        >
          <Lockup />
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', paddingLeft: 1 }}>
          <Lockup />
        </div>
      )}
      <span style={{ flex: 1 }} />
      <UpdateMark updates={updates} />
      <UtilityButton label="Server" onClick={() => window.hearthscale.showServer()}>
        <ServerGlyph size={18.5} />
      </UtilityButton>
      {/* The next three marks fill their 24-unit boxes unevenly: the circle
          overshoots to read as the hexagon's size, and the profile mark's
          path is a unit shorter than the hexagon's, so its box is a unit
          larger and drops by half that unit, putting its ink on the same top
          and bottom as the settings mark. */}
      <UtilityButton label="Help" onClick={onHelp}>
        <HelpGlyph size={20} />
      </UtilityButton>
      <UtilityButton label="Profile" active={accountOpen} onClick={onAccount}>
        <PersonGlyph size={18.5} style={{ transform: 'translateY(0.4px)' }} />
      </UtilityButton>
      <UtilityButton label="Settings" active={settingsOpen} onClick={onSettings}>
        <GearGlyph size={18} />
      </UtilityButton>
      {isMac ? (
        <span style={{ width: 10 }} />
      ) : (
        <span
          style={{
            width: 1,
            height: 34,
            background: 'var(--tipline)',
            opacity: 0.22,
            margin: '0 8px 0 6px',
            alignSelf: 'center',
          }}
        />
      )}
      {isWindows && <CaptionSymbols />}
      {updates.confirm}
    </div>
  );
}
