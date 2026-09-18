/**
 * Electron main process: the client's window host, and the platform's
 * supervisor. It attaches to a running `hearthp` through the discovery
 * file, otherwise starts the platform in-process; the renderer reaches the
 * session API with the keychain token, handed over IPC — never on the
 * command line, never in the bundle.
 */
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync, realpathSync, watch, watchFile, type FSWatcher } from 'node:fs';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  BrowserWindow,
  Menu,
  Tray,
  app,
  dialog,
  ipcMain,
  nativeImage,
  nativeTheme,
  screen,
  session,
  shell,
  webContents,
} from 'electron';
import { isImagePath } from '../shared/imageKinds.ts';
import { BUILT_IN, GLASS, themeColor } from '../shared/palette.ts';
import { readAppearance } from '../shared/preference.ts';
import { readTheme } from '../shared/theme.ts';
import { installTheme, type ThemeInstall } from './theme-install.ts';
import { readWornAppearance } from '../shared/worn-appearance.ts';
import { PLATFORM_API, type PlatformHello } from '@hearthscale/contract';
import {
  KeychainSecretStore,
  platformDataRoot,
  readDiscovery,
  startPlatform,
  type CloseOptions,
  type CloseResult,
} from '@hearthscale/platform';
import { loadPlatform } from './platform/platform.ts';
import { RealmManager } from './realms.ts';
import { ServerApp } from './server-app.ts';
import { startUpdates } from './updates.ts';

/** The installed tree's `resources` folder — host entries, the design
 *  system's build, the bundled apps, the colourways, the fonts, the icons
 *  and the inference programs. A development run reads the same layout
 *  from `apps/desktop/resources`, which `tools/release/stage-resources.mjs`
 *  fills, so one set of paths serves both. */
const RESOURCES = app.isPackaged
  ? process.resourcesPath
  : join(import.meta.dirname, '..', '..', 'resources');

/** One of the two entries the platform runs outside its own process, with
 *  any link resolved: the development tree links `host` into the platform
 *  package, and Node's permission model refuses a forked host a path that
 *  goes through a link. */
function hostEntry(name: string): string {
  return realpathSync(join(RESOURCES, 'host', name));
}

interface PlatformConnection {
  url: string;
  token: string;
  /** The platform's Node children when this process owns it; attaching
   *  sees none. */
  childPids(): { pid: number; label: string }[];
  /** Drains and stops the platform when this process owns it; attaching
   *  owns nothing. */
  close(options?: CloseOptions): Promise<CloseResult>;
}

/** Attaches to a live daemon or starts one. A daemon found through the
 *  discovery file is verified by `instanceId` before its port is trusted,
 *  so a stale file naming a port another process now owns fails with a
 *  named error instead of connecting. */
async function connectPlatform(): Promise<PlatformConnection> {
  const dataRoot = platformDataRoot();
  const secrets = new KeychainSecretStore(dataRoot);
  const discovery = await readDiscovery(dataRoot);
  if (discovery) {
    const url = `http://127.0.0.1:${discovery.port}`;
    try {
      const hello = (await (await fetch(`${url}/hello`)).json()) as PlatformHello;
      if (hello.instanceId === discovery.instanceId && hello.api === PLATFORM_API) {
        const token = await secrets.get('token');
        // A daemon this process did not start keeps serving after it: an
        // attached client has nothing of its own to drain.
        if (token) {
          return {
            url,
            token,
            childPids: () => [],
            close: async () => ({ drained: true, stillRunning: 0 }),
          };
        }
      }
    } catch {
      // The port answered nothing; the file is stale and a start decides.
    }
  }
  const platform = await startPlatform({
    secrets,
    // Both host entries stay outside the archive: an app host is forked
    // with read permission on its own entry alone, and the worker's own
    // require resolves `@number0/iroh` from the tree beside it.
    appHostPath: hostEntry('app-host.cjs'),
    codexBridgePath: hostEntry('codex-bridge.cjs'),
    irohWorkerPath: hostEntry('iroh-endpoint.cjs'),
    bundledDir: join(RESOURCES, 'bundled'),
    uiDir: join(RESOURCES, 'ui'),
    dev: Boolean(process.env.ELECTRON_RENDERER_URL),
    // The remote listener binds once the client half — pair-by-ticket and
    // the loopback proxy — lands; a bound listener with no surface to
    // drive it only adds a relay handshake to every launch.
    iroh: false,
  });
  return {
    url: `http://127.0.0.1:${platform.port}`,
    token: platform.token,
    childPids: platform.childPids,
    close: platform.close,
  };
}

/** Working-set bytes of the given pids, read from one `tasklist` call. */
async function workingSets(pids: Set<number>): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  if (process.platform !== 'win32' || pids.size === 0) return out;
  const { stdout } = await promisify(execFile)('tasklist', ['/NH', '/FO', 'CSV']);
  for (const line of stdout.split(/\r?\n/)) {
    const cells = line.split('","').map((c) => c.replace(/^"|"$/g, ''));
    const pid = Number(cells[1]);
    if (!pids.has(pid)) continue;
    out.set(pid, Number((cells[4] ?? '').replace(/[^\d]/g, '')) * 1024);
  }
  return out;
}

/**
 * A shallow watch on one directory, or null when there is none to watch.
 * The watcher closes itself once the directory is gone: Windows repeats the
 * removal event without end, and a watcher left open would report the same
 * removal forever.
 */
function watchFolder(dir: string, changed: () => void): FSWatcher | null {
  let watcher: FSWatcher;
  try {
    watcher = watch(dir, () => {
      if (!existsSync(dir)) watcher.close();
      changed();
    });
  } catch {
    return null;
  }
  return watcher;
}

/** No plate under the system's buttons, so the grab bar's glass carries
 *  straight through them. */
const TRANSPARENT = '#00000000';

/** The grab bar's height, which the overlay matches. */
const CAPTION_HEIGHT = 42;

/** On Windows the overlay paints no symbols either: the page draws them,
 *  which is the only way one button can answer the pointer on its own.
 *  What stays the system's there is what matters — the hit testing Snap
 *  Layouts reads, the hover plates, and the clicks. Elsewhere the system
 *  draws its own, in the caption ink. */
function captionOverlay(symbol: string) {
  return {
    color: TRANSPARENT,
    symbolColor: process.platform === 'win32' ? TRANSPARENT : symbol,
    height: CAPTION_HEIGHT,
  };
}

async function start(): Promise<void> {
  const platform = await loadPlatform();
  const dataDir = platform.dataDir();

  // The client's own files (appearance, community themes) stay under the
  // client data directory; the platform owns its own data root.
  const sharedDir = join(dataDir, '..', 'shared');
  // The themes folder exists before anything watches it or offers to open
  // it, on a profile where nobody has yet made a theme.
  const themesDir = join(sharedDir, 'themes');
  await mkdir(dataDir, { recursive: true });
  await mkdir(themesDir, { recursive: true });

  let conn: PlatformConnection;
  try {
    conn = await connectPlatform();
  } catch (e) {
    dialog.showErrorBox(
      'Hearthscale',
      `The Hearthscale platform could not start.\n\n${e instanceof Error ? e.message : String(e)}`,
    );
    app.quit();
    return;
  }
  console.log(`session server on ${conn.url}`);

  // The renderer asks for the connection over IPC: the token never rides
  // the command line, where any code in the renderer could read it from
  // process.argv.
  ipcMain.on('hs:conn', (event) => {
    event.returnValue = { url: conn.url, token: conn.token };
  });

  // Electron ends a process whose last window closed unless something
  // listens; the tray's Quit is what stops this one.
  app.on('window-all-closed', () => {});

  // The engine is the Server app's to hold, on every machine. Tauri's
  // bundler names its output per platform: an executable on Windows and
  // Linux, and on macOS an application bundle whose executable inside keeps
  // the crate's name.
  const serverProgram =
    process.platform === 'win32'
      ? 'Hearthscale Server.exe'
      : process.platform === 'darwin'
        ? join('Hearthscale Server.app', 'Contents', 'MacOS', 'hearthscale-server')
        : 'hearthscale-server';
  const serverApp = new ServerApp(join(RESOURCES, 'inference', serverProgram));
  await serverApp.start();
  ipcMain.handle('hs:server:status', () => serverApp.status());
  ipcMain.handle('hs:server:retry', () => serverApp.retry());
  ipcMain.on('hs:server:show', () => serverApp.show());

  // The preload script re-reads appearance from these paths. They travel as
  // environment variables because Windows re-parses a child's command line,
  // which mangles argv entries containing spaces.
  process.env.HEARTHSCALE_DATA_DIR = dataDir;
  process.env.HEARTHSCALE_SHARED_DIR = sharedDir;
  // The colourways and fonts that ship with the app, beside the user's own.
  const bundledThemes = join(RESOURCES, 'themes');
  process.env.HEARTHSCALE_BUNDLED_THEMES_DIR = bundledThemes;
  process.env.HEARTHSCALE_BUNDLED_FONTS_DIR = join(RESOURCES, 'fonts');

  // The window paints its background before the renderer resolves the
  // palette; matching it here is what keeps the first frame from flashing
  // the wrong scheme. The selected colourway's palette for the scheme in
  // effect colours the frame and the caption-button overlay.
  const frameColors = () => {
    const appearance = readAppearance(sharedDir);
    const scheme: 'dark' | 'light' =
      appearance.scheme === 'system'
        ? nativeTheme.shouldUseDarkColors
          ? 'dark'
          : 'light'
        : appearance.scheme;
    const folder = appearance[scheme];
    const colourway = folder ? readTheme([themesDir, bundledThemes], folder) : null;
    const css = colourway && colourway.problems.length === 0 ? colourway[scheme] : null;
    return {
      bg: (css && themeColor(css, 'bg')) ?? BUILT_IN[scheme].bg,
      symbol: (css && themeColor(css, 'capt')) ?? BUILT_IN[scheme].capt,
      source: appearance.scheme,
      scheme,
    };
  };
  const { bg, symbol, source } = frameColors();
  // Chromium shades the hover plates from its own colour provider, so its
  // theme has to agree with the colourway or a plate lands invisible.
  nativeTheme.themeSource = source;

  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 860,
    minHeight: 560,
    backgroundColor: bg,
    icon: join(RESOURCES, 'icon.png'),
    // No OS title bar. Windows and Linux get the system's caption buttons
    // as an overlay on the right of the grab bar; macOS keeps its traffic
    // lights on the left, which cannot be restyled, only placed — centered
    // here in the bar's 42px.
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin'
      ? { trafficLightPosition: { x: 13, y: 15 } }
      : { titleBarOverlay: captionOverlay(symbol) }),
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.mjs'),
      // The right panel's browser view renders through <webview>.
      webviewTag: true,
      // ESM preloads need the sandbox off; context isolation stays on and
      // is the boundary that matters.
      sandbox: false,
    },
  });
  // The shell window never navigates away: a link belongs in the panel
  // browser, never by replacing the whole app. A stray top-level
  // navigation (a bare anchor, a form post) is refused, and window.open is
  // denied; only the dev server or the built index the shell loads may be
  // the top document.
  win.webContents.on('will-navigate', (event, url) => {
    const dev = process.env.ELECTRON_RENDERER_URL;
    const allowed = dev ? url.startsWith(dev) : url.startsWith('file://');
    if (!allowed) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const realms = new RealmManager(win, { url: conn.url, token: conn.token }, () => {
    const prefs = readAppearance(sharedDir);
    const worn = readWornAppearance(
      prefs,
      [themesDir, bundledThemes],
      [join(sharedDir, 'icons')],
      [join(sharedDir, 'fonts'), join(RESOURCES, 'fonts')],
    );
    const scheme = frameColors().scheme;
    return {
      scheme,
      css: worn.theme?.css ?? '',
      colourway: worn[scheme] ?? '',
      font: worn.font,
      glass: (prefs.glass - GLASS.default) / (GLASS.max - GLASS.default),
      chatSize: prefs.chatSize,
      zoom: prefs.uiSize / 100,
    };
  });

  // The default application menu was invisible under the hidden title bar
  // but still alive — accelerators registered, structures resident. The
  // shell owns every shortcut, so no menu exists at all.
  Menu.setApplicationMenu(null);
  win.setMenuBarVisibility(false);

  // The Files view's "open with the system app" action. shell.openPath
  // resolves to an empty string on success, an error message otherwise.
  ipcMain.handle('hs:open-path', (_event, path: string) => shell.openPath(path));
  // A theme from the Marketplace lands in the user's own themes folder,
  // which the watcher below then lists.
  ipcMain.handle('hs:theme-install', (_event, entry: ThemeInstall) =>
    installTheme(themesDir, entry),
  );

  // The composer's pickers: files to ride with a message, or one folder to
  // offer the app as a root. An empty list is a cancelled dialog.
  ipcMain.handle('hs:pick', async (_event, kind: 'files' | 'folder') => {
    const result = await dialog.showOpenDialog(win, {
      properties: kind === 'files' ? ['openFile', 'multiSelections'] : ['openDirectory'],
    });
    return result.canceled ? [] : result.filePaths;
  });

  // The icon the machine itself shows for a thing, so a PDF or an archive
  // in this app looks like the one in the file manager.
  //
  // Three answers, because they answer different questions. For a file the
  // association is what matters, and getFileIcon reads it from the
  // extension alone without touching the disk. It cannot answer for a
  // folder at all — a folder has no extension, and what comes back is
  // whatever that empty lookup lands on. The shell's own image for the
  // item does answer, and honours the marks a desktop puts on its special
  // folders. A picture asked for as a thumbnail is drawn as itself, the
  // shell's own image of the file at 512 px — the size the transcript
  // reads it at, and the one every smaller place scales down from: only
  // Windows and macOS have that service, and where it answers nothing —
  // an empty or unreadable file, a format with no provider — the
  // association stands.
  //
  // The shell answers for a folder only when it has an image for that one
  // in hand, and comes back empty for plenty of ordinary folders, so a
  // listing asks separately for the face those wear. It is the app's own
  // data folder's: nothing marks that one, so what comes back for it is
  // what the machine draws for a folder with nothing to say about itself.
  const folderImage = async (path: string) => {
    const image = await nativeImage
      .createThumbnailFromPath(path, { width: 32, height: 32 })
      .catch(() => null);
    return image && !image.isEmpty() ? image.toDataURL() : null;
  };
  let plainFolder: string | null = null;
  ipcMain.handle('hs:folder-icon', async () => (plainFolder ??= await folderImage(dataDir)));
  const canThumbnail = process.platform === 'darwin' || process.platform === 'win32';
  ipcMain.handle(
    'hs:file-icon',
    async (_event, path: string, isDir: boolean, thumbnail: boolean) => {
      if (isDir) return folderImage(path);
      if (thumbnail && canThumbnail && isImagePath(path)) {
        const image = await nativeImage
          .createThumbnailFromPath(path, { width: 512, height: 512 })
          .catch(() => null);
        if (image && !image.isEmpty()) return image.toDataURL();
      }
      const icon = await app.getFileIcon(path, { size: 'normal' });
      return icon.isEmpty() ? null : icon.toDataURL();
    },
  );

  // The panel's browser hands a page to the machine's own browser. Only
  // the web schemes travel, so a page cannot aim the shell at a file or a
  // protocol handler.
  ipcMain.handle('hs:open-external', (_event, url: string) => {
    if (!/^https?:\/\//i.test(url)) return;
    return shell.openExternal(url);
  });

  // The origin gate's measurement (§7.11): whether the one persistent
  // profile carries an `httpOnly` cookie for the origin. A page's own
  // script cannot set one, so the cookie came from the server and the read
  // travels with whatever the profile is to that site. Consent banners,
  // analytics ids and A/B buckets are script-set and do not count.
  ipcMain.handle('hs:browser-authenticated', async (_event, origin: string) => {
    if (!/^https?:\/\//i.test(origin)) return false;
    const cookies = await session.defaultSession.cookies.get({ url: origin });
    return cookies.some((c) => c.httpOnly);
  });

  // A driven tab's screenshot, captured by the process that owns the
  // guest; an unfocused or occluded webview still paints here.
  ipcMain.handle('hs:browser-capture', async (_event, webContentsId: number) => {
    const contents = webContents.fromId(Number(webContentsId));
    if (!contents) return null;
    const image = await contents.capturePage();
    return image.toPNG().toString('base64');
  });

  // The headless half of the driven browser (§7.11): a hidden window per
  // session on the one persistent profile, for a `headless` open or a
  // session the user is not viewing. A hidden `BrowserWindow` loads and
  // runs script reliably where an offscreen `<webview>` guest does not,
  // and shares the default session's cookies with the visible tabs. Only a
  // navigate creates one; five idle minutes destroy it, and a command on a
  // destroyed one fails by name rather than answering from a blank page.
  const HEADLESS_IDLE_MS = 300_000;
  const headlessWindows = new Map<string, BrowserWindow>();
  const headlessTimers = new Map<string, NodeJS.Timeout>();
  const destroyHeadless = (sessionId: string) => {
    const timer = headlessTimers.get(sessionId);
    if (timer) clearTimeout(timer);
    headlessTimers.delete(sessionId);
    const win = headlessWindows.get(sessionId);
    if (win && !win.isDestroyed()) win.destroy();
    headlessWindows.delete(sessionId);
  };
  const touchHeadless = (sessionId: string) => {
    const timer = headlessTimers.get(sessionId);
    if (timer) clearTimeout(timer);
    headlessTimers.set(
      sessionId,
      setTimeout(() => destroyHeadless(sessionId), HEADLESS_IDLE_MS),
    );
  };
  const liveHeadless = (sessionId: string): BrowserWindow | null => {
    const win = headlessWindows.get(sessionId);
    return win && !win.isDestroyed() ? win : null;
  };
  const headlessInfo = (win: BrowserWindow) => ({
    url: win.webContents.getURL(),
    title: win.webContents.getTitle(),
    wcId: win.webContents.id,
  });
  // The page runs at full speed only while a command is in flight.
  const unthrottled = async <T>(win: BrowserWindow, run: () => Promise<T>): Promise<T> => {
    win.webContents.setBackgroundThrottling(false);
    try {
      return await run();
    } finally {
      if (!win.isDestroyed()) win.webContents.setBackgroundThrottling(true);
    }
  };
  ipcMain.handle('hs:hb:navigate', async (_event, sessionId: string, url: string) => {
    const id = String(sessionId);
    let win = liveHeadless(id);
    if (!win) {
      win = new BrowserWindow({
        show: false,
        width: 1280,
        height: 800,
        webPreferences: { session: session.defaultSession },
      });
      headlessWindows.set(id, win);
    }
    touchHeadless(id);
    await unthrottled(win, () =>
      win.loadURL(String(url)).catch(() => {
        // A redirect chain aborts the first load; the info below reports
        // wherever the page settled.
      }),
    );
    return headlessInfo(win);
  });
  ipcMain.handle('hs:hb:exec', async (_event, sessionId: string, code: string) => {
    const id = String(sessionId);
    const win = liveHeadless(id);
    if (!win) throw new Error('this browse session was closed; navigate again');
    touchHeadless(id);
    const result = await unthrottled(win, () =>
      win.webContents.executeJavaScript(String(code), true),
    );
    return { result, ...headlessInfo(win) };
  });
  ipcMain.handle('hs:hb:close', (_event, sessionId: string) => destroyHeadless(String(sessionId)));

  // The one elevated step (§9): provisions the sandbox account and the
  // network fence behind a single UAC prompt. Dismissal is a choice the
  // settings page reports, not an error.
  ipcMain.handle('hs:sandbox-setup', async () => {
    const { setupWindowsSandbox } = await import('@hearthscale/platform');
    try {
      return await setupWindowsSandbox();
    } catch (e) {
      return { cancelled: false, status: e instanceof Error ? e.message : String(e) };
    }
  });

  // The surface's half of the connector OAuth relay (§8): this process
  // owns the loopback listener and the browser; the daemon owns
  // discovery, the verifier and the redemption.
  ipcMain.handle('hs:connector-login', async (_event, id: string) => {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(String(id))) return { error: 'bad connector id' };
    const { createServer } = await import('node:http');
    const listener = createServer();
    const port = await new Promise<number>((resolvePort) => {
      listener.listen(0, '127.0.0.1', () => {
        resolvePort((listener.address() as { port: number }).port);
      });
    });
    const redirectUri = `http://127.0.0.1:${port}/callback`;
    try {
      const started = await fetch(`${conn.url}/connector/${id}/login`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${conn.token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ redirectUri }),
      });
      const body = (await started.json()) as {
        loginId?: string;
        authorizationUrl?: string;
        error?: string;
      };
      if (!started.ok || !body.loginId || !body.authorizationUrl) {
        return { error: body.error ?? `login answered ${started.status}` };
      }
      const callback = await new Promise<{ code?: string; state?: string; iss?: string } | null>(
        (resolveCallback) => {
          const deadline = setTimeout(() => resolveCallback(null), 10 * 60_000);
          listener.on('request', (req, resp) => {
            const url = new URL(req.url ?? '/', redirectUri);
            resp.end('Signed in. You can return to Hearthscale.');
            clearTimeout(deadline);
            resolveCallback({
              code: url.searchParams.get('code') ?? undefined,
              state: url.searchParams.get('state') ?? undefined,
              iss: url.searchParams.get('iss') ?? undefined,
            });
          });
          void shell.openExternal(body.authorizationUrl!);
        },
      );
      if (!callback) return { error: 'the browser never came back' };
      const finished = await fetch(`${conn.url}/connector/login/${body.loginId}/callback`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${conn.token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(callback),
      });
      const outcome = (await finished.json()) as { connector?: string; error?: string };
      return finished.ok ? { connector: outcome.connector } : { error: outcome.error };
    } finally {
      listener.close();
    }
  });

  // The page draws the caption symbols but never sees the pointer on them:
  // the system's buttons take those events. So the page says where its own
  // half of the bar ends and when the pointer has reached the bar, and the
  // cursor is read from here for as long as it stays — nothing polls while
  // the pointer is anywhere else.
  if (process.platform === 'win32') {
    const WM_NCMOUSEMOVE = 0x00a0;
    const CAPTION_BUTTONS = 3;
    let captionArea = 0;
    let hovered = -1;
    let poll: ReturnType<typeof setInterval> | null = null;
    const setHovered = (next: number) => {
      if (next === hovered) return;
      hovered = next;
      win.webContents.send('hs:caption-hover', next);
    };
    const stop = () => {
      if (poll) clearInterval(poll);
      poll = null;
      setHovered(-1);
    };
    // Watching costs a cursor read every 60ms, so it gives up once the
    // pointer has spent this long away from the bar. Any move over the
    // page sets it going again, which is warning enough: the pointer
    // cannot reach the buttons without passing through.
    const WATCH_IDLE = 2000;
    let approached = 0;
    const read = () => {
      const bounds = win.getContentBounds();
      const cursor = screen.getCursorScreenPoint();
      const x = cursor.x - bounds.x;
      const y = cursor.y - bounds.y;
      if (y < 0 || y >= CAPTION_HEIGHT || x < captionArea || x >= bounds.width) {
        setHovered(-1);
        if (Date.now() - approached > WATCH_IDLE) stop();
        return;
      }
      approached = Date.now();
      const button = (bounds.width - captionArea) / CAPTION_BUTTONS;
      setHovered(Math.min(CAPTION_BUTTONS - 1, Math.floor((x - captionArea) / button)));
    };
    const watch = () => {
      if (!captionArea) return;
      approached = Date.now();
      if (!poll) poll = setInterval(read, 60);
      read();
    };
    ipcMain.on('hs:caption-area', (_event, width: number) => {
      captionArea = width;
    });
    ipcMain.on('hs:caption-near', watch);
    win.hookWindowMessage(WM_NCMOUSEMOVE, watch);
    win.on('blur', stop);
    win.on('close', stop);

    // Which of the two middle symbols the page draws. It asks on mount,
    // because a reload starts it over knowing nothing, and is told after.
    ipcMain.handle('hs:maximized', () => win.isMaximized());
    const sendMaximized = () => win.webContents.send('hs:maximized-changed', win.isMaximized());
    win.on('maximize', sendMaximized);
    win.on('unmaximize', sendMaximized);
  }

  // A page inside the panel takes the pointer's own events, so a side
  // button pressed over one reaches neither the document nor the window's
  // `app-command`, and the page does not walk its own history either. The
  // guest's input stream is the one place it surfaces, where the buttons
  // are named rather than numbered — a name the declared button union does
  // not carry. Only a visible tab can be under the pointer, so the way to
  // go is all that travels; the page picks whose history moves.
  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() !== 'webview') return;
    contents.on('input-event', (_event, input) => {
      if (input.type !== 'mouseDown') return;
      const { button } = input as { button?: string };
      if (button === 'back' || button === 'forward') win.webContents.send('hs:panel-step', button);
    });
  });

  // The window's backing color is main-process state: an appearance change
  // applies to the renderer by reload, but the first frame after a resize
  // paints this color. The OS scheme flipping under `system` arrives as a
  // nativeTheme event; a settings change as a write to an appearance file.
  const recolorFrame = () => {
    const next = frameColors();
    if (nativeTheme.themeSource !== next.source) nativeTheme.themeSource = next.source;
    win.setBackgroundColor(next.bg);
    // Where the system draws the symbols, they follow the colourway too.
    if (process.platform === 'linux') win.setTitleBarOverlay(captionOverlay(next.symbol));
    realms.applyAppearance();
  };
  nativeTheme.on('updated', recolorFrame);

  // Two shallow watchers: the themes folder sees a theme arrive or leave,
  // and the worn theme's own folder sees its files edited, which is theme
  // hot reload for whoever is writing one. Neither is recursive: a change
  // inside a theme's icons/ or fonts/ is read when it is next selected.
  let wornWatcher: FSWatcher | null = null;
  const watchWorn = () => {
    const folder = readAppearance(sharedDir).theme;
    wornWatcher?.close();
    wornWatcher = folder ? watchFolder(join(themesDir, folder), themesChanged) : null;
  };
  // One report per 100 ms of change, and the next report is never pushed
  // further away by the change after it.
  let bounce: NodeJS.Timeout | undefined;
  function themesChanged(): void {
    if (bounce) return;
    bounce = setTimeout(() => {
      bounce = undefined;
      recolorFrame();
      watchWorn();
      win.webContents.send('hs:themes');
    }, 100);
  }
  watchFolder(themesDir, themesChanged);
  watchWorn();

  // The settings surface says so the moment it writes; the watcher still
  // covers a change made by another surface on the machine.
  const appearanceChanged = () => {
    recolorFrame();
    watchWorn();
  };
  ipcMain.on('hs:appearance', appearanceChanged);
  watchFile(join(sharedDir, 'appearance.json'), { interval: 500 }, appearanceChanged);

  // The one shutdown path, and the only one: the platform drains first, so
  // a running turn finishes and persists, and the engine is asked to stop
  // before anything is killed. The tray's Quit, a signal, the update's
  // install and any other request to end this process all arrive here, and
  // differ only in what `after` does once everything is down.
  let quitting = false;
  const shutdown = async (options: {
    onDraining?: (running: number) => void;
    after: () => void;
  }): Promise<void> => {
    if (quitting) return;
    quitting = true;
    // A failure inside the platform's close is logged and the process still
    // ends: a quit that stops half-way leaves a window nothing can reopen.
    try {
      const { drained, stillRunning } = await conn.close({
        drainMs: 30_000,
        onDraining: (running) => {
          console.log(`shutdown: draining, ${running} turn(s) running`);
          options.onDraining?.(running);
        },
      });
      console.log(
        drained
          ? 'shutdown: every running turn finished'
          : `shutdown: the drain bound cut ${stillRunning} running turn(s)`,
      );
    } catch (e) {
      console.error('shutdown: the platform did not close cleanly', e);
    }
    await serverApp.stop();
    for (const sessionId of [...headlessWindows.keys()]) destroyHeadless(sessionId);
    tray.destroy();
    win.destroy();
    options.after();
  };
  const quit = (): Promise<void> => shutdown({ after: () => app.exit(0) });

  // Electron decodes an ICO on Windows alone; the other platforms read the
  // PNG and its 2x companion.
  const tray = new Tray(
    nativeImage.createFromPath(
      join(RESOURCES, process.platform === 'win32' ? 'tray.ico' : 'tray.png'),
    ),
  );
  tray.setToolTip('Hearthscale');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: 'Open Hearthscale',
        click: () => {
          win.show();
          win.focus();
        },
      },
      { label: 'Quit Hearthscale', click: () => void quit() },
    ]),
  );
  app.on('second-instance', (_event, argv) => {
    win.show();
    win.focus();
    const url = linkIn(argv);
    if (url) openLink(url);
  });
  app.on('open-url', (event, url) => {
    event.preventDefault();
    openLink(url);
  });
  // A `hearthscale://` link reaches the shell once it listens; one that
  // arrived first waits for that.
  let pendingLink = linkIn(process.argv);
  let shellListens = false;
  const openLink = (url: string) => {
    win.show();
    win.focus();
    if (shellListens) win.webContents.send('hs:open-url', url);
    else pendingLink = url;
  };
  ipcMain.on('hs:open-url-ready', () => {
    shellListens = true;
    if (pendingLink) win.webContents.send('hs:open-url', pendingLink);
    pendingLink = null;
  });
  if (app.isPackaged) app.setAsDefaultProtocolClient(SCHEME);

  // Closing the window never stops serving: the platform, the app hosts and
  // the schedules keep running, and the tray is how the window comes back.
  win.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    win.hide();
  });
  app.on('before-quit', (event) => {
    if (quitting) return;
    event.preventDefault();
    void quit();
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => void quit());

  await startUpdates({
    window: win,
    sharedDir,
    running: async () => {
      const hello = (await (await fetch(`${conn.url}/hello`)).json()) as PlatformHello;
      return hello.running?.length ?? 0;
    },
    shutdown,
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    await win.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    await win.loadFile(join(import.meta.dirname, '../renderer/index.html'));
  }

  // Headless verification hook: capture the window to the given PNG every
  // few seconds and print the API token, so a build can be checked and
  // driven without eyes on the screen. Dev-run only, off unless set.
  if (process.env.HEARTHSCALE_SHOT) {
    console.log(`verification token: ${conn.token}`);
    win.webContents.on('console-message', (event) => {
      console.log(`[renderer:${event.level}] ${event.message}`);
    });
    // A guest paints outside the window capture, so each realm lands in
    // its own file beside the window shot.
    setInterval(async () => {
      const image = await win.capturePage();
      await writeFile(process.env.HEARTHSCALE_SHOT!, image.toPNG());
      for (const [appId, shot] of await realms.captureAll()) {
        await writeFile(`${process.env.HEARTHSCALE_SHOT!}.${appId}.png`, shot.toPNG());
      }
    }, 2500);
  }

  // The memory sampler: one JSON line every two seconds to the platform
  // data root, every Electron process with the surface it renders, and the
  // platform's Node children, which Electron's own metrics cannot see.
  // Off unless set; nothing polls without it.
  if (process.env.HEARTHSCALE_METRICS) {
    const file = join(platformDataRoot(), 'metrics.jsonl');
    const host = (url: string) => {
      try {
        return new URL(url).host;
      } catch {
        return '';
      }
    };
    const label = (wc: Electron.WebContents): string => {
      if (wc === win.webContents) return 'shell';
      const appId = realms.appOf(wc.id);
      if (appId) return `realm:${appId}`;
      for (const [sessionId, hidden] of headlessWindows) {
        if (hidden.webContents === wc) return `headless:${sessionId}`;
      }
      return `${wc.getType()}:${host(wc.getURL())}`;
    };
    setInterval(async () => {
      const labels = new Map<number, string>();
      for (const wc of webContents.getAllWebContents()) {
        if (!wc.isDestroyed()) labels.set(wc.getOSProcessId(), label(wc));
      }
      const procs = app.getAppMetrics().map((m) => ({
        pid: m.pid,
        type: m.type,
        label: labels.get(m.pid) ?? '',
        wsBytes: m.memory.workingSetSize * 1024,
        peakBytes: m.memory.peakWorkingSetSize * 1024,
        cpu: m.cpu.percentCPUUsage,
      }));
      const children = conn.childPids();
      const sets = await workingSets(new Set(children.map((c) => c.pid)));
      const forks = children.map((c) => ({ ...c, wsBytes: sets.get(c.pid) ?? 0 }));
      await appendFile(file, `${JSON.stringify({ t: new Date().toISOString(), procs, forks })}\n`);
    }, 2000);
  }

  // Second half of the verification hook: a watched script file whose
  // content runs in the renderer on every change, so the real UI can be
  // driven — typed into, clicked — without eyes or hands on the machine.
  if (process.env.HEARTHSCALE_DRIVE) {
    const drive = process.env.HEARTHSCALE_DRIVE;
    let last = '';
    watchFile(drive, { interval: 300 }, async () => {
      const script = await readFile(drive, 'utf8').catch(() => '');
      if (!script || script === last) return;
      last = script;
      try {
        await win.webContents.executeJavaScript(script, true);
      } catch (e) {
        console.log(`[drive] ${e instanceof Error ? e.message : e}`);
      }
    });
  }
}

/** The scheme other programs open the client through. */
const SCHEME = 'hearthscale';

/** The `hearthscale://` address among a launch's arguments, if any. */
function linkIn(argv: string[]): string | null {
  return argv.find((arg) => arg.startsWith(`${SCHEME}://`)) ?? null;
}

// One client per user: a second start hands off to the running one, which
// brings its window forward.
if (app.requestSingleInstanceLock()) app.whenReady().then(start);
else app.quit();
