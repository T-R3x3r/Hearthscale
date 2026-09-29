/** The argument the OS's start at sign-in carries, so the client knows
 *  such a start from one the person made. */
export const LOGIN_ARG = '--login';

/** The client's per-OS paths and its start at sign-in, one implementation
 *  per operating system. */
export interface Platform {
  /** The client's folder, `Hearthscale/desktop` in the OS's per-user
   *  app-data location; the shared folder sits beside it. */
  dataDir(): string;
  /** Whether the OS opens the client when the person signs in. */
  opensAtLogin(): Promise<boolean>;
  /** Registers the client's start at sign-in, or removes it. */
  setOpensAtLogin(on: boolean): Promise<void>;
  /** Writes a registered start at sign-in again for the program that runs
   *  now, where the OS's entry names a path that an update changes. */
  renewLoginEntry(): Promise<void>;
  /** Whether this process is the OS's start at sign-in. */
  startedAtLogin(): boolean;
}

export async function loadPlatform(): Promise<Platform> {
  switch (process.platform) {
    case 'win32':
      return (await import('./windows/index.ts')).platform;
    case 'darwin':
      return (await import('./macos/index.ts')).platform;
    default:
      return (await import('./linux/index.ts')).platform;
  }
}
