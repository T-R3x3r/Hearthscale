/**
 * The person's default app for each kind of file, as the main process
 * keeps it beside the pick of a browser: `file-defaults.json` of the
 * client's shared folder, which maps an extension to an app's id or to the
 * system's own app.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export class FileDefaults {
  private held: Record<string, string> = {};

  constructor(private readonly options: { sharedDir: string }) {}

  private get file(): string {
    return join(this.options.sharedDir, 'file-defaults.json');
  }

  /** Reads what the shared folder keeps. */
  async start(): Promise<void> {
    try {
      this.held = JSON.parse(await readFile(this.file, 'utf8')) as Record<string, string>;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
  }

  all(): Record<string, string> {
    return this.held;
  }

  /** Makes a choice the default for a kind of file; null drops the
   *  kind's default. */
  async set(kind: string, choice: string | null): Promise<void> {
    if (choice === null) delete this.held[kind];
    else this.held[kind] = choice;
    await writeFile(this.file, `${JSON.stringify(this.held, null, 2)}\n`);
  }
}
