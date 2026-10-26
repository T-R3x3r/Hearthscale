import { platform as linux } from './linux/index.ts';
import { platform as macos } from './macos/index.ts';
import type { Platform } from './platform.ts';
import { platform as windows } from './windows/index.ts';

/** The implementation for the OS the client runs on. */
export const platform: Platform =
  process.platform === 'win32' ? windows : process.platform === 'darwin' ? macos : linux;
