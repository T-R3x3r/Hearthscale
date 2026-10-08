/**
 * Electron main process: the client's window host, the supervisor of the
 * platform daemon and of the inference Server. The daemon is a process of
 * its own, attached through its discovery file or started as a child from
 * the resources tree; each window holds one attachment to it, whose token
 * and event stream stay in this process. The Server starts first, beside
 * the daemon, and the process ends through one bounded quit.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync, unwatchFile, watch, watchFile, type FSWatcher } from 'node:fs';
import { freemem } from 'node:os';
import { join, resolve } from 'node:path';
import {
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  app,
  dialog,
  ipcMain,
  nativeImage,
  nativeTheme,
  protocol,
  screen,
  session,
  shell,
  webContents,
  type WebContents,
} from 'electron';
import { comboOf, commandIn } from '../shared/commands.ts';
import { readKeybindings } from '../shared/keybindings.ts';
import type { Notice } from '../shared/notice.ts';
import { BUILT_IN, themeColor } from '../shared/palette.ts';
import { readAppearance } from '../shared/preference.ts';
import { manifestOf, readTheme, type ThemeDir } from '../shared/theme.ts';
import { Daemon } from './daemon.ts';
import { registerFiles } from './files.ts';
import { isViewProxy, ViewNetwork } from './view-network.ts';
import { AppStorage } from './app-storage.ts';
import { registerViews } from './views.ts';
import { WebCredentials } from './web-credentials.ts';
import { AdBlocking } from './ad-blocking.ts';
import { DarkPages } from './dark-pages.ts';
import { BrowserChoice } from './browser-choice.ts';
import { FileDefaults } from './file-defaults.ts';
import { SYSTEM_APP } from '../shared/system-app.ts';
import { WebSurfaces } from './web-surfaces.ts';

// Pictures the platform keeps as assets draw from their own scheme, so a
// renderer never holds the attachment token: the main process fetches the
// bytes on a window's attachment and answers the request.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'hs-asset',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
  // The views and their sandbox proxies: origins of each app's own,
  // distinct from the shell's, with browser storage.
  { scheme: 'hs-view', privileges: { standard: true, secure: true } },
]);
import { LoginStart } from './login-start.ts';
import { loadPlatform } from './platform/platform.ts';
import { ServerApp } from './server-app.ts';
import { installTheme, type ThemeInstall } from './theme-install.ts';
import { Updates } from './updates.ts';
import { build } from '../../package.json';

// The log lines go to the console the client was started from; once that
// console is gone, a write fails with EPIPE, and a log line is not worth
// the client.
for (const stream of [process.stdout, process.stderr]) stream.on('error', () => {});

/** How long a sign-in's browser page may take to come back. */
const OAUTH_WAIT_MS = 10 * 60_000;

/** The installed tree's `resources` folder: the platform's folder, the
 *  colourways, the fonts, the icons and the inference programs. A
 *  development run reads the same layout from `apps/desktop/resources`,
 *  so one set of paths serves both. */
const RESOURCES = app.isPackaged
  ? process.resourcesPath
  : join(import.meta.dirname, '..', '..', 'resources');
/** The platform's program and the files it reads beside itself: the JS
 *  host, esbuild, the Windows sandbox helper, the kit every view loads and
 *  the MCP SDK the connectors import. A development run starts the release
 *  build of `apps/platform` where cargo wrote it. */
const PLATFORM = join(
  app.isPackaged
    ? join(RESOURCES, 'hearthp')
    : join(import.meta.dirname, '..', '..', '..', 'platform', 'target', 'release'),
  process.platform === 'win32' ? 'hearthp.exe' : 'hearthp',
);
/** The views' sandbox proxy pages, which the main build carries beside
 *  itself from the design system's build. */
const VIEW_PROXY = join(import.meta.dirname, 'view-host');

/** The engine is the Server app's to hold, on every machine. Tauri's
 *  bundler names its output per platform: an executable on Windows and
 *  Linux, and on macOS an application bundle whose executable inside keeps
 *  the crate's name. */
const SERVER_PROGRAM =
  process.platform === 'win32'
    ? 'Hearthscale Server.exe'
    : process.platform === 'darwin'
      ? join('Hearthscale Server.app', 'Contents', 'MacOS', 'hearthscale-server')
      : 'hearthscale-server';

/** The widest picture of a tab's page the hover card takes, in device
 *  pixels: its 320 pixel card at a device scale of 2. */
const PICTURE_WIDTH = 640;

/** What the tray says while the app closes. */
const CLOSING = 'Closing Hearthscale…';

/**
 * A watch on one directory, shallow unless told, or null when there is
 * none to watch. The watcher closes itself once the directory is gone:
 * Windows repeats the removal event without end, and a watcher left open
 * would report the same removal forever.
 */
function watchFolder(dir: string, changed: () => void, recursive = false): FSWatcher | null {
  let watcher: FSWatcher;
  try {
    watcher = watch(dir, { recursive }, () => {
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

/** The top lane row's height, `--h-lane`, which the overlay matches. */
const CAPTION_HEIGHT = 42;

/** On Windows the overlay paints no symbols either: the page draws them,
 *  which is the only way one button can answer the pointer on its own.
 *  What stays the system's there is what matters: the hit testing Snap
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

  // The files every Hearthscale surface on the machine shares (appearance,
  // themes, keybindings, updates) sit in the shared folder beside the
  // client's; the daemon owns its own data root.
  const sharedDir = join(dataDir, '..', 'shared');
  const themesDir = join(sharedDir, 'themes');
  await mkdir(dataDir, { recursive: true });
  await mkdir(themesDir, { recursive: true });
  const loginStart = new LoginStart(platform, join(dataDir, 'login.json'));
  await loginStart.load();
  ipcMain.handle('hs:login', () => loginStart.state());
  ipcMain.handle('hs:login:set', (_event, patch: { launch?: unknown; minimized?: unknown }) =>
    loginStart.set(patch),
  );

  // A download a past session left behind installs before anything else
  // starts, and the installer starts the new version.
  const updates = await Updates.load(sharedDir);
  if (await updates.installLeftBehind()) return;

  // The Server starts first, beside the daemon rather than after it: its
  // engine takes the longer to answer, and the daemon's engine link dials
  // again every 2 s, so the order does not matter to the daemon.
  const serverApp = new ServerApp(
    join(RESOURCES, 'inference', SERVER_PROGRAM),
    join(sharedDir, 'server-startup.json'),
  );
  await serverApp.initialize();
  ipcMain.handle('hs:server:state', () => serverApp.current());
  ipcMain.handle('hs:server:retry', () => serverApp.retry());
  ipcMain.on('hs:server:show', (event, model: unknown) => {
    if (event.sender !== win.webContents) return;
    serverApp.show(typeof model === 'string' ? model : undefined);
  });
  ipcMain.handle('hs:server:automatic', () => serverApp.getAutomatic());
  ipcMain.handle('hs:server:set-automatic', (_event, on: boolean) => serverApp.setAutomatic(on));

  const daemon = new Daemon({ program: PLATFORM, dev: !app.isPackaged });
  protocol.handle('hs-asset', (request) =>
    daemon.assetResponse(new URL(request.url).hostname, request.headers.get('range')),
  );
  try {
    await daemon.start();
  } catch (e) {
    dialog.showErrorBox(
      'Hearthscale',
      `The Hearthscale platform could not start.\n\n${e instanceof Error ? e.message : String(e)}`,
    );
    await serverApp.stop();
    app.quit();
    return;
  }

  // Electron ends a process whose last window closed unless something
  // listens; the tray's Quit is what stops this one.
  app.on('window-all-closed', () => {});

  // The preload script re-reads appearance from these paths. They travel as
  // environment variables because Windows re-parses a child's command line,
  // which mangles argv entries containing spaces.
  process.env.HEARTHSCALE_SHARED_DIR = sharedDir;
  const bundledThemes = join(RESOURCES, 'themes');
  process.env.HEARTHSCALE_BUNDLED_THEMES_DIR = bundledThemes;
  process.env.HEARTHSCALE_BUNDLED_FONTS_DIR = join(RESOURCES, 'fonts');
  // A development build reads the theme folder `HEARTHSCALE_DEV_THEME`
  // names ahead of every other and watches it, so each save of a theme
  // being written shows at once; a packaged build reads no such folder.
  const devTheme =
    !app.isPackaged && process.env.HEARTHSCALE_DEV_THEME
      ? resolve(process.env.HEARTHSCALE_DEV_THEME)
      : null;
  if (devTheme) {
    process.env.HEARTHSCALE_DEV_THEME = devTheme;
    const manifest = manifestOf(join(devTheme, 'manifest.json'));
    if (typeof manifest === 'string')
      console.error(`HEARTHSCALE_DEV_THEME ${devTheme}: ${manifest}`);
  } else delete process.env.HEARTHSCALE_DEV_THEME;
  const themeDirs: ThemeDir[] = [
    ...(devTheme ? [{ folder: devTheme }] : []),
    themesDir,
    bundledThemes,
  ];
  // The site Help reads the documentation from: in a development build the
  // one `HEARTHSCALE_DOCS_ORIGIN` names, such as a local build of the site,
  // so Help can be checked before a deploy; in a packaged build always the
  // published one.
  process.env.HEARTHSCALE_DOCS_ORIGIN =
    (!app.isPackaged && process.env.HEARTHSCALE_DOCS_ORIGIN) || 'https://hearthscale.com';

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
    const colourway = folder ? readTheme(themeDirs, folder) : null;
    const css = colourway && colourway.problems.length === 0 ? colourway[scheme] : null;
    return {
      bg: (css && themeColor(css, 'bg')) ?? BUILT_IN[scheme].bg,
      symbol: (css && themeColor(css, 'capt')) ?? BUILT_IN[scheme].capt,
      source: appearance.scheme,
    };
  };
  const { bg, symbol, source } = frameColors();
  // Chromium shades the hover plates from its own colour provider, so its
  // theme has to agree with the colourway or a plate lands invisible.
  nativeTheme.themeSource = source;

  // A start at sign-in with Start minimized on stays in the tray.
  const win = new BrowserWindow({
    show: !loginStart.hidden(),
    width: 1360,
    height: 860,
    minWidth: 860,
    minHeight: 560,
    backgroundColor: bg,
    icon: join(RESOURCES, 'icon.png'),
    // No OS title bar. Windows and Linux get the system's caption buttons
    // as an overlay on the right of the grab bar; macOS keeps its traffic
    // lights on the left, which cannot be restyled, only placed: centred
    // here in the bar's 42px.
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin'
      ? { trafficLightPosition: { x: 13, y: 15 } }
      : { titleBarOverlay: captionOverlay(symbol) }),
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      // An app's web pages are <webview> guests, each admitted below.
      webviewTag: true,
      // The shell's preload reads theme folders and the keybindings file
      // with Node's own modules, which the sandbox has none of; context
      // isolation stays on and is the boundary that matters.
      sandbox: false,
    },
  });
  // The shell window never navigates away: a stray top-level navigation
  // is refused and window.open is denied; only the dev server or the
  // built index the shell loads may be the top document.
  win.webContents.on('will-navigate', (event, url) => {
    const dev = process.env.ELECTRON_RENDERER_URL;
    const allowed = dev ? url.startsWith(dev) : url.startsWith('file://');
    if (!allowed) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  // Set once the quit begins; from then on nothing in this process starts
  // work of its own or touches the window it is about to destroy.
  let quitting = false;
  /** What the quit stops at once, before it waits for anything. */
  const halts: (() => void)[] = [];

  serverApp.onChange((state) => {
    if (!quitting && !win.isDestroyed()) win.webContents.send('hs:server:changed', state);
  });

  await daemon.addWindow(win.webContents);
  const browser = new BrowserChoice({ sharedDir });
  await browser.start();
  const fileDefaults = new FileDefaults({ sharedDir });
  await fileDefaults.start();
  const adBlocking = new AdBlocking({
    cacheDir: join(app.getPath('userData'), 'ad-blocking'),
    sharedDir,
    isBrowser: (owner) => browser.isBrowser(owner),
  });
  await adBlocking.start();
  const darkPages = new DarkPages({
    sharedDir,
    isBrowser: (owner) => browser.isBrowser(owner),
  });
  await darkPages.start();
  const webSurfaces = new WebSurfaces({ daemon, window: win, adBlocking });
  const credentials = new WebCredentials({ window: win, profile: app.getPath('userData') });
  const appStorage = new AppStorage({
    daemon,
    window: win,
    dataDir,
    clearWeb: async (id) => {
      await webSurfaces.clear(id, { cookies: true, cache: true });
      for (const login of credentials.list(id))
        credentials.remove(id, login.origin, login.username);
    },
  });
  // The sandbox proxy serves the shell's own view frames, each view under
  // its app's policy.
  const viewNetwork = new ViewNetwork({
    daemon,
    window: win,
    pages: VIEW_PROXY,
    dataDir,
    storage: appStorage,
  });
  viewNetwork.serve(session.defaultSession);
  registerFiles(win, daemon);
  registerViews(win, daemon);

  // Keys pressed while a guest page has the focus fire the shell's
  // bindings too: this process reads each guest's input before the page
  // does and hands a bound combination to the shell as its command. The
  // shell's own writes of the bindings file say so; a change made there by
  // hand is read at the next launch.
  let bindings = readKeybindings(sharedDir);
  ipcMain.on('hs:keybindings', (event) => {
    if (event.sender === win.webContents) bindings = readKeybindings(sharedDir);
  });
  const relayKeys = (contents: WebContents) => {
    contents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || quitting) return;
      const combo = comboOf({
        code: input.code,
        control: input.control,
        shift: input.shift,
        alt: input.alt,
        meta: input.meta,
      });
      const command = combo ? commandIn(bindings, combo) : null;
      if (!command) return;
      event.preventDefault();
      win.webContents.send('hs:command', command);
    });
  };

  // The shell's window admits one kind of `<webview>` guest, an app's web
  // page on its web partition at a web address, and sets its preferences
  // itself, with no preload of its own. Every other request is refused; no
  // guest may ask for a preload or hold guests of its own.
  win.webContents.on('will-attach-webview', (event, preferences, params) => {
    const partition = params.partition ?? '';
    const src = params.src ?? '';
    const web = webSurfaces.appOf(partition);
    if (
      !web ||
      !(src === 'about:blank' || /^https?:\/\//i.test(src)) ||
      params.preload ||
      quitting
    ) {
      event.preventDefault();
      return;
    }
    preferences.sandbox = true;
    preferences.contextIsolation = true;
    preferences.nodeIntegration = false;
    preferences.nodeIntegrationInSubFrames = false;
    preferences.webviewTag = false;
    delete preferences.preload;
    webSurfaces.serve(partition, web);
    void appStorage.remember(web);
  });
  win.webContents.on('did-attach-webview', (_event, contents) => {
    relayKeys(contents);
    const owner = webSurfaces.appFor(contents.session);
    if (owner) darkPages.attach(owner, contents);
    // A page takes the pointer's own events, so a side button pressed over
    // a guest reaches neither the document nor the window; the guest names
    // it before any of its frames sees it, and the shell moves the tab in
    // front of the focused tile.
    contents.on('before-mouse-event', (_event, mouse) => {
      if (mouse.type !== 'mouseDown' || quitting) return;
      // The side buttons arrive as `back` and `forward`, which Electron's
      // types leave out.
      const { button } = mouse as { button?: string };
      if (button === 'back' || button === 'forward') win.webContents.send('hs:tab-step', button);
    });
    // An app's web page navigates within the hosts its app declares and
    // opens no window: the window it asks for goes to the shell, which may
    // open its address in a tab.
    contents.setWindowOpenHandler(({ url }) => {
      if (!quitting && /^https?:\/\//i.test(url)) {
        win.webContents.send('hs:web-window', contents.id, url);
      }
      return { action: 'deny' };
    });
  });
  // An OS notification an app asked for, prefixed with the app's name.
  ipcMain.on('hs:notify', (event, notice: Notice) => {
    if (quitting || event.sender !== win.webContents || !Notification.isSupported()) return;
    const shown = win.isVisible() && !win.isMinimized();
    if (notice.whileHidden && shown) return;
    console.log(
      `notify: "${String(notice.title)}"${notice.session ? ` for ${notice.session}` : ''}`,
    );
    const notification = new Notification({
      title: String(notice.title),
      body: String(notice.body),
    });
    const session = notice.session;
    if (typeof session === 'string' && /^[0-9a-f-]{36}$/i.test(session)) {
      notification.on('click', () => {
        if (quitting) return;
        console.log(`notify: clicked, opening ${session}`);
        win.show();
        win.focus();
        win.webContents.send('hs:open-session', session);
      });
    }
    notification.show();
  });

  // The shell owns every shortcut, so no application menu exists: one
  // would register accelerators under the hidden title bar.
  Menu.setApplicationMenu(null);
  win.setMenuBarVisibility(false);

  // A folder or a file opened in the system's own app: the themes, icons
  // and fonts folders, a file of a conversation. shell.openPath resolves
  // to an empty string on success, an error message otherwise.
  ipcMain.handle('hs:open-path', (_event, path: string) => shell.openPath(path));

  // A folder the person picks for a grant or a session root: the picker
  // is the consent, so the path goes straight to the platform.
  ipcMain.handle('hs:pick-folder', async () => {
    const picked = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
    return picked.canceled ? null : (picked.filePaths[0] ?? null);
  });
  // One file the person picks for a request that asks for a file, by the
  // same consent.
  ipcMain.handle('hs:pick-file', async () => {
    const picked = await dialog.showOpenDialog(win, { properties: ['openFile'] });
    return picked.canceled ? null : (picked.filePaths[0] ?? null);
  });
  // A theme from the Marketplace, checked and put under the themes folder.
  ipcMain.handle('hs:theme-install', (_event, entry: ThemeInstall) =>
    installTheme(themesDir, entry),
  );
  // The surface's half of a connector's or an app's sign-in: this process
  // owns the loopback listeners the browser comes back to, one per
  // sign-in, by its redirect address; the daemon owns discovery, the
  // verifier and the redemption. A listener takes only its `/callback`
  // and closes once the browser came back, after ten minutes, or when
  // the sign-in needs no browser after all.
  type Landing = { code?: string; state?: string; iss?: string; error?: string } | null;
  const loopbacks = new Map<string, { landed: Promise<Landing>; close: () => void }>();
  ipcMain.handle('hs:oauth-loopback', async () => {
    const { createServer } = await import('node:http');
    const server = createServer();
    const port = await new Promise<number>((resolvePort) => {
      server.listen(0, '127.0.0.1', () => {
        resolvePort((server.address() as { port: number }).port);
      });
    });
    const redirectUri = `http://127.0.0.1:${port}/callback`;
    let land!: (landing: Landing) => void;
    const landed = new Promise<Landing>((resolveLanding) => (land = resolveLanding));
    const end = (landing: Landing) => {
      clearTimeout(deadline);
      server.close();
      loopbacks.delete(redirectUri);
      land(landing);
    };
    const deadline = setTimeout(() => end(null), OAUTH_WAIT_MS);
    server.on('request', (req, res) => {
      const url = new URL(req.url ?? '/', redirectUri);
      if (url.pathname !== '/callback') {
        res.statusCode = 404;
        res.end();
        return;
      }
      res.end('You can return to Hearthscale.');
      const field = (name: string) =>
        url.searchParams.has(name) ? { [name]: url.searchParams.get(name)! } : {};
      end({ ...field('code'), ...field('state'), ...field('iss'), ...field('error') });
    });
    loopbacks.set(redirectUri, { landed, close: () => end(null) });
    return redirectUri;
  });
  ipcMain.handle(
    'hs:oauth-callback',
    (_event, redirectUri: string) => loopbacks.get(redirectUri)?.landed ?? null,
  );
  ipcMain.handle('hs:oauth-close', (_event, redirectUri: string) => {
    loopbacks.get(redirectUri)?.close();
  });

  /** An app's web page by its id: a guest of this window on an app's web
   *  partition. */
  const browserPage = (id: unknown): WebContents | null => {
    const contents = webContents.fromId(Number(id));
    return contents?.getType() === 'webview' &&
      contents.hostWebContents === win.webContents &&
      webSurfaces.holds(contents.session)
      ? contents
      : null;
  };
  // A driven tab's screenshot, captured by the process that owns the
  // guest; an unfocused or occluded webview still paints here.
  ipcMain.handle('hs:browser-capture', async (event, id: unknown) => {
    const contents = event.sender === win.webContents ? browserPage(id) : null;
    if (!contents) return null;
    const image = await contents.capturePage();
    return image.toPNG().toString('base64');
  });
  // The machine's free memory, and what one surface that loads again
  // holds: the memory of the processes that hold the window's views, each
  // with its proxy, and web pages, shared out over those surfaces; null
  // while none is mounted.
  ipcMain.handle('hs:surface-memory', (event) => {
    if (event.sender !== win.webContents || quitting) return null;
    const holders = new Set<number>();
    let surfaces = 0;
    for (const frame of win.webContents.mainFrame.framesInSubtree) {
      if (!isViewProxy(frame.url)) continue;
      surfaces += 1;
      for (const held of frame.framesInSubtree) holders.add(held.osProcessId);
    }
    for (const guest of webContents.getAllWebContents()) {
      if (guest.hostWebContents !== win.webContents || !webSurfaces.holds(guest.session)) continue;
      surfaces += 1;
      holders.add(guest.getOSProcessId());
    }
    let held = 0;
    for (const metric of app.getAppMetrics()) {
      if (!holders.has(metric.pid)) continue;
      held += (metric.memory.privateBytes ?? metric.memory.workingSetSize) * 1024;
    }
    return { free: freemem(), footprint: surfaces > 0 ? held / surfaces : null };
  });
  // A picture of a part of the window for a tab's hover card: what the
  // window shows there, its guests included, scaled down to the card.
  ipcMain.handle('hs:surface-picture', async (event, rect: unknown) => {
    if (event.sender !== win.webContents || quitting) return null;
    const { x, y, width, height } = (rect ?? {}) as Record<string, unknown>;
    const at = [x, y, width, height].map(Number);
    if (!at.every(Number.isFinite) || at[2]! < 1 || at[3]! < 1) return null;
    const [left, top, wide, high] = at.map(Math.round) as [number, number, number, number];
    const image = await win.webContents.capturePage({ x: left, y: top, width: wide, height: high });
    if (image.isEmpty()) return null;
    const scaled = image.resize({
      width: Math.min(image.getSize().width, PICTURE_WIDTH),
      quality: 'good',
    });
    return `data:image/jpeg;base64,${scaled.toJPEG(82).toString('base64')}`;
  });
  // An app's web page drawn as a device's screen draws it, and what its
  // partition keeps cleared, for a page of this window.
  ipcMain.handle('hs:web-device', (event, id: unknown, device: unknown) => {
    const contents = event.sender === win.webContents ? browserPage(id) : null;
    if (!contents || !webSurfaces.holds(contents.session)) return;
    const d = device as Record<string, unknown> | null;
    const sized = d && ['width', 'height', 'scale', 'fit'].every((k) => Number(d[k]) > 0);
    webSurfaces.device(
      contents,
      sized
        ? {
            width: Number(d.width),
            height: Number(d.height),
            scale: Number(d.scale),
            fit: Number(d.fit),
            mobile: d.mobile === true,
          }
        : null,
    );
  });
  ipcMain.handle('hs:web-clear', async (event, app: unknown, what: unknown) => {
    if (
      event.sender !== win.webContents ||
      typeof app !== 'string' ||
      !/^[a-z0-9][a-z0-9-]*$/.test(app)
    ) {
      return;
    }
    const w = (what ?? {}) as Record<string, unknown>;
    await webSurfaces.clear(app, { cookies: w.cookies === true, cache: w.cache === true });
  });
  // A page's sign-in form sends its password, and a frame of a page asks
  // for the passwords of its own origin: each told by the frame the
  // message came from, never by the message.
  const signInPage = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) => {
    const contents = event.sender;
    const owner = webSurfaces.appFor(contents.session);
    const origin = event.senderFrame?.origin ?? '';
    return owner && contents.hostWebContents === win.webContents && /^https?:\/\//.test(origin)
      ? { app: owner, origin, contents: contents.id }
      : null;
  };
  ipcMain.on('hs:web-credential', (event, body: unknown) => {
    const page = signInPage(event);
    const { username, password } = (body ?? {}) as Record<string, unknown>;
    if (!page || quitting || typeof username !== 'string' || typeof password !== 'string') return;
    if (password) credentials.offer(page.app, page.contents, page.origin, username, password);
  });
  ipcMain.handle('hs:web-fill', (event) => {
    const page = signInPage(event);
    return page ? credentials.fill(page.app, page.origin) : [];
  });
  // The local storage a page's app declares for its origin, which the
  // page's preload sets before the page's own scripts run.
  ipcMain.on('hs:web-storage', (event) => {
    const contents = event.sender;
    const owner = webSurfaces.appFor(contents.session);
    event.returnValue =
      owner && contents.hostWebContents === win.webContents
        ? webSurfaces.storage(owner, event.senderFrame?.origin ?? '')
        : {};
  });
  /** An app's id as the window names it; null for anything else. */
  const appId = (value: unknown): string | null =>
    typeof value === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(value) ? value : null;
  // The icon of an app's page, for its tab.
  ipcMain.handle('hs:web-icon', (event, owner: unknown, url: unknown) => {
    const id = appId(owner);
    return event.sender === win.webContents && id && typeof url === 'string'
      ? webSurfaces.icon(id, url)
      : null;
  });
  // What the window asks of an app's passwords: the list of origins and
  // accounts, a save of one a page sent, a removal, an import.
  ipcMain.handle('hs:web-passwords', (event, owner: unknown) => {
    const id = appId(owner);
    return event.sender === win.webContents && id ? credentials.list(id) : [];
  });
  ipcMain.handle('hs:web-password-save', (event, owner: unknown, offer: unknown) => {
    const id = appId(owner);
    if (event.sender === win.webContents && id && typeof offer === 'string') {
      credentials.save(id, offer);
    }
  });
  ipcMain.handle(
    'hs:web-password-remove',
    (event, owner: unknown, origin: unknown, username: unknown) => {
      const id = appId(owner);
      if (
        event.sender === win.webContents &&
        id &&
        typeof origin === 'string' &&
        typeof username === 'string'
      ) {
        credentials.remove(id, origin, username);
      }
    },
  );
  ipcMain.handle('hs:web-passwords-import', async (event, owner: unknown) => {
    const id = appId(owner);
    if (event.sender !== win.webContents || !id) return null;
    const picked = await dialog.showOpenDialog(win, {
      properties: ['openFile'],
      filters: [{ name: 'Passwords export', extensions: ['csv'] }],
    });
    const file = picked.canceled ? undefined : picked.filePaths[0];
    return file ? credentials.import(id, await readFile(file, 'utf8')) : null;
  });
  // The person's pick of a browser, the app the window names as their
  // browser now, and ad blocking and dark pages in that app's pages.
  ipcMain.handle('hs:browser-pick', (event) =>
    event.sender === win.webContents ? browser.pick() : null,
  );
  ipcMain.handle('hs:browser-set-pick', async (event, pick: unknown) => {
    if (event.sender === win.webContents && (pick === null || pick === SYSTEM_APP || appId(pick))) {
      await browser.setPick(pick as string | null);
    }
  });
  // The person's default app for each kind of file, by its extension.
  ipcMain.handle('hs:file-defaults', (event) =>
    event.sender === win.webContents ? fileDefaults.all() : null,
  );
  ipcMain.handle('hs:file-default-set', async (event, kind: unknown, choice: unknown) => {
    if (
      event.sender === win.webContents &&
      typeof kind === 'string' &&
      /^\.[a-z0-9]+$/.test(kind) &&
      (choice === null || choice === SYSTEM_APP || appId(choice))
    ) {
      await fileDefaults.set(kind, choice as string | null);
    }
  });
  ipcMain.handle('hs:browser-app', async (event, owner: unknown) => {
    if (event.sender === win.webContents && (owner === null || appId(owner))) {
      if (await browser.setBrowser(owner as string | null)) {
        adBlocking.applyAll();
        darkPages.applyAll();
      }
    }
  });
  ipcMain.handle('hs:web-ad-blocking', (event, owner: unknown) => {
    const id = appId(owner);
    return event.sender === win.webContents && id ? adBlocking.state(id) : null;
  });
  ipcMain.handle('hs:web-set-ad-blocking', async (event, owner: unknown, on: unknown) => {
    const id = appId(owner);
    if (event.sender === win.webContents && id && browser.isBrowser(id)) {
      await adBlocking.set(on === true);
    }
  });
  ipcMain.handle('hs:web-dark-pages', (event, owner: unknown) => {
    const id = appId(owner);
    return event.sender === win.webContents && id ? darkPages.state(id) : null;
  });
  ipcMain.handle('hs:web-set-dark-pages', async (event, owner: unknown, on: unknown) => {
    const id = appId(owner);
    if (event.sender === win.webContents && id && browser.isBrowser(id)) {
      await darkPages.set(on === true);
    }
  });
  // Where an app's downloads go, and a download opened, shown or
  // cancelled; only a download of that app's pages.
  ipcMain.handle('hs:web-downloads', (event, app: unknown, ask: unknown) => {
    if (event.sender === win.webContents && typeof app === 'string') {
      webSurfaces.setAsking(app, ask === true);
    }
  });
  ipcMain.handle('hs:web-download', (event, app: unknown, id: unknown, action: unknown) => {
    if (
      event.sender === win.webContents &&
      typeof app === 'string' &&
      typeof id === 'string' &&
      (action === 'open' || action === 'show' || action === 'cancel')
    ) {
      webSurfaces.act(app, id, action);
    }
  });
  // A page an agent's turn drives runs at full speed and draws while out
  // of sight, until the turn ends and it rests as a background page again.
  ipcMain.handle('hs:browser-awake', (event, id: unknown, awake: unknown) => {
    if (event.sender !== win.webContents) return;
    browserPage(id)?.setBackgroundThrottling(awake !== true);
  });

  // A page is handed to the machine's own browser. Only the web schemes
  // travel, so a page cannot aim the shell at a file or a protocol handler.
  ipcMain.handle('hs:open-external', (_event, url: string) => {
    if (!/^https?:\/\//i.test(url)) return;
    return shell.openExternal(url);
  });

  // The page draws the caption symbols but never sees the pointer on them:
  // the system's buttons take those events. So the page says where its own
  // half of the bar ends and when the pointer has reached the bar, and the
  // cursor is read from here for as long as it stays; nothing polls while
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
    const watchCursor = () => {
      if (!captionArea || quitting) return;
      approached = Date.now();
      if (!poll) poll = setInterval(read, 60);
      read();
    };
    ipcMain.on('hs:caption-area', (_event, width: number) => {
      captionArea = width;
    });
    ipcMain.on('hs:caption-near', watchCursor);
    win.hookWindowMessage(WM_NCMOUSEMOVE, watchCursor);
    win.on('blur', stop);
    win.on('close', stop);
    halts.push(() => {
      if (poll) clearInterval(poll);
      poll = null;
      win.unhookWindowMessage(WM_NCMOUSEMOVE);
    });

    // Which of the two middle symbols the page draws. It asks on mount,
    // because a reload starts it over knowing nothing, and is told after.
    ipcMain.handle('hs:maximized', () => win.isMaximized());
    const sendMaximized = () => win.webContents.send('hs:maximized-changed', win.isMaximized());
    win.on('maximize', sendMaximized);
    win.on('unmaximize', sendMaximized);
  }

  // The window's backing colour is main-process state: an appearance change
  // applies to the renderer by reload, but the first frame after a resize
  // paints this colour. The OS scheme flipping under `system` arrives as a
  // nativeTheme event; a settings change as a write to an appearance file.
  const recolorFrame = () => {
    const next = frameColors();
    if (nativeTheme.themeSource !== next.source) nativeTheme.themeSource = next.source;
    win.setBackgroundColor(next.bg);
    // Where the system draws the symbols, they follow the colourway too.
    if (process.platform === 'linux') win.setTitleBarOverlay(captionOverlay(next.symbol));
  };
  nativeTheme.on('updated', recolorFrame);

  // Two shallow watchers: the themes folder sees a theme arrive or leave,
  // and the worn theme's own folder sees its files edited. Neither is
  // recursive: a change inside a theme's icons/ or fonts/ is read when it
  // is next selected. The development theme's folder is watched whole.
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
  const themesWatcher = watchFolder(themesDir, themesChanged);
  const devWatcher = devTheme ? watchFolder(devTheme, themesChanged, true) : null;
  watchWorn();

  // The settings surface says so the moment it writes; the watcher still
  // covers a change made by another surface or program on the machine,
  // which the page reads again too.
  const appearanceChanged = () => {
    recolorFrame();
    watchWorn();
  };
  const appearanceWritten = () => {
    appearanceChanged();
    win.webContents.send('hs:appearance-file');
  };
  ipcMain.on('hs:appearance', appearanceChanged);
  const appearanceFile = join(sharedDir, 'appearance.json');
  watchFile(appearanceFile, { interval: 500 }, appearanceWritten);
  halts.push(() => {
    nativeTheme.off('updated', recolorFrame);
    ipcMain.off('hs:appearance', appearanceChanged);
    unwatchFile(appearanceFile, appearanceWritten);
    themesWatcher?.close();
    devWatcher?.close();
    wornWatcher?.close();
    clearTimeout(bounce);
  });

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
      { label: 'Quit Hearthscale', click: () => quit(true) },
    ]),
  );
  halts.push(() => {
    tray.setToolTip(CLOSING);
    tray.setContextMenu(Menu.buildFromTemplate([{ label: CLOSING, enabled: false }]));
  });

  /**
   * The one shutdown path, and the only one: the tray's Quit, a signal,
   * the end of the session and the update's Restart all arrive here, and
   * differ only in what `after` does once everything is down. At once,
   * before any wait, every source of work in this process stops. Then the
   * daemon this process started drains, its count reported through
   * `onDraining`, and is killed if it outlasts the shared bound; a daemon
   * another process started keeps serving. Then the Server this process
   * started stops, and one it attached to keeps running. Last the window
   * goes and `after` ends the process: through the installer, or on its
   * own.
   */
  const shutdown = async (options: {
    onDraining: (running: number) => void;
    after: () => void;
  }): Promise<void> => {
    if (quitting) return;
    quitting = true;
    for (const halt of halts) halt();
    updates.stop();
    await daemon
      .stop(options.onDraining)
      .catch((e: unknown) => console.error('shutdown: the platform did not close cleanly', e));
    await serverApp
      .stop()
      .catch((e: unknown) => console.error('shutdown: the Server did not close cleanly', e));
    tray.destroy();
    win.destroy();
    options.after();
  };

  /** The person's quit and the system's. The quit sheet shows at once and
   *  counts the turns still finishing; a finished download installs as the
   *  last step, except when the session ends, because Windows is ending it
   *  and gives the installer no time. */
  const quit = (install: boolean): void => {
    if (quitting) return;
    const tell = (running: number | null) => {
      if (!win.isDestroyed()) win.webContents.send('hs:quit', running);
    };
    tell(null);
    void shutdown({
      onDraining: tell,
      after: () => {
        if (!(install && updates.installAtQuit())) app.exit(0);
      },
    });
  };

  app.on('second-instance', (_event, argv) => {
    if (quitting) return;
    win.show();
    win.focus();
    const url = linkIn(argv);
    if (url) openLink(url);
  });
  // macOS opens a running app again, or answers its Dock icon, with
  // `activate` in place of a second instance.
  app.on('activate', () => {
    if (quitting) return;
    win.show();
    win.focus();
  });
  app.on('open-url', (event, url) => {
    event.preventDefault();
    if (!quitting) openLink(url);
  });
  // A link that arrives before the shell listens waits for it.
  let pendingLink: string | null = null;
  let shellListening = false;
  const openLink = (url: string) => {
    win.show();
    win.focus();
    if (shellListening) win.webContents.send('hs:open-url', url);
    else pendingLink = url;
  };
  ipcMain.on('hs:open-url-ready', () => {
    shellListening = true;
    if (pendingLink) {
      win.webContents.send('hs:open-url', pendingLink);
      pendingLink = null;
    }
  });
  if (app.isPackaged) app.setAsDefaultProtocolClient(SCHEME);
  const launchLink = linkIn(process.argv);
  if (launchLink) openLink(launchLink);

  win.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    win.hide();
  });
  // Windows sends no `before-quit` for a logoff or a shutdown.
  win.on('session-end', () => quit(false));
  app.on('before-quit', (event) => {
    if (quitting) return;
    event.preventDefault();
    quit(true);
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => quit(true));

  updates.attach({
    window: win,
    running: () => daemon.running(),
    shutdown,
  });

  // Headless verification hook: capture the window to the given PNG every
  // few seconds, and the renderer prints to the terminal; so a build can be
  // checked and driven without eyes on the screen. A packaged build never
  // reads it.
  if (!app.isPackaged && process.env.HEARTHSCALE_SHOT) {
    const shot = process.env.HEARTHSCALE_SHOT;
    win.webContents.on('console-message', (event) => {
      console.log(`[renderer:${event.level}] ${event.message}`);
    });
    // A window another one fully covers stops painting, and then has no
    // surface to capture; the frames it paints regardless keep the file
    // current.
    win.webContents.setBackgroundThrottling(false);
    const capture = async (target: BrowserWindow, file: string) => {
      try {
        const image = await target.capturePage();
        await writeFile(file, image.toPNG());
      } catch {
        return;
      }
    };
    const shots = setInterval(() => {
      void capture(win, shot);
    }, 2500);
    halts.push(() => clearInterval(shots));
  }

  if (process.env.ELECTRON_RENDERER_URL) {
    await win.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    await win.loadFile(join(import.meta.dirname, '../renderer/index.html'));
  }

  // Second half of the verification hook: a watched script file whose
  // content runs in the renderer on every change, so the real UI can be
  // driven, typed into and clicked without eyes or hands on the machine.
  // The script runs with the renderer's own reach, so a packaged build
  // never reads it.
  if (!app.isPackaged && process.env.HEARTHSCALE_DRIVE) {
    const drive = process.env.HEARTHSCALE_DRIVE;
    let last = '';
    const run = async () => {
      const script = await readFile(drive, 'utf8').catch(() => '');
      if (!script || script === last) return;
      last = script;
      try {
        await win.webContents.executeJavaScript(script, true);
      } catch (e) {
        console.log(`[drive] ${e instanceof Error ? e.message : e}`);
      }
    };
    watchFile(drive, { interval: 300 }, run);
    halts.push(() => unwatchFile(drive, run));
  }
}

/** The scheme other programs open the client through. */
const SCHEME = 'hearthscale';

/** The `hearthscale://` address among a launch's arguments, if any. */
function linkIn(argv: string[]): string | null {
  return argv.find((arg) => arg.startsWith(`${SCHEME}://`)) ?? null;
}

// Windows shows a notification and routes its click by the app id a
// Start menu shortcut registers: the installed client's is the id the
// installer gives its shortcut, and a development build has none.
if (process.platform === 'win32' && app.isPackaged) app.setAppUserModelId(build.appId);

// The permissions policy `focus-without-user-activation`, which every
// view's frame sets to 'none': the frame takes the keyboard focus only
// right after the person's own click or key press in it, so a view that
// calls focus() on its own cannot take the keys typed into the shell or
// another tile.
app.commandLine.appendSwitch('enable-blink-features', 'BlockingFocusWithoutUserActivation');

// One client per user: a second start hands off to the running one, which
// brings its window forward. A start that fails says why and ends, so no
// process without a window keeps the lock.
if (app.requestSingleInstanceLock()) {
  app
    .whenReady()
    .then(start)
    .catch((e: unknown) => {
      dialog.showErrorBox(
        'Hearthscale',
        `Hearthscale could not start.\n\n${e instanceof Error ? e.message : String(e)}`,
      );
      app.exit(1);
    });
} else app.quit();
