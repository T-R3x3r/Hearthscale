import type { Platform } from '../platform.ts';

/** Windows implementation. Secrets go to Windows Credential Manager. */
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
