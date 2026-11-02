/**
 * The menus of a narrow screen: the nav's sheet and the documentation's
 * drawer. They open and close here, in the page's first script, so they
 * answer from the moment the page shows, before the page's own script has
 * loaded. Whether each is open lives on its element, where the stylesheet
 * reads it: `data-open` on the nav and `data-drawer` on the documentation.
 * The page renders each closed and leaves the state to this module.
 */

function setNav(nav: HTMLElement, open: boolean): void {
  nav.dataset.open = String(open);
  const button = nav.querySelector('.site-nav-menu');
  button?.setAttribute('aria-expanded', String(open));
  button?.setAttribute('aria-label', open ? 'Close the menu' : 'Open the menu');
}

/** Opens or closes the documentation's drawer. */
export function setDrawer(open: boolean): void {
  const docs = document.querySelector<HTMLElement>('.docs');
  if (docs && docs.dataset.drawer !== String(open)) docs.dataset.drawer = String(open);
}

/** The menu button opens and closes the nav's sheet, and a press outside
 *  the nav or Escape closes it. The drawer opens from its button in the
 *  documentation's top bar, and closes from its own button, a press on
 *  the page behind it, or Escape. */
export function startMenus(): void {
  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const nav = document.querySelector<HTMLElement>('.site-nav');
    if (nav) {
      const open = nav.dataset.open === 'true';
      if (event.target.closest('.site-nav-menu')) setNav(nav, !open);
      else if (open && !nav.contains(event.target)) setNav(nav, false);
    }
    if (event.target.closest('.docs-drawer-open')) setDrawer(true);
    else if (event.target.closest('.docs-drawer-close, .docs-scrim')) setDrawer(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const nav = document.querySelector<HTMLElement>('.site-nav');
    if (nav?.dataset.open === 'true') setNav(nav, false);
    setDrawer(false);
  });
}
