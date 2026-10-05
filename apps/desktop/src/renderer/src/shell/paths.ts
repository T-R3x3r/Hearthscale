/**
 * Paths on the platform's machine as the window compares them: Windows
 * paths case-insensitively, either separator alike.
 */

/** Whether `path` is `root` or lies inside it; a path that steps through
 *  `.` or `..` lies nowhere. */
export function holds(root: string, path: string): boolean {
  if (/(^|[\\/])\.\.?([\\/]|$)/.test(path)) return false;
  const form = (p: string) => {
    const bare = p.replace(/[\\/]+/g, '/').replace(/\/$/, '');
    return window.hearthscale.platformName === 'win32' ? bare.toLowerCase() : bare;
  };
  const r = form(root);
  const p = form(path);
  return p === r || p.startsWith(`${r}/`);
}
