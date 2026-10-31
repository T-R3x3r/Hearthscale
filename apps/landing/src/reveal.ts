/**
 * Reveals every `site-reveal` element the first time it scrolls into view:
 * the stylesheet lifts its items in from below, each on its own delay. What
 * is already on screen at load reveals on the first frame, except a
 * `site-reveal-late` element, which then waits a beat so what came before
 * it lands first. A page opened at an anchor shows everything at once: the
 * reader was sent to one place on it, and nothing should move on arrival.
 *
 * It runs once per page load, on the first call: a built page calls it
 * before its script has loaded, and the page calls it again after its
 * first render, which is when the dev server's page has its elements. The
 * first call resolves once what it revealed at load has finished moving,
 * leaving out a late element; at once where nothing moves.
 */
let started = false;

export function reveal(): Promise<void> {
  if (started) return Promise.resolve();
  started = true;
  if (location.hash) {
    document.documentElement.classList.add('site-still');
    document.querySelectorAll<HTMLElement>('.site-reveal').forEach((el) => {
      el.dataset.revealed = 'true';
    });
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
    return Promise.resolve();
  }
  const opened = performance.now();
  return new Promise((resolve) => {
    let first = true;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          if (el.classList.contains('site-reveal-late') && performance.now() - opened < 500) {
            el.style.setProperty('--wait', '2.5s');
          }
          el.dataset.revealed = 'true';
          observer.unobserve(el);
        }
        if (first) {
          first = false;
          requestAnimationFrame(() => void settled().then(() => resolve()));
        }
      },
      { threshold: 0.2 },
    );
    requestAnimationFrame(() => {
      const items = document.querySelectorAll('.site-reveal');
      if (items.length === 0) resolve();
      for (const el of items) observer.observe(el);
    });
  });
}

/** Resolves once every reveal that is moving now has finished, except
 *  those of a late element. */
function settled(): Promise<unknown> {
  const moving = document.getAnimations().filter((animation) => {
    const target = (animation.effect as KeyframeEffect | null)?.target;
    return (
      animation instanceof CSSTransition &&
      target?.closest('.site-reveal') &&
      !target.closest('.site-reveal-late')
    );
  });
  return Promise.all(moving.map((animation) => animation.finished.catch(() => undefined)));
}
