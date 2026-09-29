/**
 * Electron main process: the client's window host, the supervisor of the
 * platform daemon and of the inference Server. The daemon is a process of
 * its own, attached through its discovery file or started as a child from
 * the resources tree; each window holds one attachment to it, whose token
 * and event stream stay in this process. The Server starts first, beside
 * the daemon, and the process ends through one bounded quit.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync, unwatchFile, watch, watchFile, type FSWatcher } from 'node:fs';
import { join } from 'node:path';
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
import { PREVIEW_PARTITION } from '../shared/preview.ts';
import { readTheme } from '../shared/theme.ts';
import { VIEW_HOST_PARTITION, VIEW_HOST_URL } from '../shared/view-host.ts';
import { Daemon } from './daemon.ts';
import { registerFiles } from './files.ts';
import { Realms } from './realms.ts';
import { ViewHosts } from './view-hosts.ts';

// Pictures the platform keeps as assets draw from their own scheme, so a
// renderer never holds the attachment token: the main process fetches the
// bytes on a window's attachment and answers the request.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'hs-asset',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
  // The view host's sandbox proxy: a document on an origin of its own,
  // distinct from the shell's and from every realm's.
  { scheme: 'hs-view', privileges: { standard: true, secure: true } },
  // The view-host page drawn over a realm: another origin of its own,
  // distinct from the proxy's.
  { scheme: 'hs-view-host', privileges: { standard: true, secure: true } },
  // The Files tab's preview of one file, handled on the preview's
  // partition alone.
  {
    scheme: 'hs-file',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);
import { LoginStart } from './login-start.ts';
import { loadPlatform } from './platform/platform.ts';
import { ServerApp } from './server-app.ts';
import { installTheme, type ThemeInstall } from './theme-install.ts';
import { Updates } from './updates.ts';
import { registerPreviews } from './previews.ts';
import { build } from '../../package.json';

// The log lines go to the console the client was started from; once that
// console is gone, a write fails with EPIPE, and a log line is not worth
// the client.
for (const stream of [process.stdout, process.stderr]) stream.on('error', () => {});

/** How long a sign-in's browser page may take to come back. */
const OAUTH_WAIT_MS = 10 * 60_000;

/** The installed tree's `resources` folder: the daemon's folder, the
 *  colourways, the fonts, the icons and the inference programs. A
 *  development run reads the same layout from `apps/desktop/resources`,
 *  whose daemon folder `tools/release/link-resources.mjs` links, so one
 *  set of paths serves both. */
const RESOURCES = app.isPackaged
  ? process.resourcesPath
  : join(import.meta.dirname, '..', '..', 'resources');
/** The daemon's folder: its bundle, its host scripts, the Windows sandbox
 *  helper and the design system's build. A packaged tree keeps it outside
 *  the archive, beside the unpacked native modules the bundle resolves by
 *  walking up. */
const HEARTHP = app.isPackaged
  ? join(RESOURCES, 'app.asar.unpacked', 'hearthp')
  : join(RESOURCES, 'hearthp');
/** The view host's pages, in the design system's build beside the daemon. */
const VIEW_HOST = join(HEARTHP, 'ui', 'view-host');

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

/** What the tray says while the app closes. */
const CLOSING = 'Closing Hearthscale…';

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

  const daemon = new Daemon({ entry: join(HEARTHP, 'hearthp.mjs'), dev: !app.isPackaged });
  protocol.handle('hs-asset', (request) =>
    daemon.assetResponse(new URL(request.url).hostname, request.headers.get('range')),
  );
  // The sandbox proxy serves the shell's own view frames and the view
  // hosts; the view-host page is served on the view hosts' partition only.
  const proxyDocument = async (request: Request) => {
    const name = new URL(request.url).pathname.replace(/^\/+/, '');
    if (name !== 'sandbox.html') return new Response('not here', { status: 404 });
    const html = await readFile(join(VIEW_HOST, 'sandbox.html'), 'utf8');
    return new Response(html, {
      headers: { 'content-type': 'text/html', 'cache-control': 'no-store' },
    });
  };
  protocol.handle('hs-view', proxyDocument);
  const viewHostSession = session.fromPartition(VIEW_HOST_PARTITION);
  viewHostSession.protocol.handle('hs-view', proxyDocument);
  viewHostSession.protocol.handle('hs-view-host', async (request) => {
    const name = new URL(request.url).pathname.replace(/^\/+/, '');
    const type = name === 'host.html' ? 'text/html' : name === 'host.js' ? 'text/javascript' : null;
    if (!type) return new Response('not here', { status: 404 });
    const body = await readFile(join(VIEW_HOST, name));
    return new Response(body, { headers: { 'content-type': type, 'cache-control': 'no-store' } });
  });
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
    const colourway = folder ? readTheme([themesDir, bundledThemes], folder) : null;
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
      // App pages, the views over them and the right panel's browser tabs
      // are <webview> guests, each admitted below.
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
  const realms = new Realms(win, daemon);
  const viewHosts = new ViewHosts(win, daemon);
  registerFiles(win, daemon);
  // The renderer reads the catalogue; the realms need the names for their
  // own facts.
  ipcMain.on(
    'hs:realm:catalogue',
    (event, entries: { id: string; name: string; version: string }[]) => {
      if (event.sender === win.webContents) realms.setCatalogue(entries);
    },
  );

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

  // The realm and view-host guests, each with the name its capture takes
  // in the verification hook. The quit closes them first.
  const pages = new Map<WebContents, string>();
  halts.push(() => {
    for (const page of pages.keys()) if (!page.isDestroyed()) page.close();
  });

  // The shell's window admits four kinds of `<webview>` guest, each told
  // by the partition and address the shell gave it, and sets their
  // preferences itself: an app's page on the app's partition with the
  // realm preload, a view host on its own partition with the view-host
  // preload, a browser tab on the default session with no preload, and
  // the Files tab's preview of a file it names. Every other request
  // is refused; no guest may ask for a preload or hold guests of its own.
  const previews = registerPreviews(win, daemon);
  const realmPartitions = new Map<Electron.Session, string>();
  win.webContents.on('will-attach-webview', (event, preferences, params) => {
    const partition = params.partition ?? '';
    const src = params.src ?? '';
    const state = daemon.current();
    const realm = /^persist:app-([a-z0-9][a-z0-9-]*)$/.exec(partition)?.[1];
    const kind = realm
      ? state.kind === 'running' && src === `${state.url}/realm/${realm}`
        ? 'realm'
        : null
      : partition === VIEW_HOST_PARTITION
        ? src === VIEW_HOST_URL
          ? 'view-host'
          : null
        : partition === PREVIEW_PARTITION
          ? previews.admit(src)
            ? 'preview'
            : null
          : partition === '' && (src === 'about:blank' || /^https?:\/\//i.test(src))
            ? 'browser'
            : null;
    if (!kind || params.preload || quitting) {
      event.preventDefault();
      return;
    }
    preferences.sandbox = true;
    preferences.contextIsolation = true;
    preferences.nodeIntegration = false;
    preferences.nodeIntegrationInSubFrames = false;
    preferences.webviewTag = false;
    delete preferences.preload;
    if (kind === 'realm') {
      preferences.preload = join(import.meta.dirname, '../preload/realm.cjs');
      realmPartitions.set(session.fromPartition(partition), realm!);
    } else if (kind === 'view-host') {
      preferences.preload = join(import.meta.dirname, '../preload/view-host.cjs');
    } else {
      preferences.plugins = true;
    }
  });
  win.webContents.on('did-attach-webview', (_event, contents) => {
    relayKeys(contents);
    // A page takes the pointer's own events, so a side button pressed over
    // a guest reaches neither the document nor the window; the guest names
    // it before any of its frames sees it, the PDF viewer's included, and
    // the panel moves the tab under it.
    contents.on('before-mouse-event', (_event, mouse) => {
      if (mouse.type !== 'mouseDown' || quitting) return;
      // The side buttons arrive as `back` and `forward`, which Electron's
      // types leave out.
      const { button } = mouse as { button?: string };
      if (button === 'back' || button === 'forward') win.webContents.send('hs:panel-step', button);
    });
    // Every guest but a browser tab keeps the document it was admitted
    // with and opens no window.
    if (contents.session !== session.defaultSession) {
      contents.on('will-navigate', (event) => event.preventDefault());
      contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    }
    if (contents.session === previews.session) previews.attach(contents);
    const realm = realmPartitions.get(contents.session);
    if (realm) {
      realms.attach(contents, realm);
      pages.set(contents, `realm-${realm}`);
    } else if (contents.session === viewHostSession) {
      viewHosts.attach(contents);
      pages.set(contents, `view-${contents.id}`);
    }
    contents.once('destroyed', () => pages.delete(contents));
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
  // and fonts folders, a file of a conversation or of the Files tab, a
  // project's folder. shell.openPath resolves to an empty string on
  // success, an error message otherwise.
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
      res.end(
        url.searchParams.has('error')
          ? 'The sign-in did not finish. You can return to Hearthscale.'
          : 'Signed in. You can return to Hearthscale.',
      );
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

  /** A browser tab's page by its id: a guest of this window on the default
   *  session, which only a browser tab is. */
  const browserPage = (id: unknown): WebContents | null => {
    const contents = webContents.fromId(Number(id));
    return contents?.getType() === 'webview' &&
      contents.hostWebContents === win.webContents &&
      contents.session === session.defaultSession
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
  // A page an agent's turn drives runs at full speed and draws while out
  // of sight, until the turn ends and it rests as a background page again.
  ipcMain.handle('hs:browser-awake', (event, id: unknown, awake: unknown) => {
    if (event.sender !== win.webContents) return;
    browserPage(id)?.setBackgroundThrottling(awake !== true);
  });

  // The headless half of a driven tab: a hidden window per session on the
  // one persistent profile, for a tab the person has not asked to see or
  // a session not on screen. A hidden `BrowserWindow` loads and runs
  // script reliably where an offscreen `<webview>` guest does not, and
  // shares the default session's cookies with the visible tabs. Only a
  // navigation creates one, and it loads nothing when the live window
  // already shows the address; five idle minutes destroy it, and a
  // command on a destroyed one fails by name rather than answering from a
  // blank page. A page there opens no window.
  const HEADLESS_IDLE_MS = 300_000;
  const headlessWindows = new Map<string, BrowserWindow>();
  const headlessTimers = new Map<string, NodeJS.Timeout>();
  const destroyHeadless = (sessionId: string) => {
    const timer = headlessTimers.get(sessionId);
    if (timer) clearTimeout(timer);
    headlessTimers.delete(sessionId);
    const hidden = headlessWindows.get(sessionId);
    if (hidden && !hidden.isDestroyed()) hidden.destroy();
    headlessWindows.delete(sessionId);
  };
  halts.push(() => {
    for (const id of [...headlessWindows.keys()]) destroyHeadless(id);
  });
  const touchHeadless = (sessionId: string) => {
    const timer = headlessTimers.get(sessionId);
    if (timer) clearTimeout(timer);
    headlessTimers.set(
      sessionId,
      setTimeout(() => destroyHeadless(sessionId), HEADLESS_IDLE_MS),
    );
  };
  const liveHeadless = (sessionId: string): BrowserWindow | null => {
    const hidden = headlessWindows.get(sessionId);
    return hidden && !hidden.isDestroyed() ? hidden : null;
  };
  const headlessInfo = (hidden: BrowserWindow) => ({
    url: hidden.webContents.getURL(),
    title: hidden.webContents.getTitle(),
    wcId: hidden.webContents.id,
  });
  // The page runs at full speed only while a command is in flight.
  const unthrottled = async <T>(hidden: BrowserWindow, run: () => Promise<T>): Promise<T> => {
    hidden.webContents.setBackgroundThrottling(false);
    try {
      return await run();
    } finally {
      if (!hidden.isDestroyed()) hidden.webContents.setBackgroundThrottling(true);
    }
  };
  ipcMain.handle('hs:hb:navigate', async (_event, sessionId: string, url: string) => {
    if (quitting) throw new Error('Hearthscale is closing');
    const id = String(sessionId);
    let hidden = liveHeadless(id);
    if (!hidden) {
      hidden = new BrowserWindow({
        show: false,
        width: 1280,
        height: 800,
        webPreferences: { session: session.defaultSession },
      });
      hidden.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      headlessWindows.set(id, hidden);
    }
    touchHeadless(id);
    const target = hidden;
    if (target.webContents.getURL() !== String(url)) {
      await unthrottled(target, () =>
        target.loadURL(String(url)).catch(() => {
          // A redirect chain aborts the first load; the info below reports
          // wherever the page settled.
        }),
      );
    }
    return headlessInfo(target);
  });
  ipcMain.handle('hs:hb:exec', async (_event, sessionId: string, code: string) => {
    const id = String(sessionId);
    const hidden = liveHeadless(id);
    if (!hidden) throw new Error('this browse session was closed; navigate again');
    touchHeadless(id);
    const result = await unthrottled(hidden, () =>
      hidden.webContents.executeJavaScript(String(code), true),
    );
    return { result, ...headlessInfo(hidden) };
  });
  // A script that may navigate asks to settle: the wait ends when the
  // page it went to stops loading, or at the bound.
  ipcMain.handle('hs:hb:settle', async (_event, sessionId: string, timeoutMs: number) => {
    const id = String(sessionId);
    const hidden = liveHeadless(id);
    if (!hidden) throw new Error('this browse session was closed; navigate again');
    touchHeadless(id);
    const contents = hidden.webContents;
    await unthrottled(
      hidden,
      () =>
        new Promise<void>((resolve) => {
          let finished = false;
          const finish = () => {
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            contents.off('did-stop-loading', finish);
            setTimeout(resolve, 150);
          };
          const timer = setTimeout(finish, Number(timeoutMs));
          contents.on('did-stop-loading', finish);
          if (!contents.isLoading()) finish();
        }),
    );
    return headlessInfo(hidden);
  });
  ipcMain.handle('hs:hb:close', (_event, sessionId: string) => destroyHeadless(String(sessionId)));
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
  const themesWatcher = watchFolder(themesDir, themesChanged);
  watchWorn();

  // The settings surface says so the moment it writes; the watcher still
  // covers a change made by another surface on the machine.
  const appearanceChanged = () => {
    recolorFrame();
    watchWorn();
  };
  ipcMain.on('hs:appearance', appearanceChanged);
  const appearanceFile = join(sharedDir, 'appearance.json');
  watchFile(appearanceFile, { interval: 500 }, appearanceChanged);
  halts.push(() => {
    nativeTheme.off('updated', recolorFrame);
    ipcMain.off('hs:appearance', appearanceChanged);
    unwatchFile(appearanceFile, appearanceChanged);
    themesWatcher?.close();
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
  // few seconds, and each realm and view host beside it as
  // `<name>.realm-<app>.png` and `<name>.view-<id>.png`, which the window's
  // own capture leaves blank; the renderer, the realms and the view hosts
  // print to the terminal; so a build can be checked and driven without
  // eyes on the screen. A packaged build never reads it.
  if (!app.isPackaged && process.env.HEARTHSCALE_SHOT) {
    const shot = process.env.HEARTHSCALE_SHOT;
    const pageShot = (name: string) => `${shot.replace(/\.png$/i, '')}.${name}.png`;
    win.webContents.on('console-message', (event) => {
      console.log(`[renderer:${event.level}] ${event.message}`);
    });
    // A window another one fully covers stops painting, and then has no
    // surface to capture; the frames it paints regardless keep the file
    // current.
    win.webContents.setBackgroundThrottling(false);
    win.webContents.on('did-attach-webview', (_event, contents) => {
      const name = pages.get(contents);
      if (!name) return;
      const realm = realmPartitions.get(contents.session);
      const tag = realm ? `realm:${realm}` : 'view';
      contents.on('console-message', (event) => {
        console.log(`[${tag}:${event.level}] ${event.message}`);
      });
      contents.on('did-fail-load', (_e, code, description, url) => {
        console.log(`[${tag}] load failed ${code} ${description} ${url}`);
      });
      contents.setBackgroundThrottling(false);
      contents.once('destroyed', () => void rm(pageShot(name), { force: true }));
    });
    const capture = async (target: BrowserWindow | WebContents, file: string) => {
      try {
        const image = await target.capturePage();
        await writeFile(file, image.toPNG());
      } catch {
        return;
      }
    };
    const shots = setInterval(() => {
      void capture(win, shot);
      for (const [contents, name] of pages) void capture(contents, pageShot(name));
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
