import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Platform } from '../platform.ts';

/** Linux implementation. Secrets go to the Secret Service API (libsecret). */
export const platform: Platform = {
  dataDir() {
    const base = process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share');
    return join(base, 'hearthscale', 'desktop');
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
