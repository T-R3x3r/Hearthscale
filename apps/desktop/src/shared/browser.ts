/**
 * The app that is the person's browser: an app whose view surface, placed
 * in a tab, opens `https:` or `http:` addresses. The person picks it in
 * Settings; with no pick, it is the one such app when exactly one is
 * usable; with the system's browser picked, or with no such app, web links
 * leave Hearthscale for the system's own browser. The window opens web
 * links in it, and the main process blocks ads in its pages.
 */
import type { AppRecord, SurfaceDeclaration } from '@hearthscale/contract';

/** The pick that sends web links to the system's own browser. */
export const SYSTEM_BROWSER = 'system';

/** The person's pick: an app's id, `SYSTEM_BROWSER`, or null for none. */
export type BrowserPick = string | null;

/** The surface of a usable app that opens web addresses; null for an app
 *  with none. */
export function browserSurface(app: AppRecord): SurfaceDeclaration | null {
  if (app.state !== 'enabled' || !app.available) return null;
  return (
    app.manifest.surfaces?.find(
      (s) =>
        s.kind === 'view' &&
        s.placements.includes('tab') &&
        (s.opens ?? []).some((o) => o === 'https:' || o === 'http:'),
    ) ?? null
  );
}

/** The apps that may be the person's browser. */
export function browserApps(apps: AppRecord[]): AppRecord[] {
  return apps.filter((app) => browserSurface(app) !== null);
}

/** The app that is the person's browser; null for the system's browser. */
export function browserOf(apps: AppRecord[], pick: BrowserPick): AppRecord | null {
  if (pick === SYSTEM_BROWSER) return null;
  const able = browserApps(apps);
  return able.find((app) => app.id === pick) ?? (able.length === 1 ? able[0]! : null);
}
