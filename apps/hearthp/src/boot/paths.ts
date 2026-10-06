/**
 * Where the platform keeps its state: one data root per install, per OS,
 * never inside a synced folder. `HEARTHSCALE_DATA_ROOT` overrides it so a
 * scratch daemon and a real one can exist at once.
 */
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Whether this code runs from the bundle, `dist/hearthp.mjs`, or from
 *  the workspace's sources. */
const here = fileURLToPath(import.meta.url);
const bundled = basename(here) === 'hearthp.mjs';

/** The app host's script, a plain CommonJS file outside the bundle:
 *  `host/` beside the bundle, `apps/hearthp/host/` in the workspace. */
export function hostScriptPath(): string {
  return bundled
    ? join(dirname(here), 'host', 'app-host.cjs')
    : join(dirname(here), '..', '..', 'host', 'app-host.cjs');
}

/** Hearthscale's Windows sandbox helper, built from `apps/srt-win` and
 *  copied beside the bundle by the build; the workspace's sources read the
 *  built bundle's copy. */
export function sandboxHelperPath(): string {
  return bundled
    ? join(dirname(here), 'sandbox', 'srt-win.exe')
    : join(dirname(here), '..', '..', 'dist', 'sandbox', 'srt-win.exe');
}

/** The iroh dialer's worker, beside the app host. */
export function irohWorkerPath(): string {
  return join(dirname(hostScriptPath()), 'iroh-endpoint.cjs');
}

/** The program worker, beside the app host. */
export function programWorkerPath(): string {
  return join(dirname(hostScriptPath()), 'program-worker.mjs');
}

/** The connector host, beside the app host. */
export function connectorHostPath(): string {
  return join(dirname(hostScriptPath()), 'connector-host.cjs');
}

/** The MCP Apps SDK's browser build, served to every view: copied
 *  beside the app UI kit's build in a bundle, read from the package in
 *  the workspace. */
export function mcpAppsSdkPath(): string {
  return bundled
    ? join(uiDistDir(), 'mcp-apps.js')
    : createRequire(import.meta.url).resolve('@modelcontextprotocol/ext-apps/app-with-deps');
}

/** The app UI kit's build, served to views: `ui/` beside the bundle,
 *  `packages/app-ui/dist` in the workspace. */
export function uiDistDir(): string {
  return bundled
    ? join(dirname(here), 'ui')
    : join(dirname(here), '..', '..', '..', '..', 'packages', 'app-ui', 'dist');
}

export function platformDataRoot(): string {
  if (process.env.HEARTHSCALE_DATA_ROOT) return resolve(process.env.HEARTHSCALE_DATA_ROOT);
  switch (process.platform) {
    case 'win32': {
      if (!process.env.LOCALAPPDATA) throw new Error('LOCALAPPDATA is not set');
      return join(process.env.LOCALAPPDATA, 'Hearthscale', 'platform');
    }
    case 'darwin':
      return join(homedir(), 'Library', 'Application Support', 'Hearthscale', 'platform');
    default: {
      const base = process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share');
      return join(base, 'hearthscale', 'platform');
    }
  }
}

/** What the data root holds besides the trees agents work in: the
 *  platform's own state and the person's own prompt and skills, which no
 *  tool reads or writes below Bypass all permissions. Agents work in the
 *  workspace, and the memory tool keeps its notes under `roots`. */
export function protectedDataRootEntries(dataRoot: string): string[] {
  return [
    'sessions',
    'apps',
    'app-data',
    'assets',
    'connectors',
    'market-staging',
    'programs',
    'processes',
    'prompt',
    'skills',
    'logs',
    'authority.jsonl',
    'apps.json',
    'app-settings.json',
    'grants.json',
    'levels.json',
    'skills.json',
    'providers.json',
    'connectors.json',
    'connector-grants.json',
    'memory.json',
    'projects.json',
    'market.json',
    'index.db',
    'index.db-wal',
    'index.db-shm',
    'assets.db',
    'assets.db-wal',
    'assets.db-shm',
    'seq',
    'format.json',
    'hearthp.json',
    'hearthp.lock',
    'hearthp.lock-journal',
  ].map((name) => join(dataRoot, name));
}

/** The inference Server's data root: the platform's sibling under the one
 *  Hearthscale folder. */
export function inferenceDataRoot(dataRoot: string): string {
  return join(dirname(dataRoot), 'inference');
}
