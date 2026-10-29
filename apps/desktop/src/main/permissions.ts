/**
 * The device capabilities of the pages on the default session, which
 * holds the shell's own page and the views it frames; Electron grants a
 * session every request it has no handler for. The shell's page gets what
 * the shell uses: sound and pictures for the sensors and dictation
 * (`media`, which `getDisplayMedia` asks for too) and the clipboard for
 * its copy and the terminal's paste. A view, on its app's origin
 * `hs-view://<app>.view`, gets the capabilities its app's manifest
 * declares in `permissions`, and no other: a family of devices only where
 * the manifest names it, MIDI's system exclusive messages only where it
 * names `sysex`. A view's passed serial check is heard, since the pick of
 * a port that follows it names no frame (`devices.ts`). A view in a window
 * of its own that the shell's page fills, an overlay or a popover, gets
 * what it gets in the shell's page but every family of devices, whose
 * picker the shell's page draws. Every other page and frame gets none: a
 * note's window, the page of a view's window, a view's proxy, a page a
 * view frames. An app's web pages run on partitions of their own, which
 * `web-surfaces.ts` holds.
 */
import type { Session, WebContents } from 'electron';
import { permissionWord, type ViewPermission } from '@hearthscale/contract';
import { viewAppOf } from './view-network.ts';

/** What the shell's own page asks Chromium for. */
const SHELL = new Set(['media', 'clipboard-read', 'clipboard-sanitized-write']);

/** The family of devices each of Chromium's device permissions opens. */
const FAMILIES: Record<string, string> = {
  hid: 'device.hid',
  usb: 'device.usb',
  serial: 'device.serial',
  midi: 'device.midi',
  midiSysex: 'device.midi',
};

/** A capability a page asks Chromium for, as the manifest names it. */
type Asked = Extract<ViewPermission, string>;

/** What a page asks Chromium for, as the manifest names it. */
export function asked(permission: string, media: readonly string[]): Asked[] | null {
  if (permission === 'geolocation') return ['geolocation'];
  if (permission === 'clipboard-sanitized-write') return ['clipboard-write'];
  if (permission !== 'media') return null;
  const wanted = media.flatMap((m) =>
    m === 'video' ? ['camera' as const] : m === 'audio' ? ['microphone' as const] : [],
  );
  return wanted.length === media.length && wanted.length > 0 ? wanted : null;
}

/** Whether a manifest declares the family of devices a permission opens,
 *  and for `midiSysex` the system exclusive messages; null for a
 *  permission of no family. */
function declaresFamily(permission: string, declared: readonly ViewPermission[]): boolean | null {
  const family = FAMILIES[permission];
  if (family === undefined) return null;
  const held = declared.find((p) => permissionWord(p) === family);
  if (held === undefined) return false;
  if (permission !== 'midiSysex') return true;
  return typeof held !== 'string' && 'device.midi' in held && held['device.midi'].sysex === true;
}

/** Holds the requests and checks of the default session's pages to what
 *  each may use. `viewWindow` answers whether a page is one of the views'
 *  windows the shell's page fills; `declared` answers the capabilities an
 *  app's manifest declares for its views; `heard` hears each family's
 *  check a view passed. */
export function holdPermissions(
  session: Session,
  shell: WebContents,
  viewWindow: (contents: WebContents) => boolean,
  declared: (app: string) => readonly ViewPermission[],
  heard: (permission: string, app: string) => void,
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
    if (contents === null) return false;
    const inShell = contents === shell;
    if (inShell && (frame.main || ownOrigin(frame.origin))) return SHELL.has(permission);
    if (!inShell && !viewWindow(contents)) return false;
    const app = viewAppOf(frame.origin);
    if (app === null) return false;
    if (!inShell && FAMILIES[permission] !== undefined) return false;
    const family = declaresFamily(permission, declared(app));
    if (family !== null) {
      if (family) heard(permission, app);
      return family;
    }
    const wanted = asked(permission, media);
    return wanted !== null && wanted.every((p) => declared(app).includes(p));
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
