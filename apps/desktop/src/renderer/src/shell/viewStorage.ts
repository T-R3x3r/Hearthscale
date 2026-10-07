/**
 * The browser storage of the views of apps the platform no longer holds.
 * An app's views keep it on their origin under this window's page, where
 * no session call clears one origin's storage; so a hidden frame of this
 * window on that origin clears it from inside, and the client then forgets
 * the app. One check runs after the other.
 */
import { viewForgetUrl } from '../../../shared/view-host.ts';

/** How long a frame may take to clear its origin; past it, a later check
 *  tries again. */
const FORGET_MS = 10_000;

let running: Promise<void> = Promise.resolve();

/** Clears the storage of the views of every app the platform no longer
 *  holds. */
export function forgetRemovedViews(): Promise<void> {
  running = running.then(clearRemoved).catch(() => undefined);
  return running;
}

async function clearRemoved(): Promise<void> {
  for (const app of await window.hearthscale.views.removed()) {
    if (await cleared(app)) await window.hearthscale.views.forgotten(app);
  }
}

/** Whether the frame on an app's views' origin cleared all of its
 *  storage. */
function cleared(app: string): Promise<boolean> {
  return new Promise((resolve) => {
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.sandbox.add('allow-scripts', 'allow-same-origin');
    const end = (done: boolean) => {
      clearTimeout(timer);
      removeEventListener('message', heard);
      frame.remove();
      resolve(done);
    };
    const heard = (event: MessageEvent) => {
      if (event.source === frame.contentWindow) end(event.data === 'forgot');
    };
    const timer = setTimeout(() => end(false), FORGET_MS);
    addEventListener('message', heard);
    frame.src = viewForgetUrl(app);
    document.body.append(frame);
  });
}
