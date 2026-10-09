/**
 * The person's browser, as the main process keeps it: the person's pick
 * and the app the window last named as their browser, both in
 * `browser.json` of the client's shared folder. Ad blocking and dark pages
 * act in the pages of that app only.
 */
import { join } from 'node:path';
import type { BrowserPick } from '../shared/browser.ts';
import { readSettings, writeSettings } from './setting-file.ts';

export class BrowserChoice {
  private pickHeld: BrowserPick = null;
  /** The app the window last named as the person's browser. */
  private browser: string | null = null;

  constructor(private readonly options: { sharedDir: string }) {}

  private get file(): string {
    return join(this.options.sharedDir, 'browser.json');
  }

  /** Reads what the shared folder keeps. */
  async start(): Promise<void> {
    const held = ((await readSettings(this.file)) ?? {}) as {
      pick?: BrowserPick;
      app?: string | null;
    };
    this.pickHeld = held.pick ?? null;
    this.browser = held.app ?? null;
  }

  pick(): BrowserPick {
    return this.pickHeld;
  }

  /** Whether an app is the person's browser now. */
  isBrowser(app: string): boolean {
    return app === this.browser;
  }

  private async keep(): Promise<void> {
    await writeSettings(this.file, { pick: this.pickHeld, app: this.browser });
  }

  async setPick(pick: BrowserPick): Promise<void> {
    this.pickHeld = pick;
    await this.keep();
  }

  /** The window names the app that is the person's browser now; answers
   *  whether that changed it. */
  async setBrowser(app: string | null): Promise<boolean> {
    if (app === this.browser) return false;
    this.browser = app;
    await this.keep();
    return true;
  }
}
