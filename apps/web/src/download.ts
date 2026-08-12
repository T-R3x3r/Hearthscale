/**
 * The marketing page's download action.
 *
 * `/api/downloads/*` is session-gated (a signed-out request answers 401), so
 * the button's destination depends on the visitor: signed in, it is the
 * installer for their platform; signed out, it is the sign-in page on the app
 * origin. The session cookie is scoped to the apex domain, so the marketing
 * host can read it through the same-origin auth endpoint.
 */
import { authClient } from './app/auth-client.ts';
import { MACOS_CLIENT_DOWNLOAD_URL, WINDOWS_CLIENT_DOWNLOAD_URL } from './app/api.ts';
import { appHomeHref } from './surface.ts';

export type LandingOs = 'mac' | 'windows';

/**
 * Which installer the landing offers. macOS and iOS visitors read "macOS";
 * everything else reads "Windows" — there are exactly two installers, so this
 * only chooses which of two working paths is put forward.
 */
export function landingOs(): LandingOs {
  const ua = navigator.userAgent || '';
  const platform =
    (navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform ??
    navigator.platform ??
    '';
  return /Mac|iPhone|iPad|iPod/i.test(platform + ua) ? 'mac' : 'windows';
}

/** Where a Download button goes right now: the installer, or sign-in first. */
export function useDownloadHref(): string {
  const { data: session } = authClient.useSession();
  if (!session) return appHomeHref();
  return landingOs() === 'mac' ? MACOS_CLIENT_DOWNLOAD_URL : WINDOWS_CLIENT_DOWNLOAD_URL;
}
