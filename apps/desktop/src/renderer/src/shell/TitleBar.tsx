/**
 * The 42px grab bar — part of the continuous glass sheet. The one
 * OS-specific place in the frame: Windows/Linux draw their own caption
 * buttons far right with the lockup top-left; macOS keeps native traffic
 * lights and centers the lockup. The whole bar drags the window; every
 * interactive element opts out.
 */
import type { CSSProperties, ReactNode } from 'react';
import { Lockup } from '@hearthscale/ui';
import { GearGlyph, HelpGlyph, PersonGlyph, WinCloseGlyph, WinMaxGlyph, WinMinGlyph } from './icons.tsx';

const drag = { WebkitAppRegion: 'drag' } as CSSProperties;
const noDrag = { WebkitAppRegion: 'no-drag' } as CSSProperties;

function UtilityButton({
  title,
  size,
  onClick,
  children,
}: {
  title: string;
  size: number;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <span
      title={title}
      onClick={onClick}
      className="hs-utilbtn"
      style={{
        display: 'grid',
        placeItems: 'center',
        width: 34,
        height: 34,
        cursor: 'pointer',
        fontSize: size,
        ...noDrag,
      }}
    >
      {children}
    </span>
  );
}

export function TitleBar({ onSettings }: { onSettings: () => void }) {
  const isMac = window.hearthscale.platform === 'darwin';
  return (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center', height: 42, flex: 'none', ...drag }}>
      {isMac ? (
        <div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)' }}>
          <Lockup />
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', paddingLeft: 1 }}>
          <Lockup />
        </div>
      )}
      <span style={{ flex: 1 }} />
      <UtilityButton title="Help" size={18}>
        <HelpGlyph size={18} />
      </UtilityButton>
      <UtilityButton title="Profile" size={19}>
        <PersonGlyph size={19} />
      </UtilityButton>
      <UtilityButton title="Settings" size={18} onClick={onSettings}>
        <GearGlyph size={18} />
      </UtilityButton>
      {isMac ? (
        <span style={{ width: 10 }} />
      ) : (
        <>
          <span
            style={{
              width: 1,
              height: 34,
              background: 'var(--tipline)',
              opacity: 0.35,
              margin: '0 8px 0 6px',
              alignSelf: 'center',
            }}
          />
          <div style={{ display: 'flex', flex: 'none', alignSelf: 'stretch', ...noDrag }}>
            <span
              className="hs-winbtn"
              onClick={() => window.hearthscale.window.minimize()}
              style={{ display: 'grid', placeItems: 'center', width: 42, color: 'var(--dim)', cursor: 'pointer' }}
            >
              <WinMinGlyph />
            </span>
            <span
              className="hs-winbtn"
              onClick={() => window.hearthscale.window.maximize()}
              style={{ display: 'grid', placeItems: 'center', width: 42, color: 'var(--dim)', cursor: 'pointer' }}
            >
              <WinMaxGlyph />
            </span>
            <span
              className="hs-winbtn-close"
              onClick={() => window.hearthscale.window.close()}
              style={{ display: 'grid', placeItems: 'center', width: 42, color: 'var(--dim)', cursor: 'pointer' }}
            >
              <WinCloseGlyph />
            </span>
          </div>
        </>
      )}
    </div>
  );
}
