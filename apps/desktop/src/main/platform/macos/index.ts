import type { Platform } from '../platform.ts';

/** macOS implementation. Secrets go to the Keychain. */
export const platform: Platform = {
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
