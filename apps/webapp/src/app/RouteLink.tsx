import type { MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { GoldLink } from '@hearthscale/ui';

/**
 * `GoldLink` with client-side routing.
 *
 * The design system is deliberately router-free — it ships a real `<a href>`
 * so the same component works anywhere. This is the app's half of that
 * bargain: a real href for middle-click and hover preview, with the plain
 * left-click handed to the router instead of the browser.
 */
export function RouteLink({ to, children }: { to: string; children: string }) {
  const navigate = useNavigate();
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    // Leave modified clicks to the browser: they mean "new tab/window".
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    void navigate(to);
  };
  return (
    <GoldLink href={to} onClick={onClick}>
      {children}
    </GoldLink>
  );
}
