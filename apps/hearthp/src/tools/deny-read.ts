/**
 * The deny-read set: credentials, key stores, browser profiles and the
 * platform's own entries under its data root, all but the workspace and
 * the memory stores.
 * Reading one is refused in words, even with a read-only tool, for every
 * principal and in every path that opens a file, below Bypass all
 * permissions. It is a deny list, not a policy engine: enumerated here,
 * enforced everywhere.
 */
import { homedir } from 'node:os';
import { join } from 'node:path';
import { protectedDataRootEntries } from '../boot/paths.ts';

export function denyReadRoots(platformDataRoot: string): string[] {
  const home = homedir();
  const roots = [
    ...protectedDataRootEntries(platformDataRoot),
    join(home, '.ssh'),
    join(home, '.aws'),
    join(home, '.gnupg'),
    join(home, '.password-store'),
  ];
  switch (process.platform) {
    case 'win32': {
      const appData = process.env.APPDATA ?? join(home, 'AppData', 'Roaming');
      const localAppData = process.env.LOCALAPPDATA ?? join(home, 'AppData', 'Local');
      roots.push(
        join(appData, 'Microsoft', 'Credentials'),
        join(appData, 'Microsoft', 'Protect'),
        join(localAppData, 'Microsoft', 'Credentials'),
        join(localAppData, 'Google', 'Chrome', 'User Data'),
        join(localAppData, 'Microsoft', 'Edge', 'User Data'),
        join(localAppData, 'BraveSoftware', 'Brave-Browser', 'User Data'),
        join(appData, 'Mozilla', 'Firefox'),
      );
      break;
    }
    case 'darwin': {
      const support = join(home, 'Library', 'Application Support');
      roots.push(
        join(home, 'Library', 'Keychains'),
        join(support, 'Google', 'Chrome'),
        join(support, 'Microsoft Edge'),
        join(support, 'BraveSoftware', 'Brave-Browser'),
        join(support, 'Firefox'),
      );
      break;
    }
    default: {
      const config = process.env.XDG_CONFIG_HOME ?? join(home, '.config');
      const data = process.env.XDG_DATA_HOME ?? join(home, '.local', 'share');
      roots.push(
        join(data, 'keyrings'),
        join(config, 'google-chrome'),
        join(config, 'microsoft-edge'),
        join(config, 'BraveSoftware'),
        join(home, '.mozilla', 'firefox'),
      );
    }
  }
  return roots;
}
