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
import {
  MACOS_CLIENT_DOWNLOAD_URL,
  WINDOWS_CLIENT_DOWNLOAD_URL,
  detectPlatform,
} from './app/api.ts';
import { appHomeHref } from './surface.ts';

export type LandingOs = 'mac' | 'windows';

/**
 * Which of the two installers the landing offers. `detectPlatform` is the one
 * platform sniffer in the app, and its `'other'` (Linux, phones) maps to the
 * macOS build here for the same reason `clientDownloads` makes it the primary:
 * two working links, and macOS is the original ship target.
 */
export function landingOs(): LandingOs {
  return detectPlatform() === 'windows' ? 'windows' : 'mac';
}

/** Where a Download button goes right now: the installer, or sign-in first. */
export function useDownloadHref(): string {
  const { data: session } = authClient.useSession();
  if (!session) return appHomeHref();
  return landingOs() === 'mac' ? MACOS_CLIENT_DOWNLOAD_URL : WINDOWS_CLIENT_DOWNLOAD_URL;
}
