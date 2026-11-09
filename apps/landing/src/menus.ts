/**
 * The menus of a narrow screen, the nav's sheet and the documentation's
 * drawer, and a download's menu of builds. They open and close here, in the
 * page's first script, so they answer from the moment the page shows, before
 * the page's own script has loaded. Whether each is open lives on its element,
 * where the stylesheet reads it: `data-open` on the nav and on a download, and
 * `data-drawer` on the documentation. The page renders each closed and leaves
 * the state to this module.
 */

function setNav(nav: HTMLElement, open: boolean): void {
  nav.dataset.open = String(open);
  const button = nav.querySelector<HTMLElement>('.site-nav-menu')!;
  button.setAttribute('aria-expanded', String(open));
  button.setAttribute('aria-label', button.dataset[open ? 'labelClose' : 'labelOpen']!);
}

/** Opens or closes the documentation's drawer. */
export function setDrawer(open: boolean): void {
  const docs = document.querySelector<HTMLElement>('.docs');
  if (docs && docs.dataset.drawer !== String(open)) docs.dataset.drawer = String(open);
}

/** Opens a long entry of the changelog from a press on what it shows, and
 *  opens or closes it from its button. A link in it stays a link. An entry that
 *  closes stays in view, for what stood above the button has gone. */
function pressLogEntry(target: Element): void {
  const entry = target.closest<HTMLElement>('.site-log-entry[data-long]');
  if (!entry) return;
  const button = target.closest('.site-log-more');
  const open = entry.dataset.open !== undefined;
  if (!button && (open || !target.closest('.site-log-body') || target.closest('a'))) return;
  if (open) delete entry.dataset.open;
  else entry.dataset.open = '';
  entry.querySelector('.site-log-more')?.setAttribute('aria-expanded', String(!open));
  if (open) entry.scrollIntoView({ block: 'nearest' });
}

/** Opens or closes a download's menu of builds. */
function setBuilds(split: Element, open: boolean): void {
  split.toggleAttribute('data-open', open);
  split.querySelector('.site-split-more')?.setAttribute('aria-expanded', String(open));
}

/** A press on a download's button opens or closes the menu of builds, and any
 *  other press closes every other one. */
function pressBuilds(target: Element): void {
  const split = target.closest('.site-split-more')?.closest('.site-split') ?? null;
  for (const open of document.querySelectorAll('.site-split[data-open]')) {
    if (open !== split) setBuilds(open, false);
  }
  if (split) setBuilds(split, !split.hasAttribute('data-open'));
}

/** The menu button opens and closes the nav's sheet, and a press outside
 *  the nav or Escape closes it. The drawer opens from its button in the
 *  documentation's top bar, and closes from its own button, a press on
 *  the page behind it, or Escape. */
export function startMenus(): void {
  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    pressLogEntry(event.target);
    pressBuilds(event.target);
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
    for (const open of document.querySelectorAll('.site-split[data-open]')) setBuilds(open, false);
    const nav = document.querySelector<HTMLElement>('.site-nav');
    if (nav?.dataset.open === 'true') setNav(nav, false);
    setDrawer(false);
  });
}
