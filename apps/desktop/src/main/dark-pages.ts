/**
 * Dark web pages in the person's browser: Chromium's own auto dark mode,
 * on each page of the web partition of the app that is the person's
 * browser, and on no other page. Electron gives no web preference for it,
 * and Chromium's switch for it acts in every page of the process, the
 * shell's and the app views' too. The DevTools protocol sets it on one
 * page and changes it at once, as DevTools' own auto dark mode emulation
 * does, and the page keeps it through its navigations, reloads and a
 * crash of its renderer. A page that has a dark scheme of its own hears
 * that the person prefers dark and draws that scheme; Chromium darkens
 * every other page. A frame from another site runs as a target of its
 * own and is darkened as it attaches; the page does not wait for it,
 * because a page that waits for its debugger holds its workers too. The
 * person turns it on or off; `dark-pages.json` of the client's shared
 * folder keeps the choice, and it is off until the person turns it on.
 */
import { join } from 'node:path';
import type { WebContents } from 'electron';
import { holdDebugger, releaseDebugger } from './page-debugger.ts';
import { readSetting, writeSetting } from './setting-file.ts';

/** Attaches each frame from another site, of the page and of its frames,
 *  as a session of its own. */
const FRAMES = {
  autoAttach: true,
  waitForDebuggerOnStart: false,
  flatten: true,
  filter: [{ type: 'iframe' }],
};

export class DarkPages {
  private on = false;
  /** Each page of an app's web partition, and its app. */
  private readonly pages = new Map<WebContents, string>();
  /** The pages darkened now, each of which holds its debugger session. */
  private readonly dark = new Set<WebContents>();

  constructor(
    private readonly options: {
      sharedDir: string;
      /** Whether an app is the person's browser now. */
      isBrowser: (app: string) => boolean;
    },
  ) {}

  private get file(): string {
    return join(this.options.sharedDir, 'dark-pages.json');
  }

  async start(): Promise<void> {
    this.on = (await readSetting(this.file, 'on')) ?? false;
  }

  /** A page of an app's web partition. */
  attach(app: string, contents: WebContents): void {
    this.pages.set(contents, app);
    contents.once('destroyed', () => {
      this.pages.delete(contents);
      this.dark.delete(contents);
    });
    contents.debugger.on('message', (_event, method, params: { sessionId: string }) => {
      if (method === 'Target.attachedToTarget' && this.dark.has(contents)) {
        this.darken(contents, params.sessionId);
      }
    });
    this.apply(contents, app);
  }

  /** The person's browser changed, or the switch did. */
  applyAll(): void {
    for (const [contents, app] of this.pages) this.apply(contents, app);
  }

  /** Whether dark pages are on, for the person's browser; null for an app
   *  that is not the person's browser. */
  state(app: string): boolean | null {
    return this.options.isBrowser(app) ? this.on : null;
  }

  async set(on: boolean): Promise<void> {
    this.on = on;
    await writeSetting(this.file, 'on', on);
    this.applyAll();
  }

  /** Darkens a page where dark pages act; elsewhere it lets the page's
   *  session go, and the session's end gives the page its own look again.
   *  Input to the page holds the same session, so a page the agent drives
   *  keeps the dark look until that input ends. */
  private apply(contents: WebContents, app: string): void {
    const dark = this.on && this.options.isBrowser(app);
    if (dark === this.dark.has(contents)) return;
    if (dark) {
      holdDebugger(contents);
      this.dark.add(contents);
      this.darken(contents, undefined);
    } else {
      this.dark.delete(contents);
      releaseDebugger(contents);
    }
  }

  /** Darkens the page's own session, or the session of one of its frames. */
  private darken(contents: WebContents, session: string | undefined): void {
    const send = (method: string, params: object) =>
      contents.debugger.sendCommand(method, params, session);
    Promise.all([
      send('Target.setAutoAttach', FRAMES),
      send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value: 'dark' }],
      }),
      send('Emulation.setAutoDarkModeOverride', { enabled: true }),
    ]).catch((e: unknown) => {
      // A frame that goes away, or a session that ends, before its
      // commands arrive takes them with it.
      if (session === undefined && !contents.isDestroyed() && contents.debugger.isAttached()) {
        console.error(`dark pages: ${e instanceof Error ? e.message : String(e)}`);
      }
    });
  }
}
