/**
 * The browser data of apps the platform holds no more, neither installed
 * nor left behind. An app's views keep their storage on their origin under
 * this window's page, where no session call clears one origin's storage;
 * so a hidden frame of this window on that origin clears it from inside,
 * and the client then clears the app's web pages' data and forgets the
 * app. One check runs after the other.
 */
import { viewForgetUrl } from '../../../shared/view-host.ts';

/** How long a frame may take to clear its origin; past it, a later check
 *  tries again. */
const FORGET_MS = 10_000;

let running: Promise<void> = Promise.resolve();

/** Clears the browser data of every app the platform holds no more. */
export function forgetGoneApps(): Promise<void> {
  running = running.then(clearGone).catch(() => undefined);
  return running;
}

async function clearGone(): Promise<void> {
  for (const app of await window.hearthscale.appStorage.gone()) {
    if (await cleared(app)) await window.hearthscale.appStorage.forget(app);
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
