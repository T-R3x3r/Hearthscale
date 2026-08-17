import type { ReactNode } from 'react';

export interface SidebarItemProps {
  /** A 18px icon, or a `StatusDot` for the device row. */
  icon: ReactNode;
  label: ReactNode;
  /** Mono, uppercase second line — presence, model count, or account state. */
  detail?: string;
  onClick?: () => void;
  disabled?: boolean;
  /** Trailing slot: a chevron on the account row, nothing elsewhere. */
  trailing?: ReactNode;
}

/**
 * A row in the sidebar rail: a fixed 24px icon well, then the label.
 *
 * The icon well is what makes the collapse animation work — every row's glyph
 * has to land on the same x, so never inline an icon beside the label instead.
 * @category Navigation
 */
export function SidebarItem({
  icon,
  label,
  detail,
  onClick,
  disabled = false,
  trailing,
}: SidebarItemProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="hs-sidebar-item mx-2 flex h-[38px] w-[calc(100%-16px)] cursor-pointer items-center gap-3 rounded-(--r) border-0 bg-transparent px-2 text-left text-sm font-medium whitespace-nowrap hover:bg-(--hover) disabled:cursor-default disabled:opacity-50"
    >
      <span className="grid w-6 shrink-0 place-items-center">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block overflow-hidden text-[13px] text-ellipsis whitespace-nowrap">
          {label}
        </span>
        {detail && (
          <span
            className="mt-px block font-mono text-[10px] font-normal tracking-[0.06em] uppercase whitespace-nowrap"
            style={{ color: 'var(--fg3)' }}
          >
            {detail}
          </span>
        )}
      </span>
      {trailing}
    </button>
  );
}
