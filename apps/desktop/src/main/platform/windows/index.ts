import { join } from 'node:path';
import { app } from 'electron';
import { LOGIN_ARG, type Desktop, type Platform } from '../platform.ts';

const TYPING = 'Typing into other apps is not built for Windows yet.';

/** Neither the program in front, the selected text nor typing into
 *  another program is built here. */
const UNBUILT: Desktop = {
  frontReason: 'Reading the program in front is not built for Windows yet.',
  selectionReason: 'Reading the selected text is not built for Windows yet.',
  typingReason: TYPING,
  front: () => ({}),
  frontId: () => null,
  type: () => Promise.reject(new Error(TYPING)),
  press: () => Promise.reject(new Error(TYPING)),
};

/** Windows implementation. The start at sign-in is the user's Run entry
 *  for this executable with `LOGIN_ARG`; Task Manager may switch it off,
 *  and then it does not count as on. */
export const platform: Platform = {
  dataDir() {
    if (!process.env.LOCALAPPDATA) throw new Error('LOCALAPPDATA is not set');
    return join(process.env.LOCALAPPDATA, 'Hearthscale', 'desktop');
  },
  async opensAtLogin() {
    const settings = app.getLoginItemSettings({ args: [LOGIN_ARG] });
    return settings.openAtLogin && settings.executableWillLaunchAtLogin;
  },
  async setOpensAtLogin(on) {
    app.setLoginItemSettings({ openAtLogin: on, args: [LOGIN_ARG] });
  },
  // The Run entry names the installed executable, whose path an update
  // keeps.
  async renewLoginEntry() {},
  startedAtLogin() {
    return process.argv.includes(LOGIN_ARG);
  },
  desktop() {
    return UNBUILT;
  },
};
