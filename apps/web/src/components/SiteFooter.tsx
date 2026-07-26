/** Site footer — monochrome lockup left, mono caps links right. */
import { Mark } from './Mark.tsx';
import { appHomeHref } from '../surface.ts';

export function SiteFooter() {
  const loginHref = appHomeHref();

  return (
    <footer className="site-footer">
      <div className="footer-lockup">
        <Mark width={26} height={21} gradient={false} />
        <span className="wm">Hearthscale</span>
      </div>
      <nav className="footer-links" aria-label="Footer">
        <a href="#how">HOW IT WORKS</a>
        <a href="#why">WHY HEARTH</a>
        <a href="#security">THE CONNECTION</a>
        <a href="#pricing">PRICING</a>
        <a href="#questions">QUESTIONS</a>
        <a href={loginHref}>LOG IN</a>
      </nav>
    </footer>
  );
}
