import { homedir } from 'node:os';
import { join } from 'node:path';
import { app } from 'electron';
import type { Platform } from '../platform.ts';

/** macOS implementation. The start at sign-in is the app's login item,
 *  and the system says whether a start came from it. */
export const platform: Platform = {
  dataDir() {
    return join(homedir(), 'Library', 'Application Support', 'Hearthscale', 'desktop');
  },
  async opensAtLogin() {
    return app.getLoginItemSettings().openAtLogin;
  },
  async setOpensAtLogin(on) {
    app.setLoginItemSettings({ openAtLogin: on });
  },
  startedAtLogin() {
    return app.getLoginItemSettings().wasOpenedAtLogin;
  },
};
