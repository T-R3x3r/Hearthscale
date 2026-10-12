import type { ReactNode } from 'react';
import { Lockup } from './Logo.js';
import { CloseGlyph, MenuGlyph } from './shell-icons.js';

export interface DashboardPage {
  href: string;
  name: string;
  /** The page's mark, a glyph at 14px. */
  icon: ReactNode;
}

export interface DashboardFrameProps {
  /** Where the lockup leads. */
  home: string;
  /** The pages the bar links to; none on a page that refuses the visitor. */
  pages: DashboardPage[];
  /** The `href` of the page on screen. */
  current?: string | undefined;
  title: string;
  /** The title and what follows it in the middle of the window: a page that
   *  says one thing. */
  centered?: boolean;
  children: ReactNode;
}

/**
 * A page of a dashboard on the shell's colour field, under a floating glass
 * bar that carries the lockup and the links to the other pages, as the
 * site's navigation does. The link of the page on screen rests on a glass
 * plate with its mark in the mark's gold, and the links keep a gap between
 * their plates. On a narrow screen the links fold into a sheet the bar's
 * menu button opens, with no script.
 * @category Dashboard
 */
export function DashboardFrame({
  home,
  pages,
  current,
  title,
  centered = false,
  children,
}: DashboardFrameProps) {
  return (
    <div className="hs-dashboard">
      <svg className="hs-dashboard-defs" aria-hidden="true">
        <defs>
          <linearGradient id="hs-dashboard-gold" x1="0" y1="0" x2="0" y2="1">
            <stop className="hs-dashboard-gold-hi" offset="0" />
            <stop className="hs-dashboard-gold-lo" offset="1" />
          </linearGradient>
        </defs>
      </svg>
      <header className="hs-dashboard-bar">
        <div className="hs-dashboard-plate">
          <a className="hs-dashboard-brand" href={home} aria-label="Hearthscale">
            <Lockup />
          </a>
          {pages.length > 0 && (
            <>
              <input
                id="hs-dashboard-menu"
                className="hs-dashboard-menu-toggle"
                type="checkbox"
                aria-label="Pages"
              />
              <label className="hs-dashboard-menu" htmlFor="hs-dashboard-menu" aria-hidden="true">
                <span className="hs-dashboard-menu-open">
                  <MenuGlyph size={18} />
                </span>
                <span className="hs-dashboard-menu-close">
                  <CloseGlyph size={16} />
                </span>
              </label>
              <nav className="hs-dashboard-nav" aria-label="Pages">
                {pages.map((page) => (
                  <a
                    key={page.href}
                    className="hs-dashboard-link"
                    href={page.href}
                    aria-current={page.href === current ? 'page' : undefined}
                  >
                    {page.icon}
                    {page.name}
                  </a>
                ))}
              </nav>
            </>
          )}
        </div>
      </header>
      <main className="hs-dashboard-main" data-centered={centered ? 'true' : undefined}>
        <h1 className="hs-dashboard-title">{title}</h1>
        {children}
      </main>
    </div>
  );
}

/**
 * A sentence of a dashboard page in the muted ink: why a page shows no
 * figures.
 * @category Dashboard
 */
export function DashboardNote({ children }: { children: ReactNode }) {
  return <p className="hs-dashboard-note">{children}</p>;
}
