import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'gold' | 'outline' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  children: ReactNode;
  /**
   * `gold` is the Molten Gold gradient — one per view, reserved for the single
   * primary action. `outline` is the everyday bordered control, `ghost` the
   * quiet one for rows and toolbars.
   */
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Leading glyph. Pass an icon from this library, never a third-party set. */
  icon?: ReactNode;
  /** Stretch to the container — how the pair form and phone CTAs render. */
  fullWidth?: boolean;
  /** An address makes the button a link to it, drawn the same. */
  href?: string;
}

const SIZES: Record<ButtonSize, string> = {
  sm: 'gap-[7px] px-[13px] py-[7px] text-[12.5px]',
  md: 'gap-2 px-4 py-[9px] text-[13.5px] font-semibold',
  lg: 'gap-2 p-3 text-[14.5px] font-semibold',
};

const VARIANTS: Record<ButtonVariant, string> = {
  gold: 'border-0 hover:brightness-105',
  outline: 'border bg-transparent hover:border-(--mut) hover:text-(--text)',
  ghost: 'border-0 bg-transparent hover:bg-(--hov) hover:text-(--text)',
};

/**
 * The product's text button.
 *
 * Sizes map to real placements: `sm` for row actions (Rename, Unpair), `md`
 * for section CTAs, `lg` for a form's submit.
 * @category Actions
 */
export function Button({
  children,
  variant = 'outline',
  size = 'md',
  icon,
  fullWidth = false,
  href,
  type = 'button',
  className,
  style,
  ...rest
}: ButtonProps) {
  const classes = [
    // `hs-button` is the stable theme selector; see README "Stable class
    // names". Renaming it breaks published themes.
    'hs-button',
    'inline-flex cursor-pointer items-center justify-center rounded-(--r-ctl) whitespace-nowrap',
    'disabled:cursor-default disabled:opacity-50',
    SIZES[size],
    VARIANTS[variant],
    fullWidth ? 'w-full' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  if (href !== undefined) {
    return (
      <a
        {...(rest as AnchorHTMLAttributes<HTMLAnchorElement>)}
        href={href}
        data-variant={variant}
        data-size={size}
        className={`${classes} no-underline`}
        style={style}
      >
        {icon}
        {children}
      </a>
    );
  }
  return (
    <button
      {...rest}
      type={type}
      data-variant={variant}
      data-size={size}
      className={classes}
      style={style}
    >
      {icon}
      {children}
    </button>
  );
}

export type IconButtonSize = 'sm' | 'md' | 'lg';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  children: ReactNode;
  /** Required — the control shows no text, so it must carry its own name. */
  'aria-label': string;
  size?: IconButtonSize;
  /** `gold` is the composer's send button; `bordered` its stop counterpart. */
  variant?: 'ghost' | 'bordered' | 'gold';
}

const ICON_SIZES: Record<IconButtonSize, string> = {
  sm: 'size-[22px] rounded',
  md: 'size-[30px] rounded-(--r-ctl)',
  lg: 'size-[38px] rounded-(--r-ctl)',
};

/**
 * A square, glyph-only control — transcript actions, header triggers, the
 * composer's send and stop buttons.
 * @category Actions
 */
export function IconButton({
  children,
  size = 'md',
  variant = 'ghost',
  type = 'button',
  className,
  style,
  ...rest
}: IconButtonProps) {
  const variantClass =
    variant === 'ghost'
      ? 'border-0 bg-transparent hover:bg-(--hov) hover:text-(--text)'
      : variant === 'bordered'
        ? 'border hover:border-(--accent)'
        : 'border-0 hover:brightness-105';
  return (
    <button
      {...rest}
      type={type}
      data-variant={variant}
      data-size={size}
      className={[
        'hs-icon-button',
        'grid shrink-0 cursor-pointer place-items-center',
        'disabled:cursor-default disabled:opacity-40',
        ICON_SIZES[size],
        variantClass,
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={style}
    >
      {children}
    </button>
  );
}
