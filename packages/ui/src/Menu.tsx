import type { ReactNode } from 'react';

export interface MenuProps {
  children: ReactNode;
  /** 186px is the row overflow menu; 264px the account menu. */
  width?: number;
}

/**
 * The floating action list — the conversation overflow menu and the account
 * menu are both this. It is an elevated `--panel` card with 5px of padding;
 * position it yourself (absolute or fixed) relative to its trigger.
 *
 * Keep menus to one screenful of `MenuItem`s and put any destructive item
 * last, below a `MenuSeparator`.
 * @category Overlays
 */
export function Menu({ children, width = 186 }: MenuProps) {
  return (
    <div
      role="menu"
      className="rounded-(--r) border p-[5px]"
      style={{
        width,
        borderColor: 'var(--line)',
        background: 'var(--panel)',
        boxShadow: 'var(--shadow)',
      }}
    >
      {children}
    </div>
  );
}

export interface MenuItemProps {
  children: string;
  /** A 14px icon from this library, tinted `var(--fg3)`. */
  icon?: ReactNode;
  /** Right-aligned readout — a count, a shortcut. Never a second action. */
  trailing?: ReactNode;
  /** Present but unavailable, with `title` saying why. */
  disabled?: boolean;
  onClick?: () => void;
  /** Destructive: red text and a red-tinted hover. One per menu, at the end. */
  danger?: boolean;
  /** Secondary weight for terminal actions like Sign out. */
  muted?: boolean;
  /** Renders as a real link — used by "Download the client". */
  href?: string;
  download?: boolean;
}

const ITEM_CLASS =
  'flex w-full cursor-pointer items-center gap-[9px] rounded-(--r-sm) border-0 bg-transparent px-2.5 py-2 text-left text-[13.5px] whitespace-nowrap no-underline';

/** One action inside a `Menu`. @category Overlays */
export function MenuItem({
  children,
  icon,
  trailing,
  disabled = false,
  onClick,
  danger = false,
  muted = false,
  href,
  download = false,
  ...rest
}: MenuItemProps & { title?: string }) {
  const className = `${ITEM_CLASS} ${
    danger ? 'hover:bg-(--danger-soft)' : 'hover:bg-(--hover)'
  } disabled:cursor-default disabled:opacity-45 disabled:hover:bg-transparent`;
  const style = {
    color: danger ? 'var(--danger)' : muted ? 'var(--fg2)' : 'var(--fg)',
  };
  const body = (
    <>
      {icon}
      {children}
      {trailing !== undefined && (
        <>
          <span className="flex-1" />
          {trailing}
        </>
      )}
    </>
  );

  if (href !== undefined) {
    return (
      <a
        {...rest}
        role="menuitem"
        href={href}
        download={download}
        className={className}
        style={style}
      >
        {body}
      </a>
    );
  }
  return (
    <button
      {...rest}
      role="menuitem"
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={className}
      style={style}
    >
      {body}
    </button>
  );
}

/** The hairline that fences a destructive action off from the rest. @category Overlays */
export function MenuSeparator() {
  return <div className="mx-1 my-[5px] h-px" style={{ background: 'var(--line)' }} />;
}
