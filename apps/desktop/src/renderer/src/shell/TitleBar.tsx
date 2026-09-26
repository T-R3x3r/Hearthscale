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
  DownloadGlyph,
  GearGlyph,
  GoldGlyph,
  HelpGlyph,
  Lockup,
  PersonGlyph,
  progressGlyph,
  RestartGlyph,
  ServerGlyph,
  Tip,
  WinCloseGlyph,
  WinMaxGlyph,
  WinMinGlyph,
  WinRestoreGlyph,
} from '@hearthscale/ui';
import { bindingOf, displayCombo, useKeybindingOverrides } from './keybindings.ts';
import { useUpdates } from './updates.tsx';

const drag = { WebkitAppRegion: 'drag' } as CSSProperties;
const noDrag = { WebkitAppRegion: 'no-drag' } as CSSProperties;

function UtilityButton({
  label,
  active,
  pressed,
  chip,
  onClick,
  children,
}: {
  label: string;
  /** Lit while the surface the button opens is showing. */
  active?: boolean;
  /** Held down while what it started runs. */
  pressed?: boolean;
  /** The key combination bound to what the button does. */
  chip?: string | undefined;
  /** The event is what a menu measures its anchor from. */
  onClick?: (e: ReactMouseEvent<HTMLElement>) => void;
  children: ReactNode;
}) {
  return (
    <span
      onClick={onClick}
      className="hs-utilbtn hs-tipwrap hs-utility-button"
      data-active={active ? 'true' : undefined}
      data-pressed={pressed ? 'true' : undefined}
      style={noDrag}
    >
      {children}
      {/* Centered under the icon, below the bar and over the inner
          window, whose header sits above the tip's own layer. */}
      <Tip
        style={{ top: 36, left: '50%', transform: 'translateX(-50%)', zIndex: 30 }}
        title={label}
        {...(chip && { chip })}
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
 * a download in flight, an install waiting on a restart, or the install
 * itself — and the gold is what makes it read as one.
 */
function UpdateMark({ updates }: { updates: ReturnType<typeof useUpdates> }) {
  const state = updates.state;
  if (!state) return null;
  if (state.status === 'available') {
    return (
      <UtilityButton label={`Update ${state.availableVersion}`} onClick={updates.download}>
        <GoldGlyph glyph={DownloadGlyph} size={17} />
      </UtilityButton>
    );
  }
  if (state.status === 'downloading') {
    const percent = state.percent ?? 0;
    const eighth = Math.min(8, Math.max(1, Math.ceil(percent / 12.5)));
    return (
      <UtilityButton label={`Downloading ${Math.round(percent)} %`}>
        <GoldGlyph glyph={progressGlyph(eighth)} size={17} />
      </UtilityButton>
    );
  }
  if (state.status === 'downloaded' || state.status === 'installing') {
    const installing = state.status === 'installing';
    return (
      <UtilityButton
        label={
          installing
            ? `Installing ${state.downloadedVersion}`
            : `Restart to install ${state.downloadedVersion}`
        }
        pressed={installing}
        {...(!installing && { onClick: updates.askRestart })}
      >
        <GoldGlyph glyph={RestartGlyph} variant="conic" size={17} />
      </UtilityButton>
    );
  }
  return null;
}

export function TitleBar({
  onHelp,
  onProfile,
  settingsOpen,
  onSettings,
}: {
  onHelp: () => void;
  /** The account page, or the link that starts one. */
  onProfile: () => void;
  settingsOpen: boolean;
  onSettings: () => void;
}) {
  const isMac = window.hearthscale.platformName === 'darwin';
  const isWindows = window.hearthscale.platformName === 'win32';
  const updates = useUpdates();
  const settingsCombo = bindingOf('settings.open', useKeybindingOverrides());
  return (
    <div
      className="hs-titlebar"
      style={{
        // The system's caption buttons occupy the right of the bar; the
        // environment reports the strip left over for us.
        paddingRight: isMac ? undefined : 'calc(100% - env(titlebar-area-width, 100%))',
        ...drag,
      }}
    >
      {isMac ? (
        <div className="hs-titlebar-center">
          <Lockup />
        </div>
      ) : (
        <div className="hs-titlebar-brand">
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
      <UtilityButton label="Profile" onClick={onProfile}>
        <PersonGlyph size={19} className="hs-profile-glyph" />
      </UtilityButton>
      <UtilityButton
        label="Settings"
        active={settingsOpen}
        chip={settingsCombo ? displayCombo(settingsCombo) : undefined}
        onClick={onSettings}
      >
        <GearGlyph size={18} />
      </UtilityButton>
      {isMac ? <span style={{ width: 10 }} /> : <span className="hs-titlebar-divider" />}
      {isWindows && <CaptionSymbols />}
      {updates.confirm}
    </div>
  );
}
