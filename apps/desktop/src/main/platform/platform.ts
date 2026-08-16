/**
 * The one seam between the desktop app and the operating system. Every
 * OS-specific behaviour is reached through this interface; nothing outside
 * `src/main/platform/` may branch on `process.platform`.
 *
 * Stub: methods accrete as capabilities land (keychain-backed credential
 * storage, tray, autostart, protocol handlers, per-OS file dialogs).
 */
export interface Platform {
  /** The app's data root (sessions, grants), inside the OS's per-user
   *  app-data location under `Hearthscale/desktop`. */
  dataDir(): string;
  /** Store a secret in the OS credential store (Keychain, Credential
   *  Manager, libsecret). Secrets never live in plain files. */
  storeSecret(service: string, account: string, secret: string): Promise<void>;
  readSecret(service: string, account: string): Promise<string | null>;
  deleteSecret(service: string, account: string): Promise<void>;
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
