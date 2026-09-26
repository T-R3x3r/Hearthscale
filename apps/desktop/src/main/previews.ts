/**
 * The Files tab's previews: `<webview>` guests on their own partition that
 * each show one file through `hs-file:`, a scheme only that partition has,
 * so Chromium's own viewers draw a PDF, a picture or a video. A previewed
 * file is not trusted: the scheme answers only the files the shell named
 * for a guest to come and the files its preview guests show, its answer
 * forbids script
 * and every fetch but its own pictures and media, and the session cancels
 * every request that is not the scheme's or the PDF viewer's own, so
 * nothing leaves the machine.
 */
import { ipcMain, session, type BrowserWindow, type WebContents } from 'electron';
import { PREVIEW_PARTITION } from '../shared/preview.ts';
import type { Daemon } from './daemon.ts';

/** Chromium's built-in PDF viewer, an extension the preview loads, and
 *  the browser's own resources it runs on. */
const PDF_VIEWER = 'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/';
const BROWSER_RESOURCES = 'chrome://resources/';

const POLICY =
  "default-src 'none'; img-src hs-file: data:; media-src hs-file:; style-src 'unsafe-inline' hs-file:";

/** The answer headers that travel from the daemon to the preview. */
const PASSED = ['content-type', 'content-length', 'content-range', 'accept-ranges'];

interface Shown {
  url: string;
  app: string;
  path: string;
}

export function registerPreviews(win: BrowserWindow, daemon: Daemon) {
  const previewSession = session.fromPartition(PREVIEW_PARTITION);
  /** The files the shell named, by address, until a guest loads each. */
  const offered = new Map<string, Shown>();
  /** The files of the guests admitted and not yet attached, in the order
   *  they were admitted, which is the order they attach in. */
  const admitted: Shown[] = [];
  /** The file each preview guest shows, for as long as the guest lives. */
  const showing = new Map<WebContents, Shown>();
  const bare = (url: string) => url.split('#')[0]!.split('?')[0]!;
  const served = (url: string) => {
    const address = bare(url);
    const named = offered.get(address) ?? admitted.find((shown) => shown.url === address);
    if (named) return named;
    for (const shown of showing.values()) if (shown.url === address) return shown;
    return null;
  };

  // The shell names a file its Files tab previews, for its window's app,
  // and learns the address the preview loads.
  ipcMain.handle('hs:preview', (event, app: unknown, path: unknown) => {
    if (event.sender !== win.webContents || typeof app !== 'string' || typeof path !== 'string') {
      return null;
    }
    const url = `hs-file://${app}/${encodeURIComponent(path)}`;
    offered.set(url, { url, app, path });
    return url;
  });

  previewSession.protocol.handle('hs-file', async (request) => {
    const shown = served(request.url);
    if (!shown) return new Response(null, { status: 404 });
    const answer = await daemon.fileResponse(shown.path, shown.app, request.headers.get('range'));
    const headers = new Headers({ 'content-security-policy': POLICY });
    for (const name of PASSED) {
      const value = answer.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(answer.body, { status: answer.status, headers });
  });

  previewSession.webRequest.onBeforeRequest((details, callback) => {
    const url = details.url;
    const local =
      url.startsWith('hs-file:') ||
      url.startsWith(PDF_VIEWER) ||
      url.startsWith(BROWSER_RESOURCES) ||
      url.startsWith('data:') ||
      url.startsWith('blob:');
    if (!local) console.log(`preview: refused ${url.slice(0, 200)}`);
    callback({ cancel: !local });
  });

  return {
    session: previewSession,
    /** Whether a guest's address is a file the shell named; an admitted
     *  guest holds that file once it attaches. */
    admit(src: string): boolean {
      const shown = offered.get(bare(src));
      if (!shown) return false;
      offered.delete(shown.url);
      admitted.push(shown);
      return true;
    },
    /** A preview guest attached: it keeps its file until it is gone. */
    attach(contents: WebContents): void {
      const shown = admitted.shift();
      if (!shown) return;
      showing.set(contents, shown);
      contents.once('destroyed', () => showing.delete(contents));
    },
  };
}
