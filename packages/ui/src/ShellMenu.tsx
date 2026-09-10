/**
 * The shell's one popup primitive, two frost levels: hover tips use
 * `--blur-tip`, context menus and pickers `--blur-surface`. Anchors are
 * runtime values measured from the clicked element — the one sanctioned
 * style-hole. A 12px grace halo around every menu dismisses on mouse-leave.
 * Requires an `.hs-shell` token scope.
 */
import {
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';

export interface MenuAnchor {
  key: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  closing: boolean;
}

/** Measures the clicked element against the shell root for menu anchoring. */
export function anchorFrom(key: string, e: ReactMouseEvent<HTMLElement>): MenuAnchor {
  const r = e.currentTarget.getBoundingClientRect();
  const shell = e.currentTarget.closest('.hs-shell')!.getBoundingClientRect();
  return {
    key,
    left: Math.round(r.left - shell.left),
    top: Math.round(r.bottom - shell.top + 6),
    right: Math.round(shell.right - r.right),
    bottom: Math.round(shell.bottom - r.top + 6),
    closing: false,
  };
}

/** The heavy-frost popup surface a context menu or picker sits on. @category Overlays */
export function MenuSurface({
  anchor,
  align = 'left',
  dir = 'down',
  minWidth = 180,
  maxWidth,
  onDismiss,
  children,
}: {
  anchor: MenuAnchor;
  align?: 'left' | 'right';
  dir?: 'down' | 'up';
  minWidth?: number;
  /** Caps a menu whose rows carry prose, which would otherwise stretch to
   *  the width of the longest sentence. */
  maxWidth?: number;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const pos: CSSProperties = {
    position: 'absolute',
    zIndex: 40,
    padding: 12,
    margin: -12,
    ...(align === 'left' ? { left: anchor.left } : { right: anchor.right }),
    ...(dir === 'down' ? { top: anchor.top } : { bottom: anchor.bottom }),
  };
  return (
    <div onMouseLeave={onDismiss} onClick={(e) => e.stopPropagation()} style={pos}>
      <div
        className="hs-menu hs-menu-surface"
        data-closing={anchor.closing ? 'true' : 'false'}
        style={{ minWidth, maxWidth }}
      >
        {children}
      </div>
    </div>
  );
}

/** One row of a shell menu: glyph, label, optional sub/chip/check. @category Overlays */
export function MItem({
  icon,
  label,
  sub,
  chip,
  checked,
  selected,
  danger,
  disabled,
  onClick,
  trailing,
}: {
  icon?: ReactNode;
  label: string;
  sub?: string;
  chip?: string;
  checked?: boolean;
  selected?: boolean;
  danger?: boolean;
  /** Drawn dimmed and inert: the row stays visible so the reason for it
   *  being unavailable is readable beside it. */
  disabled?: boolean;
  onClick?: () => void;
  /** What sits at the row's end: a switch, a chevron. */
  trailing?: ReactNode;
}) {
  return (
    <div
      className={[
        `hs-mitem ${
          danger ? 'hs-inkbad hs-hovbox' : disabled ? 'hs-inkdim' : 'hs-inkmut hs-hovbox-ink'
        }`,
        'hs-menu-item-row',
      ]
        .filter(Boolean)
        .join(' ')}
      data-sel={selected ? 'true' : 'false'}
      data-disabled={disabled ? 'true' : 'false'}
      onClick={disabled ? undefined : onClick}
    >
      {icon}
      <span className="hs-menu-label">
        <span className="hs-menu-title">{label}</span>
        {sub && <span className="hs-menu-sub">{sub}</span>}
      </span>
      {chip && <span className="hs-menu-chip">{chip}</span>}
      {checked && (
        <svg width={13} height={13} viewBox="0 0 20 20" style={{ flex: 'none' }}>
          <path
            d="M8.2 14.4 4.2 10.4l1.5-1.5 2.5 2.5 6.1-6.1 1.5 1.5-7.6 7.6Z"
            fill="currentColor"
          />
        </svg>
      )}
      {trailing}
    </div>
  );
}

/** A row that opens a flyout to its right while hovered. The flyout is a
 *  DOM child of the row, so the surface's leave-dismissal covers it too.
 *  @category Overlays */
export function MSub({
  icon,
  label,
  minWidth = 220,
  children,
}: {
  icon?: ReactNode;
  label: string;
  minWidth?: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="hs-submenu-wrap"

      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <MItem
        icon={icon}
        label={label}
        selected={open}
        onClick={() => setOpen(true)}
        trailing={
          <svg
            width={12}
            height={12}
            viewBox="0 0 20 20"
            style={{ flex: 'none', color: 'var(--dim)' }}
          >
            <path d="M7.5 4.5 13 10l-5.5 5.5-1.4-1.4L10.2 10 6.1 5.9Z" fill="currentColor" />
          </svg>
        }
      />
      {open && (
        <div className="hs-submenu-position">
          <div className="hs-menu hs-menu-surface" style={{ minWidth }}>
            {children}
          </div>
        </div>
      )}
    </div>
  );
}

/** Hairline between menu groups. @category Overlays */
export function MDivider() {
  return <div className="hs-menu-divider" />;
}

/** Mono-caps section label inside a menu (model picker sections). @category Overlays */
export function MSection({ children, note }: { children: ReactNode; note?: string }) {
  return (
    <div className="hs-menu-section">
      {children}
      {note && <div className="hs-menu-section-sub">{note}</div>}
    </div>
  );
}

/** Hover tip content box; the parent carries `hs-tipwrap` and position. @category Overlays */
export function Tip({
  style,
  title,
  sub,
  chip,
}: {
  style?: CSSProperties;
  title: string;
  sub?: string;
  chip?: string;
}) {
  return (
    <span className="hs-tip hs-tooltip" data-sub={Boolean(sub)} style={style}>
      <span className="hs-tooltip-title">{title}</span>
      {sub && <span className="hs-tooltip-sub">{sub}</span>}
      {chip && <span className="hs-tooltip-chip">{chip}</span>}
    </span>
  );
}
