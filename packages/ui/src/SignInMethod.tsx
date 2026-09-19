import type { ButtonHTMLAttributes } from 'react';

export function SignInMethod({
  children,
  last,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { last?: boolean }) {
  return (
    <button {...props} className={`hs-signin-method ${className}`}>
      {children}
      {last && <small>Last used</small>}
    </button>
  );
}
