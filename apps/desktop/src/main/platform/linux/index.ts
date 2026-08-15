import type { Platform } from '../platform.ts';

/** Linux implementation. Secrets go to the Secret Service API (libsecret). */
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
