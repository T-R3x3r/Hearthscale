/**
 * The debugger session of an app's web page, which the dark look of the
 * person's browser and the input an agent gives the page share. The
 * session attaches for its first holder and ends when its last holder lets
 * it go; its end also ends what was set through it, such as the dark look.
 */
import type { WebContents } from 'electron';

const holders = new WeakMap<WebContents, number>();

/** Holds the page's session, and attaches it where none is attached. */
export function holdDebugger(page: WebContents): void {
  if (!page.debugger.isAttached()) page.debugger.attach('1.3');
  holders.set(page, (holders.get(page) ?? 0) + 1);
}

/** Lets the page's session go; the last holder's release ends it. */
export function releaseDebugger(page: WebContents): void {
  const left = holders.get(page)! - 1;
  holders.set(page, left);
  if (left === 0 && !page.isDestroyed() && page.debugger.isAttached()) page.debugger.detach();
}
