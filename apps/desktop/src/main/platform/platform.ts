/** The client's per-OS paths, one implementation per operating system. */
export interface Platform {
  /** The client's data root (appearance, window state), inside the OS's
   *  per-user app-data location under `Hearthscale/desktop`. */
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
