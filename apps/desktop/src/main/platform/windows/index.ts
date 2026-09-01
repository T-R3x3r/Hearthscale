import { join } from 'node:path';
import type { Platform } from '../platform.ts';

/** Windows implementation. */
export const platform: Platform = {
  dataDir() {
    if (!process.env.LOCALAPPDATA) throw new Error('LOCALAPPDATA is not set');
    return join(process.env.LOCALAPPDATA, 'Hearthscale', 'desktop');
  },
};
