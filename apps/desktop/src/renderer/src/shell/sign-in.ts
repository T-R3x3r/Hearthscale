/**
 * A sign-in through the person's browser, a connector's or an app's: the
 * main process opens a loopback listener of its own, the daemon answers the
 * address the browser opens, and what the browser brings back goes to
 * the daemon, which redeems it with the verifier that never left it.
 */

/** What the browser brought back to the loopback listener. */
type OAuthCallback = { code?: string; state?: string; iss?: string; error?: string };

/** `start` hands the daemon the redirect address; it answers the address
 *  to open and how to finish, or null when the sign-in needs no browser.
 *  The wait for the browser starts before the browser opens, so a quick
 *  return is not missed. The listener closes with the sign-in, however it
 *  ends. */
export async function browserSignIn(
  start: (redirectUri: string) => Promise<{
    address: string;
    finish: (callback: OAuthCallback) => Promise<void>;
  } | null>,
): Promise<void> {
  const redirectUri = await window.hearthscale.oauthLoopback();
  try {
    const started = await start(redirectUri);
    if (!started) return;
    const landing = window.hearthscale.oauthCallback(redirectUri);
    await window.hearthscale.openExternal(started.address);
    const callback = await landing;
    if (!callback) throw new Error('the browser never came back');
    await started.finish(callback);
  } finally {
    void window.hearthscale.oauthClose(redirectUri);
  }
}
