import type { ButtonHTMLAttributes, ReactNode } from 'react';

/** The full-width action beneath a shell sidebar. @category Shell */
export function SidebarAction({
  icon,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: ReactNode }) {
  return (
    <button type="button" {...props} className="hs-glassbtn hs-sidebar-action">
      <span className="hs-sidebar-action-mark">{icon}</span>
      {children}
    </button>
  );
}
