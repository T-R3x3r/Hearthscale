/**
 * The person's default app for each kind of file, as the main process
 * keeps it beside the pick of a browser: `file-defaults.json` of the
 * client's shared folder, which maps an extension to an app's id or to the
 * system's own app.
 */
import { join } from 'node:path';
import { readSettings, writeSettings } from './setting-file.ts';

export class FileDefaults {
  private held: Record<string, string> = {};

  constructor(private readonly options: { sharedDir: string }) {}

  private get file(): string {
    return join(this.options.sharedDir, 'file-defaults.json');
  }

  /** Reads what the shared folder keeps. */
  async start(): Promise<void> {
    this.held = ((await readSettings(this.file)) ?? {}) as Record<string, string>;
  }

  all(): Record<string, string> {
    return this.held;
  }

  /** Makes a choice the default for a kind of file; null drops the
   *  kind's default. */
  async set(kind: string, choice: string | null): Promise<void> {
    if (choice === null) delete this.held[kind];
    else this.held[kind] = choice;
    await writeSettings(this.file, this.held);
  }
}
