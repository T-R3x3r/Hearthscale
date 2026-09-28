/** The client's per-OS paths, one implementation per operating system. */
export interface Platform {
  /** The client's folder, `Hearthscale/desktop` in the OS's per-user
   *  app-data location; the shared folder sits beside it. */
  dataDir(): string;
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
