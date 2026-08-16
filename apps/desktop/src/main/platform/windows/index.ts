import { join } from 'node:path';
import type { Platform } from '../platform.ts';

/** Windows implementation. Secrets go to Windows Credential Manager. */
export const platform: Platform = {
  dataDir() {
    if (!process.env.LOCALAPPDATA) throw new Error('LOCALAPPDATA is not set');
    return join(process.env.LOCALAPPDATA, 'Hearthscale', 'desktop');
  },
  async storeSecret() {
    throw new Error('not implemented');
  },
  async readSecret() {
    throw new Error('not implemented');
  },
  async deleteSecret() {
    throw new Error('not implemented');
  },
};
