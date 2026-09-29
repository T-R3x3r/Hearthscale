/**
 * The client's start at sign-in, as Settings shows it: the OS holds
 * whether the client opens when the person signs in, and `login.json` in
 * the client's folder whether that start stays in the tray with no
 * window. Only an installed client registers, because a development build
 * is no program the OS could start.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { app } from 'electron';
import type { Platform } from './platform/platform.ts';

export interface LoginState {
  /** The OS opens the client when the person signs in. */
  launch: boolean;
  /** That start stays in the tray with no window. */
  minimized: boolean;
}

export class LoginStart {
  private minimized = false;

  constructor(
    private readonly platform: Platform,
    private readonly file: string,
  ) {}

  /** Reads the tray preference; a file that is not one stops the start.
   *  An installed client writes its start at sign-in again for itself;
   *  a failed write is logged and the client starts. */
  async load(): Promise<void> {
    if (app.isPackaged)
      await this.platform
        .renewLoginEntry()
        .catch((e: unknown) =>
          console.log(
            `start at sign-in: the entry was not written again: ${e instanceof Error ? e.message : String(e)}`,
          ),
        );
    try {
      const value: unknown = JSON.parse(await readFile(this.file, 'utf8'));
      if (
        !value ||
        typeof value !== 'object' ||
        !('minimized' in value) ||
        typeof value.minimized !== 'boolean'
      )
        throw new Error(`${this.file} holds no start setting.`);
      this.minimized = value.minimized;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
  }

  /** Whether this start opens no window. */
  hidden(): boolean {
    return this.minimized && this.platform.startedAtLogin();
  }

  /** Both settings; null in a development build. */
  async state(): Promise<LoginState | null> {
    if (!app.isPackaged) return null;
    return { launch: await this.platform.opensAtLogin(), minimized: this.minimized };
  }

  async set(patch: { launch?: unknown; minimized?: unknown }): Promise<LoginState> {
    if (!app.isPackaged) throw new Error('A development build does not open at sign-in.');
    if (patch.launch !== undefined && typeof patch.launch !== 'boolean')
      throw new Error('launch is a boolean');
    if (patch.minimized !== undefined && typeof patch.minimized !== 'boolean')
      throw new Error('minimized is a boolean');
    if (patch.launch !== undefined) await this.platform.setOpensAtLogin(patch.launch);
    if (patch.minimized !== undefined) {
      await writeFile(this.file, `${JSON.stringify({ minimized: patch.minimized }, null, 2)}\n`);
      this.minimized = patch.minimized;
    }
    return { launch: await this.platform.opensAtLogin(), minimized: this.minimized };
  }
}
