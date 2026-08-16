import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Platform } from '../platform.ts';

/** macOS implementation. Secrets go to the Keychain. */
export const platform: Platform = {
  dataDir() {
    return join(homedir(), 'Library', 'Application Support', 'Hearthscale', 'desktop');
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
