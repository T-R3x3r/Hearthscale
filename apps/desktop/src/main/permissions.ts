/**
 * The device capabilities of the pages on the default session, which
 * holds the shell's own page and the views it frames; Electron grants a
 * session every request it has no handler for. The shell's page gets what
 * the shell uses: sound and pictures for the sensors and dictation
 * (`media`, which `getDisplayMedia` asks for too) and the clipboard for
 * its copy and the terminal's paste. A view, on its app's origin
 * `hs-view://<app>.view`, gets the capabilities its app's manifest
 * declares in `permissions`, and no other. Every other page and frame gets
 * none: a note's window, a view's proxy, a page a view frames. An app's
 * web pages run on partitions of their own, which `web-surfaces.ts`
 * holds.
 */
import type { Session, WebContents } from 'electron';
import type { ViewPermission } from '@hearthscale/contract';
import { viewAppOf } from './view-network.ts';

/** What the shell's own page asks Chromium for. */
const SHELL = new Set(['media', 'clipboard-read', 'clipboard-sanitized-write']);

/** What a page asks Chromium for, as the manifest names it. */
export function asked(permission: string, media: readonly string[]): ViewPermission[] | null {
  if (permission === 'geolocation') return ['geolocation'];
  if (permission === 'clipboard-sanitized-write') return ['clipboard-write'];
  if (permission !== 'media') return null;
  const wanted = media.flatMap((m) =>
    m === 'video' ? ['camera' as const] : m === 'audio' ? ['microphone' as const] : [],
  );
  return wanted.length === media.length && wanted.length > 0 ? wanted : null;
}

/** Holds the requests and checks of the default session's pages to what
 *  each may use. `declared` answers the capabilities an app's manifest
 *  declares for its views. */
export function holdPermissions(
  session: Session,
  shell: WebContents,
  declared: (app: string) => readonly ViewPermission[],
): void {
  /** Whether an origin is the shell document's own, which Chromium also
   *  names for a check of the shell's page that no frame makes: the dev
   *  server's, or `file://` for the built page. */
  const ownOrigin = (origin: string) => {
    const url = shell.getURL();
    const own = url.startsWith('file:')
      ? 'file://'
      : URL.canParse(url)
        ? new URL(url).origin
        : null;
    return own !== null && origin.replace(/\/$/, '') === own;
  };
  const grants = (
    contents: WebContents | null,
    permission: string,
    frame: { origin: string; main: boolean },
    media: readonly string[],
  ): boolean => {
    if (contents !== shell) return false;
    if (frame.main || ownOrigin(frame.origin)) return SHELL.has(permission);
    const app = viewAppOf(frame.origin);
    const wanted = asked(permission, media);
    return app !== null && wanted !== null && wanted.every((p) => declared(app).includes(p));
  };
  session.setPermissionRequestHandler((contents, permission, callback, details) => {
    const media = 'mediaTypes' in details ? (details.mediaTypes ?? []) : [];
    callback(
      grants(
        contents,
        permission,
        { origin: details.requestingUrl, main: details.isMainFrame },
        media,
      ),
    );
  });
  session.setPermissionCheckHandler((contents, permission, origin, details) =>
    grants(
      contents,
      permission,
      { origin: details.securityOrigin || origin, main: details.isMainFrame },
      details.mediaType ? [details.mediaType] : [],
    ),
  );
}
