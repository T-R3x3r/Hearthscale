import type { AnchorHTMLAttributes, ButtonHTMLAttributes, MouseEvent, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children' | 'onClick'
> {
  children: ReactNode;
  /**
   * `primary` is the accent: one per view, for its single main action.
   * `secondary` is the everyday glass control, `ghost` the quiet one for
   * toolbars, `danger` a destructive action in the error colour.
   */
  variant?: ButtonVariant;
  /** `sm` sits in a row, `md` closes a section or a dialog, `lg` is a
   *  page's call to action. */
  size?: ButtonSize;
  /** A mark before the label; every destructive action carries one. */
  icon?: ReactNode;
  trailingIcon?: ReactNode;
  /** Stretch to the container. */
  fullWidth?: boolean;
  /** An address makes the button a link to it, drawn the same. */
  href?: string;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
}

/**
 * The product's text button. Its whole look is `.hs-button` in the
 * stylesheet, keyed on `data-variant` and `data-size`, so a theme reaches
 * every one of them.
 * @category Actions
 */
export function Button({
  children,
  variant = 'secondary',
  size = 'sm',
  icon,
  trailingIcon,
  fullWidth = false,
  href,
  type = 'button',
  className,
  onClick,
  ...rest
}: ButtonProps) {
  const shared = {
    'data-variant': variant,
    'data-size': size,
    'data-full': fullWidth ? 'true' : undefined,
    className: className ? `hs-button ${className}` : 'hs-button',
    onClick,
  };
  const content = (
    <>
      {icon}
      {children}
      {trailingIcon}
    </>
  );
  if (href !== undefined) {
    return (
      <a {...(rest as AnchorHTMLAttributes<HTMLAnchorElement>)} {...shared} href={href}>
        {content}
      </a>
    );
  }
  return (
    <button {...rest} {...shared} type={type}>
      {content}
    </button>
  );
}

export type IconButtonSize = 'sm' | 'md' | 'lg';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  children: ReactNode;
  /** Required: the control shows no text, so it must carry its own name. */
  'aria-label': string;
  size?: IconButtonSize;
}

/**
 * A square, glyph-only control for toolbars and headers. Its look is
 * `.hs-icon-button` in the stylesheet, keyed on `data-size`.
 * @category Actions
 */
export function IconButton({
  children,
  size = 'md',
  type = 'button',
  className,
  ...rest
}: IconButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      data-size={size}
      className={className ? `hs-icon-button ${className}` : 'hs-icon-button'}
    >
      {children}
    </button>
  );
}
