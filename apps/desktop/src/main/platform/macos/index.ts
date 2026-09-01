import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Platform } from '../platform.ts';

/** macOS implementation. */
export const platform: Platform = {
  dataDir() {
    return join(homedir(), 'Library', 'Application Support', 'Hearthscale', 'desktop');
  },
};
