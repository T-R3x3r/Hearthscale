import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Platform } from '../platform.ts';

/** Linux implementation. */
export const platform: Platform = {
  dataDir() {
    const base = process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share');
    return join(base, 'hearthscale', 'desktop');
  },
};
