/**
 * The browser data this client keeps for apps: the storage of each app's
 * views on their origin, its web pages' partition, `persist:web-<app>`,
 * and the passwords those pages saved. It is the app's own data, so it
 * lasts while the platform holds the app, installed or left behind after
 * its removal, and goes once the platform holds neither, as when the
 * person deletes what the app left behind. The client keeps the apps
 * whose views or pages ran here. The window clears a view origin from
 * inside, with `hs-view://view.<app>/forget.html`, because that storage
 * lies in the window's partition, where no session call clears one
 * origin; then this clears the rest and forgets the app.
 */
import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ipcMain, type BrowserWindow } from 'electron';
import { APP_ID_PATTERN } from '@hearthscale/contract';
import type { Daemon } from './daemon.ts';

export class AppStorage {
  /** The apps whose views or web pages ran in this client. */
  private readonly apps: Set<string>;
  private readonly file: string;
  private saving: Promise<void> = Promise.resolve();

  constructor(
    private readonly options: {
      daemon: Daemon;
      window: BrowserWindow;
      /** The client's own data folder, which keeps the apps. */
      dataDir: string;
      /** Clears an app's web partition and its pages' passwords. */
      clearWeb: (app: string) => Promise<void>;
    },
  ) {
    this.file = join(options.dataDir, 'app-storage.json');
    this.apps = new Set(this.read());
    ipcMain.handle('hs:app-storage:apps', (event) =>
      event.sender === options.window.webContents ? [...this.apps] : [],
    );
    ipcMain.handle('hs:app-storage:gone', (event) =>
      event.sender === options.window.webContents ? this.gone() : [],
    );
    ipcMain.handle('hs:app-storage:forget', async (event, app: unknown) => {
      if (event.sender !== options.window.webContents || typeof app !== 'string') return;
      if (!this.apps.has(app)) return;
      await options.clearWeb(app);
      this.apps.delete(app);
      await this.save();
    });
  }

  /** Notes that an app's views or web pages ran here. */
  async remember(app: string): Promise<void> {
    if (this.apps.has(app)) return;
    this.apps.add(app);
    await this.save();
  }

  private read(): string[] {
    try {
      const kept = (JSON.parse(readFileSync(this.file, 'utf8')) as { apps?: unknown }).apps;
      return Array.isArray(kept)
        ? kept.filter((id): id is string => typeof id === 'string' && APP_ID_PATTERN.test(id))
        : [];
    } catch {
      return [];
    }
  }

  /** Writes the apps, one write after the other. */
  private save(): Promise<void> {
    const written = this.saving.then(() =>
      writeFile(this.file, JSON.stringify({ apps: [...this.apps] })),
    );
    this.saving = written.catch(() => undefined);
    return written;
  }

  /** The apps whose views or pages ran here and that the platform holds no
   *  more: not installed, not left behind, not a connector. */
  private async gone(): Promise<string[]> {
    const client = this.options.daemon.windowClient(this.options.window.webContents);
    if (!client || this.apps.size === 0) return [];
    const [apps, leftovers, connectors] = await Promise.all([
      client.apps.list(),
      client.apps.leftovers(),
      client.connectors.list(),
    ]);
    const held = new Set([
      ...apps.map((a) => a.id),
      ...leftovers.map((l) => l.id),
      ...connectors.map((c) => c.config.id),
    ]);
    return [...this.apps].filter((app) => !held.has(app));
  }
}
