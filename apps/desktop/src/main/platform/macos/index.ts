import { homedir } from 'node:os';
import { join } from 'node:path';
import { app } from 'electron';
import type { Desktop, Platform } from '../platform.ts';

/** macOS implementation. The start at sign-in is the app's login item,
 *  and the system says whether a start came from it. */
const TYPING = 'Typing into other apps is not built for macOS yet.';

/** Neither the program in front nor typing into it is built here. */
const UNBUILT: Desktop = {
  frontReason: 'Reading the program in front is not built for macOS yet.',
  typingReason: TYPING,
  front: () => ({}),
  type: () => Promise.reject(new Error(TYPING)),
  press: () => Promise.reject(new Error(TYPING)),
};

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
  // The login item is the app itself, wherever it lies.
  async renewLoginEntry() {},
  startedAtLogin() {
    return app.getLoginItemSettings().wasOpenedAtLogin;
  },
  desktop() {
    return UNBUILT;
  },
};
