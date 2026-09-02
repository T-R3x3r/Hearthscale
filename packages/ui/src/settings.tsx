/**
 * The settings surface's row vocabulary: section labels and nav rows for
 * the settings sidebar, and the title, toggle, info and chip rows of a
 * settings page. Inline-style on the shell token set; renders inside
 * `.hs-shell`.
 */
import type { ReactNode } from 'react';

/** A section label in the settings nav. @category Settings */
export function NavHeader({ children }: { children: ReactNode }) {
  return (
    <span
      className="hs-navhead"
      style={{ padding: '10px 10px 5px', fontSize: 12, fontWeight: 620, color: 'var(--text)' }}
    >
      {children}
    </span>
  );
}

/** One nav row: an icon and a name; `selected` paints the plate. @category Settings */
export function NavRow({
  icon,
  name,
  selected,
  onClick,
}: {
  icon: ReactNode;
  name: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <div
      className="hs-mitem hs-hovbox-ink"
      data-sel={selected ? 'true' : 'false'}
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        height: 31,
        padding: '0 10px',
        borderRadius: 6,
        fontSize: 13.5,
        color: 'var(--mut)',
        cursor: 'pointer',
        userSelect: 'none',
        flex: 'none',
      }}
    >
      <span style={{ display: 'grid', placeItems: 'center', width: 14, height: 14, flex: 'none' }}>
        {icon}
      </span>
      {name}
    </div>
  );
}

/** A page's title and one-line description. @category Settings */
export function SettingsTitle({ title, sub }: { title: string; sub: string }) {
  return (
    <>
      <span style={{ fontSize: 18, fontWeight: 620, color: 'var(--text)' }}>{title}</span>
      <span style={{ fontSize: 13, color: 'var(--mut)', marginBottom: 14 }}>{sub}</span>
    </>
  );
}

/** A section heading inside a page. @category Settings */
export function SectionTitle({ children, first }: { children: ReactNode; first?: boolean }) {
  return (
    <span
      style={{
        fontSize: 15,
        fontWeight: 620,
        color: 'var(--text)',
        margin: first ? '4px 0 2px' : '22px 0 2px',
      }}
    >
      {children}
    </span>
  );
}

/** A labelled row with a toggle at its end. `comingSoon` dims the row and
 *  disarms the toggle: a designed control with nothing behind it yet.
 *  @category Settings */
export function ToggleRow({
  id,
  title,
  sub,
  on,
  onFlip,
  comingSoon,
}: {
  id?: string;
  title: string;
  sub: string;
  on: boolean;
  onFlip?: () => void;
  comingSoon?: boolean;
}) {
  return (
    <div
      className="hs-setrow"
      data-row={id}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '13px 2px',
        borderBottom: '1px solid var(--line)',
        opacity: comingSoon ? 0.45 : undefined,
      }}
    >
      <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 13.5, color: 'var(--text)' }}>{title}</span>
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{sub}</span>
      </span>
      <span
        className="hs-tog"
        data-on={on ? 'true' : 'false'}
        onClick={comingSoon ? undefined : onFlip}
        style={comingSoon ? { pointerEvents: 'none' } : undefined}
      >
        <i />
      </span>
    </div>
  );
}

/** A labelled row with a value at its end. @category Settings */
export function InfoRow({
  id,
  title,
  sub,
  value,
}: {
  id?: string;
  title: string;
  sub: string;
  value: ReactNode;
}) {
  return (
    <div
      className="hs-setrow"
      data-row={id}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '13px 2px',
        borderBottom: '1px solid var(--line)',
      }}
    >
      <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
        <span style={{ fontSize: 13.5, color: 'var(--text)' }}>{title}</span>
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{sub}</span>
      </span>
      <span style={{ fontSize: 12, color: 'var(--mut)', flex: 'none' }}>{value}</span>
    </div>
  );
}

/** A selectable chip; the selected one carries the accent ring. @category Settings */
export function ModeChip({
  label,
  selected,
  onClick,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <span
      className="hs-chip"
      onClick={onClick}
      style={{
        padding: '7px 14px',
        borderRadius: 8,
        background: selected ? 'var(--hov)' : undefined,
        border: `1px solid ${selected ? 'var(--accent)' : 'var(--cardb)'}`,
        fontSize: 12.5,
        fontWeight: selected ? 600 : undefined,
        color: selected ? 'var(--text)' : 'var(--mut)',
        cursor: 'pointer',
        userSelect: 'none',
      }}
    >
      {label}
    </span>
  );
}

/** A glass action button on a settings page; `strong` is the primary. @category Settings */
export function SettingsButton({
  label,
  strong,
  danger,
  onClick,
}: {
  label: string;
  strong?: boolean;
  /** Painted in the destructive colour. */
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <span
      className={strong ? 'hs-glassbtn hs-hovink' : 'hs-glassbtn'}
      onClick={onClick}
      style={{
        padding: '5px 14px',
        borderRadius: 8,
        fontSize: 12.5,
        fontWeight: strong ? 600 : undefined,
        color: danger ? 'var(--bad)' : 'var(--text)',
        cursor: 'pointer',
        userSelect: 'none',
        flex: 'none',
        alignSelf: 'flex-start',
      }}
    >
      {label}
    </span>
  );
}
