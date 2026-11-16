/**
 * Electron main process: the client's window host, the supervisor of the
 * platform daemon and of the inference Server. The daemon is a process of
 * its own, attached through its discovery file or started as a child from
 * the resources tree; each window holds one attachment to it, whose token
 * and event stream stay in this process. The Server starts first, beside
 * the daemon, and the process ends through one bounded quit.
 */
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync, unwatchFile, watch, watchFile, type FSWatcher } from 'node:fs';
import { freemem } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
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
  type MenuItemConstructorOptions,
  type Streams,
  type WebContents,
} from 'electron';
import {
  APP_ID_PATTERN,
  PLATFORM_NAMES,
  mediaTypeOf,
  themeColor,
  type SensorRequest,
  type TriggerState,
  type ViewAppearance,
} from '@hearthscale/contract';
import {
  FIXED_COMMANDS,
  SIDE_BUTTONS,
  comboOf,
  commandIn,
  takesFromPages,
} from '../shared/commands.ts';
import { readKeybindings } from '../shared/keybindings.ts';
import type { Notice } from '../shared/notice.ts';
import { BUILT_IN } from '../shared/palette.ts';
import { readAppearance } from '../shared/preference.ts';
import { manifestOf, readSheets, type ThemeDir } from '../shared/theme.ts';
import { covered, onCover, whileDialog, windowAsks } from './cover.ts';
import { Daemon } from './daemon.ts';
import { platformDataRoot } from './data-root.ts';
import { registerEditMenu } from './edit-menu.ts';
import { registerFiles } from './files.ts';
import { registerFormPictures } from './form-pictures.ts';
import { isViewProxy, ViewNetwork } from './view-network.ts';
import { ViewDevices } from './devices.ts';
import { holdPermissions } from './permissions.ts';
import { AppStorage } from './app-storage.ts';
import { registerViews } from './views.ts';
import { WebCredentials, contactOf } from './web-credentials.ts';
import { AdBlocking } from './ad-blocking.ts';
import { DarkPages } from './dark-pages.ts';
import { BrowserChoice } from './browser-choice.ts';
import { FileDefaults } from './file-defaults.ts';
import { SYSTEM_APP } from '../shared/system-app.ts';
import { WebSurfaces } from './web-surfaces.ts';
import { sendPageInput } from './page-input.ts';
import { Telemetry } from './telemetry.ts';
import { answer, hear, setShellPage } from './window-channels.ts';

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
  // The copy of the documentation this build carries, which Help reads.
  {
    scheme: 'hs-docs',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
  {
    scheme: SERVER_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
]);
import { LoginStart } from './login-start.ts';
import { platform } from './platform/index.ts';
import { ServerApp, serverTarget } from './server-app.ts';
import { Overlays } from './overlays.ts';
import { SERVER_SCHEME, ServerWindows, type ManagedServer } from './server-windows.ts';
import { ViewWindows } from './view-windows.ts';
import { ComputerSensors, type DisplayChoice, type SensorsShown } from './sensors.ts';
import { Helper } from './helper.ts';
import { Triggers } from './triggers.ts';
import createShotEncoder from './shot-png.ts?nodeWorker';
import { installTheme, type ThemeInstall } from './theme-install.ts';
import readExport from './conversation-export.ts?nodeWorker';
import type { ConversationExport, ExportAnswer } from './conversation-export.ts';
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
  platform.programFile('hearthp'),
);
/** The client's native helper, which a development run starts from the
 *  release build of `apps/helper` where cargo wrote it. */
const HELPER = join(
  app.isPackaged
    ? join(RESOURCES, 'helper')
    : join(import.meta.dirname, '..', '..', '..', 'helper', 'target', 'release'),
  platform.programFile('hearthscale-helper'),
);
/** Hearthscale's own programs, which no program trigger hears: this
 *  client with its Electron processes, the helper, and the folders that
 *  hold only Hearthscale's programs: the platform's with its workers and
 *  the Server's. The helper adds the folder of the sandbox helper's
 *  copies itself. */
const OWN_PROGRAMS = [process.execPath, HELPER, dirname(PLATFORM), join(RESOURCES, 'inference')];
/** The documentation this build carries: the Markdown twins, the
 *  manifest and the pictures of the site's build, which a development run
 *  reads where the site's build wrote them. */
const DOCS = app.isPackaged
  ? join(RESOURCES, 'docs')
  : join(import.meta.dirname, '..', '..', '..', 'landing', 'dist', 'docs');
/** The views' sandbox proxy pages, which the main build carries beside
 *  itself from the design system's build. */
const VIEW_PROXY = join(import.meta.dirname, 'view-host');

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

/** The system's caption buttons over the grab bar, their symbols in the
 *  caption ink unless the page draws them. */
function captionOverlay(symbol: string) {
  return {
    color: TRANSPARENT,
    symbolColor: platform.caption === 'page' ? TRANSPARENT : symbol,
    height: CAPTION_HEIGHT,
  };
}

function isManagedServer(value: unknown): value is ManagedServer {
  const held = value as Partial<ManagedServer> | null;
  return typeof held?.id === 'string' && typeof held.name === 'string';
}

async function start(): Promise<void> {
  const dataDir = join(platform.productRoot(), 'desktop');

  // The files every Hearthscale surface on the machine shares (appearance,
  // themes, keybindings, updates) sit in the shared folder beside the
  // client's; the daemon owns its own data root.
  const sharedDir = join(platform.productRoot(), PLATFORM_NAMES.sharedFolder);
  const themesDir = join(sharedDir, 'themes');
  await mkdir(dataDir, { recursive: true });
  await mkdir(themesDir, { recursive: true });
  const loginStart = new LoginStart(platform, join(dataDir, 'login.json'));
  await loginStart.load();
  answer('hs:login', () => loginStart.state());
  answer('hs:login:set', (_event, patch: { launch?: unknown; minimized?: unknown }) =>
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
    join(RESOURCES, 'inference', platform.serverProgram),
    join(sharedDir, 'server-startup.json'),
  );
  await serverApp.initialize();
  stopsOnFailure.push(() => serverApp.stop());
  answer('hs:server:state', () => serverApp.current());
  answer('hs:server:retry', () => serverApp.retry());
  hear('hs:server:show', (_event, target: unknown) => {
    serverApp.show(serverTarget(target));
  });
  answer('hs:server:automatic', () => serverApp.getAutomatic());
  answer('hs:server:set-automatic', (_event, on: boolean) => serverApp.setAutomatic(on));

  const daemon = new Daemon({ program: PLATFORM, dev: !app.isPackaged });
  protocol.handle('hs-asset', (request) =>
    daemon.assetResponse(new URL(request.url).hostname, request.headers.get('range')),
  );
  await daemon.start();
  stopsOnFailure.unshift(() => daemon.stop(() => {}));

  // Electron ends a process whose last window closed unless something
  // listens; the tray's Quit is what stops this one.
  app.on('window-all-closed', () => {});
  registerEditMenu();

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
  // `hs-docs://copy/docs/<path>` is the file at `<path>` in the copy. The
  // shell's page is a file, whose origin is no one's, so every origin may
  // read the copy, which holds only what the site publishes.
  protocol.handle('hs-docs', async (request) => {
    const missing = () => new Response(null, { status: 404 });
    const { pathname } = new URL(request.url);
    let path: string;
    try {
      path = decodeURIComponent(pathname);
    } catch {
      return missing();
    }
    const file = resolve(DOCS, `.${path.replace(/^\/docs\//, '/')}`);
    if (!pathname.startsWith('/docs/') || !file.startsWith(`${DOCS}${sep}`)) return missing();
    const body = await readFile(file).catch(() => null);
    if (!body) return missing();
    return new Response(body, {
      headers: { 'content-type': mediaTypeOf(file), 'access-control-allow-origin': '*' },
    });
  });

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
    const colourway = folder ? readSheets(themeDirs, folder) : null;
    const css = colourway && colourway.problems.length === 0 ? colourway[scheme] : null;
    return {
      bg: (css && themeColor(css, 'bg')) ?? BUILT_IN[scheme].bg,
      symbol: (css && themeColor(css, 'capt')) ?? BUILT_IN[scheme].capt,
      source: appearance.scheme,
    };
  };
  const { bg, symbol, source } = frameColors();

  const serverWindows = new ServerWindows({
    relay: (server, path, request, signal) => daemon.serverResponse(server, path, request, signal),
    appearance: () => {
      const appearance = readAppearance(sharedDir);
      const worn = (scheme: 'light' | 'dark') => {
        const folder = appearance[scheme];
        if (!folder) return null;
        const sheets = readSheets(themeDirs, folder);
        return { folder, sheet: sheets && sheets.problems.length === 0 ? sheets[scheme] : null };
      };
      return { scheme: appearance.scheme, light: worn('light'), dark: worn('dark') };
    },
    background: () => frameColors().bg,
    icon: join(RESOURCES, 'icon.png'),
  });
  hear('hs:server:show-remote', (_event, server: unknown) => {
    if (isManagedServer(server)) serverWindows.show(server);
  });
  hear('hs:server:managed', (_event, servers: unknown) => {
    if (Array.isArray(servers)) serverWindows.keep(servers.filter(isManagedServer));
  });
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
    ...(platform.caption === 'traffic-lights'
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
  // is refused and window.open is denied, but for the windows of the apps'
  // views that the page fills itself; only the dev server or the built
  // index the shell loads may be the top document.
  win.webContents.on('will-navigate', (event, url) => {
    const dev = process.env.ELECTRON_RENDERER_URL;
    const allowed = dev ? url.startsWith(dev) : url.startsWith('file://');
    if (!allowed) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(
    (details) => viewWindows.opening(details) ?? { action: 'deny' },
  );
  win.webContents.on('did-create-window', (child, details) =>
    viewWindows.created(child, details.frameName),
  );
  setShellPage(win.webContents);
  /** Shows the window and gives it the focus. */
  const bringUp = () => {
    win.show();
    win.focus();
  };

  // Set once the quit begins; from then on nothing in this process starts
  // work of its own or touches the window it is about to destroy.
  let quitting = false;
  /** What the quit stops at once, before it waits for anything. */
  const halts: (() => void)[] = [() => serverWindows.closeAll()];

  // A renderer that is gone, by a crash or for want of memory, loads the
  // window again.
  win.webContents.on('render-process-gone', (_event, details) => {
    if (quitting) return;
    console.log(`the window's renderer is gone (${details.reason}); loading it again`);
    win.webContents.reload();
  });

  await daemon.setWindow(win.webContents);
  const telemetry = await Telemetry.load(join(dataDir, 'telemetry'), () => daemon.windowClient());
  // A Server that comes up hears the installation's id.
  serverApp.onChange((state) => {
    if (state.kind === 'running' || state.kind === 'attached') telemetry.serverUp();
    if (!quitting && !win.isDestroyed()) win.webContents.send('hs:server:changed', state);
  });
  answer('hs:telemetry:state', () => telemetry.state());
  answer('hs:telemetry:share', (_event, on: unknown) => telemetry.setSharing(on === true));
  hear('hs:telemetry:record', (_event, recorded: unknown) => telemetry.fromWindow(recorded));
  hear('hs:telemetry:account', (_event, hint: unknown) => {
    telemetry.accountMoved(
      hint === 'onboarding' || hint === 'account' || hint === 'providers' || hint === 'signed_out'
        ? hint
        : null,
    );
  });
  telemetry.onChange(() => {
    if (!quitting && !win.isDestroyed()) win.webContents.send('hs:telemetry:changed');
  });
  telemetry.start(win);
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
  const webSurfaces = new WebSurfaces({ daemon, window: win, adBlocking, sharedDir });
  await webSurfaces.start();
  const credentials = new WebCredentials({ window: win, profile: app.getPath('userData') });
  const appStorage = new AppStorage({
    daemon,
    dataDir,
    clearWeb: async (id) => {
      await webSurfaces.clear(id, { cookies: true, cache: true });
      for (const login of credentials.list(id))
        credentials.remove(id, login.origin, login.username);
      credentials.setContact(id, null);
      await webSurfaces.setFolder(id, null);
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
  const helper = new Helper(HELPER, OWN_PROGRAMS);
  halts.push(() => helper.stop());
  const devices = new ViewDevices({
    session: session.defaultSession,
    shell: win.webContents,
    client: () => daemon.windowClient(),
    helper,
    declared: (app) => viewNetwork.declared(app),
  });
  holdPermissions(
    session.defaultSession,
    win.webContents,
    (contents) => viewWindows.hosts(contents),
    (app) => viewNetwork.declared(app),
    (permission, app) => devices.heard(permission, app),
  );
  // The window page tells each change of the grants, a device the person
  // took back from an app among them.
  hear('hs:devices:grants', () => void devices.reload());
  registerFiles(win, daemon);
  registerFormPictures();
  registerViews(win, daemon);

  // Keys pressed while a guest page or a frame inside the window, an app's
  // view, has the focus fire the shell's bindings too: this process reads
  // the input before the page or the frame does and hands a bound
  // combination to the shell as its command; every other key reaches the
  // page or the view. The window's own document hears its keys itself. The
  // shell's own writes of the bindings file say so; a change made there by
  // hand is read at the next launch.
  let bindings = readKeybindings(sharedDir);
  hear('hs:keybindings', () => {
    bindings = readKeybindings(sharedDir);
  });
  let current = FIXED_COMMANDS;
  hear<[string[]]>('hs:commands', (_event, ids) => {
    current = new Set(ids);
  });
  /** The combination of a key press, or null for anything but a key
   *  going down. */
  const pressed = (input: Electron.Input) =>
    input.type === 'keyDown' && !quitting
      ? comboOf({
          code: input.code,
          control: input.control,
          shift: input.shift,
          alt: input.alt,
          meta: input.meta,
        })
      : null;
  /** Fires the shell's command a press is bound to; answers whether it
   *  did. */
  const relayKey = (event: Electron.Event, input: Electron.Input): boolean => {
    const combo = pressed(input);
    const command = combo ? commandIn(bindings, combo, current) : null;
    if (!command) return false;
    event.preventDefault();
    win.webContents.send('hs:command', command);
    return true;
  };
  /** The keys each app's views take from the app's pages. */
  const pageKeys = new Map<string, Set<string>>();
  /** The one popup window each page has open, by the page's contents id. */
  const pagePopups = new Map<number, BrowserWindow>();
  /** The page that opened each popup, by the popup's contents id. */
  const popupOpeners = new Map<number, number>();
  /** The size a page asks its popup to have, inside the work area of the
   *  screen the shell is on; a size the page does not name is left to
   *  Electron. */
  const popupSize = (features: string) => {
    const area = screen.getDisplayMatching(win.getBounds()).workArea;
    const asked = (key: string, most: number) => {
      const value = Number(new RegExp(`(?:^|,)\\s*${key}\\s*=\\s*(\\d+)`, 'i').exec(features)?.[1]);
      return Number.isFinite(value) ? { [key]: Math.min(Math.max(value, 200), most) } : {};
    };
    return { ...asked('width', area.width), ...asked('height', area.height) };
  };
  win.webContents.on('before-input-event', (event, input) => {
    if (win.webContents.focusedFrame?.parent) relayKey(event, input);
  });
  /** A frame or a guest page takes the pointer's own events, so a side button
   *  pressed over one reaches neither the window's document nor its window;
   *  this process hears the press first and names it to the shell, with the
   *  pointer's place in the window, since the event's own place is the frame's. */
  const relaySideButton = (_event: Electron.Event, mouse: Electron.MouseInputEvent) => {
    if (mouse.type !== 'mouseDown' || quitting) return;
    // The side buttons arrive as `back` and `forward`, which Electron's
    // types leave out.
    const { button } = mouse as { button?: string };
    if (button !== 'back' && button !== 'forward') return;
    const pointer = screen.getCursorScreenPoint();
    const content = win.getContentBounds();
    win.webContents.send(
      'hs:side-button',
      SIDE_BUTTONS[button],
      pointer.x - content.x,
      pointer.y - content.y,
    );
  };
  win.webContents.on('before-mouse-event', relaySideButton);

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
    const owner = webSurfaces.appFor(contents.session);
    contents.on('before-input-event', (event, input) => {
      if (relayKey(event, input)) return;
      const combo = pressed(input);
      if (!combo || !owner || !pageKeys.get(owner)?.has(combo)) return;
      event.preventDefault();
      win.webContents.send('hs:web-key', contents.id, combo);
    });
    if (owner) darkPages.attach(owner, contents);
    contents.on('before-mouse-event', relaySideButton);
    // An app's web page navigates within the hosts its app declares. A
    // popup it opens with a size of its own, as a sign-in does, opens as a
    // window on the page's partition that keeps the page as its opener and
    // closes with it. The shell builds that window: of what the page asks
    // for, only the size stands, kept on the screen; the window has a
    // frame, closes, stays in the taskbar, never covers the shell's cards
    // and names the site it shows in its title. A page has one popup at a
    // time. Any other window it asks for goes to the shell, which may open
    // its address in a tab.
    contents.setWindowOpenHandler(({ url, disposition, features }) => {
      if (quitting || !/^https?:\/\//i.test(url)) return { action: 'deny' };
      if (disposition !== 'new-window') {
        win.webContents.send('hs:web-window', contents.id, url);
        return { action: 'deny' };
      }
      const open = pagePopups.get(contents.id);
      if (open && !open.isDestroyed()) {
        open.focus();
        return { action: 'deny' };
      }
      return {
        action: 'allow',
        createWindow: (options) => {
          // Electron hands the page's new contents in the options, which
          // its types leave out.
          const { webContents } = options as { webContents?: Electron.WebContents };
          const popup = new BrowserWindow({
            ...popupSize(features),
            ...(webContents && { webContents }),
            show: true,
            frame: true,
            closable: true,
            minimizable: true,
            resizable: true,
            modal: false,
            alwaysOnTop: false,
            fullscreen: false,
            kiosk: false,
            skipTaskbar: false,
            transparent: false,
            opacity: 1,
            autoHideMenuBar: true,
            title: new URL(url).origin,
            webPreferences: {
              ...options.webPreferences,
              sandbox: true,
              contextIsolation: true,
              nodeIntegration: false,
            },
          });
          const opened = popup.webContents;
          const named = () => {
            if (!popup.isDestroyed()) popup.setTitle(new URL(opened.getURL() || url).origin);
          };
          popup.on('page-title-updated', (event) => event.preventDefault());
          opened.on('did-navigate', named);
          pagePopups.set(contents.id, popup);
          popupOpeners.set(opened.id, contents.id);
          popup.once('closed', () => {
            if (pagePopups.get(contents.id) === popup) pagePopups.delete(contents.id);
            popupOpeners.delete(opened.id);
          });
          opened.setWindowOpenHandler(() => ({ action: 'deny' }));
          if (owner) darkPages.attach(owner, opened);
          return opened;
        },
      };
    });
  });
  // An OS notification the window asks for, an app's own prefixed with the
  // app's name; a click opens the conversation, the app's settings page or
  // the place in the app it names, and a button opens its https: address or
  // calls the app through the platform. Each one shown is held until it is
  // clicked or the person closes it: a notification the garbage collector
  // took hears no click, and one that timed out can still be clicked in the
  // system's list.
  const notifications = new Set<Notification>();
  hear('hs:notify', (_event, notice: Notice) => {
    if (quitting || !Notification.isSupported()) return;
    const shown = win.isVisible() && !win.isMinimized();
    if (notice.whileHidden && shown) return;
    console.log(
      `notify: "${String(notice.title)}"${notice.session ? ` for ${notice.session}` : ''}`,
    );
    const buttons = Array.isArray(notice.buttons) ? notice.buttons.slice(0, 2) : [];
    const notification = new Notification({
      title: String(notice.title),
      body: String(notice.body),
      ...(buttons.length > 0 && {
        actions: buttons.map((b) => ({ type: 'button' as const, text: String(b.title) })),
      }),
    });
    const session = notice.session;
    if (typeof session === 'string' && /^[0-9a-f-]{36}$/i.test(session)) {
      notification.on('click', () => {
        if (quitting) return;
        console.log(`notify: clicked, opening ${session}`);
        bringUp();
        win.webContents.send('hs:open-session', session);
      });
    }
    const appId = notice.app;
    if (typeof appId === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(appId)) {
      notification.on('click', () => {
        if (quitting) return;
        console.log(`notify: clicked, opening the page of ${appId}`);
        bringUp();
        win.webContents.send('hs:open-app-page', appId);
      });
    }
    const open = notice.open;
    if (open && /^[a-z0-9][a-z0-9-]*$/.test(String(open.app))) {
      notification.on('click', () => {
        if (quitting) return;
        console.log(`notify: clicked, opening ${open.app} ${open.surface}`);
        bringUp();
        win.webContents.send('hs:open-surface', open);
      });
    }
    notification.on('action', (details) => {
      if (quitting) return;
      const index = details.actionIndex;
      const button = buttons[index];
      if (!button) return;
      if (button.url !== undefined) {
        if (URL.canParse(button.url) && new URL(button.url).protocol === 'https:') {
          void shell.openExternal(button.url);
        }
        return;
      }
      if (typeof notice.notice === 'string') {
        console.log(`notify: button ${index} of ${notice.notice} pressed, calling the app`);
        void daemon
          .windowClient()
          ?.notices.press(notice.notice, index)
          .catch((e: unknown) => console.error(`notify: the button reached no app: ${String(e)}`));
      }
    });
    notifications.add(notification);
    const release = () => notifications.delete(notification);
    notification.on('click', release);
    notification.on('action', release);
    notification.on('close', (details) => {
      if (details.reason !== 'timedOut') release();
    });
    notification.on('failed', release);
    notification.show();
  });

  // The shell owns every shortcut, so no application menu exists: one
  // would register accelerators under the hidden title bar.
  Menu.setApplicationMenu(null);
  win.setMenuBarVisibility(false);

  // A folder or a file opened in the system's own app: the themes, icons
  // and fonts folders, a file of a conversation. shell.openPath resolves
  // to an empty string on success, an error message otherwise.
  answer('hs:open-path', (_event, path: string) => shell.openPath(path));

  // A folder the person picks for a grant or a session root: the picker
  // is the consent, so the path goes straight to the platform.
  answer('hs:pick-folder', async () => {
    const picked = await whileDialog(dialog.showOpenDialog(win, { properties: ['openDirectory'] }));
    return picked.canceled ? null : (picked.filePaths[0] ?? null);
  });
  // A coding tool on a model of the model API, in the default terminal
  // app, in a folder the person picks here: the platform names the program
  // and its arguments that start it. The program gets the data root of the
  // platform this window attaches to in the terminal's own commands, since
  // the terminal takes no variable of this process. Null when the person
  // cancels the pick.
  answer('hs:model-api:open', async (_event, tool: string, model: string) => {
    const picked = await whileDialog(dialog.showOpenDialog(win, { properties: ['openDirectory'] }));
    const cwd = picked.canceled ? undefined : picked.filePaths[0];
    if (cwd === undefined) return null;
    const client = daemon.windowClient();
    if (!client) throw new Error('The platform is not running.');
    const launch = await client.modelApi.launch(tool, model);
    const refusal = await platform.openTerminal({
      cwd,
      program: launch.program,
      args: launch.args,
      env: { [PLATFORM_NAMES.dataRootVariable]: platformDataRoot() },
    });
    return refusal ?? 'opened';
  });
  // One file the person picks for a request that asks for a file, by the
  // same consent.
  answer('hs:pick-file', async () => {
    const picked = await whileDialog(dialog.showOpenDialog(win, { properties: ['openFile'] }));
    return picked.canceled ? null : (picked.filePaths[0] ?? null);
  });
  // The conversations of a data export the person picks, read in a worker
  // thread: an export may be large, and this thread routes the window's
  // input.
  answer('hs:read-conversation-export', async () => {
    const picked = await whileDialog(
      dialog.showOpenDialog(win, {
        properties: ['openFile'],
        filters: [{ name: 'ChatGPT or Claude data export', extensions: ['zip', 'json'] }],
      }),
    );
    const path = picked.canceled ? null : picked.filePaths[0];
    if (!path) return null;
    return new Promise<ConversationExport>((resolve, reject) => {
      const reader = readExport({ workerData: path });
      reader.once('message', (reply: ExportAnswer) =>
        'read' in reply ? resolve(reply.read) : reject(new Error(reply.failed)),
      );
      reader.once('error', (e: Error & { code?: string }) =>
        reject(
          e.code === 'ERR_WORKER_OUT_OF_MEMORY'
            ? new Error('This export is too large to read on this device.')
            : e,
        ),
      );
      reader.once('exit', () => reject(new Error('The export could not be read.')));
    });
  });
  // A theme from the Marketplace, checked and put under the themes folder.
  answer('hs:theme-install', async (_event, entry: ThemeInstall) => {
    await installTheme(themesDir, entry);
    telemetry.record({
      event: 'package_installed',
      properties: {
        package_id: entry.id,
        kind: 'theme',
        version: entry.version,
        package_source: 'marketplace',
      },
    });
  });
  // The surface's half of a connector's or an app's sign-in: this process
  // owns the loopback listeners the browser comes back to, one per
  // sign-in, by its redirect address; the daemon owns discovery, the
  // verifier and the redemption. A listener takes only its `/callback`
  // and closes once the browser came back, ten minutes after it opened,
  // when the window closes it, or when the window's page that opened it
  // goes.
  type Landing = { code?: string; state?: string; iss?: string; error?: string } | null;
  const loopbacks = new Map<string, { landed: Promise<Landing>; close: () => void }>();
  const closeLoopbacks = () => {
    for (const loopback of loopbacks.values()) loopback.close();
  };
  win.webContents.on('render-process-gone', closeLoopbacks);
  win.webContents.on('did-start-navigation', (details) => {
    if (details.isMainFrame && !details.isSameDocument) closeLoopbacks();
  });
  answer('hs:oauth-loopback', async () => {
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
  answer(
    'hs:oauth-callback',
    (_event, redirectUri: string) => loopbacks.get(redirectUri)?.landed ?? null,
  );
  answer('hs:oauth-close', (_event, redirectUri: string) => {
    loopbacks.get(redirectUri)?.close();
  });

  /** An app's id as the window names it; null for anything else. */
  const appId = (value: unknown): string | null =>
    typeof value === 'string' && APP_ID_PATTERN.test(value) ? value : null;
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
  answer('hs:browser-capture', async (_event, id: unknown) => {
    const contents = browserPage(id);
    if (!contents) return null;
    const image = await contents.capturePage();
    return image.toPNG().toString('base64');
  });
  answer('hs:browser-input', async (_event, id: unknown, op: unknown, args: unknown) => {
    const contents = browserPage(id);
    if (!contents) return 'the page is gone';
    return sendPageInput(contents, op, args).catch((e: unknown) =>
      e instanceof Error ? e.message : String(e),
    );
  });
  // The machine's free memory, and what one surface that loads again
  // holds: the memory of the processes that hold the window's views, each
  // with its proxy, and web pages, shared out over those surfaces; null
  // while none is mounted.
  answer('hs:surface-memory', () => {
    if (quitting) return null;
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
  answer('hs:surface-picture', async (_event, rect: unknown) => {
    if (quitting) return null;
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
  answer('hs:web-device', (_event, id: unknown, device: unknown) => {
    const contents = browserPage(id);
    if (!contents) return;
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
  answer('hs:web-clear', async (_event, owner: unknown, what: unknown) => {
    const id = appId(owner);
    if (!id) return;
    const w = (what ?? {}) as Record<string, unknown>;
    await webSurfaces.clear(id, { cookies: w.cookies === true, cache: w.cache === true });
  });
  /** Whether a contents is a page of an app in this window: a guest of
   *  the window, or a popup one of them opened. */
  const appPage = (contents: WebContents) =>
    contents.hostWebContents === win.webContents || popupOpeners.has(contents.id);
  // A page's sign-in form sends its password, and a frame of a page asks
  // for the passwords of its own origin: each told by the frame the
  // message came from, never by the message.
  const signInPage = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) => {
    const contents = event.sender;
    const owner = webSurfaces.appFor(contents.session);
    const origin = event.senderFrame?.origin ?? '';
    return owner && appPage(contents) && /^https?:\/\//.test(origin)
      ? { app: owner, origin, contents: contents.id }
      : null;
  };
  ipcMain.on('hs:web-credential', (event, body: unknown) => {
    const page = signInPage(event);
    const { username, password } = (body ?? {}) as Record<string, unknown>;
    if (!page || quitting || typeof username !== 'string' || typeof password !== 'string') return;
    if (!password) return;
    // A popup has no tab: its password is offered in the tab of the page
    // that opened it.
    const shownIn = popupOpeners.get(page.contents) ?? page.contents;
    try {
      credentials.offer(page.app, shownIn, page.origin, username, password);
    } catch (e) {
      console.error(`the keychain did not answer: ${e instanceof Error ? e.message : String(e)}`);
    }
  });
  ipcMain.handle('hs:web-fill', (event) => {
    const page = signInPage(event);
    return page ? credentials.fill(page.app, page.origin) : [];
  });
  // A page's contact details reach only its top frame, never a frame it
  // embeds.
  ipcMain.handle('hs:web-contact-fill', (event) => {
    const page = signInPage(event);
    return page && event.senderFrame?.parent === null ? credentials.contact(page.app) : null;
  });
  // The local storage a page's app declares for its origin, which the
  // page's preload sets before the page's own scripts run.
  ipcMain.on('hs:web-storage', (event) => {
    const contents = event.sender;
    const owner = webSurfaces.appFor(contents.session);
    event.returnValue =
      owner && appPage(contents) ? webSurfaces.storage(owner, event.senderFrame?.origin ?? '') : {};
  });
  // The icon of an app's page, for its tab.
  answer('hs:web-icon', (_event, owner: unknown, url: unknown) => {
    const id = appId(owner);
    return id && typeof url === 'string' ? webSurfaces.icon(id, url) : null;
  });
  // What the window asks of an app's passwords: the list of origins and
  // accounts, a save of one a page sent, a removal, an import.
  answer('hs:web-passwords', (_event, owner: unknown) => {
    const id = appId(owner);
    return id ? credentials.list(id) : [];
  });
  answer('hs:web-password-save', (_event, owner: unknown, offer: unknown) => {
    const id = appId(owner);
    if (id && typeof offer === 'string') {
      credentials.save(id, offer);
    }
  });
  answer('hs:web-password-remove', (_event, owner: unknown, origin: unknown, username: unknown) => {
    const id = appId(owner);
    if (id && typeof origin === 'string' && typeof username === 'string') {
      credentials.remove(id, origin, username);
    }
  });
  answer('hs:web-contact', (_event, owner: unknown) => {
    const id = appId(owner);
    return id ? credentials.contact(id) : null;
  });
  answer('hs:web-set-contact', (_event, owner: unknown, contact: unknown) => {
    const id = appId(owner);
    if (!id) return;
    if (contact === null) {
      credentials.setContact(id, null);
      return;
    }
    const kept = contactOf(contact);
    if (!kept) throw new Error('contact details are an object of words');
    credentials.setContact(id, kept);
  });
  answer('hs:web-passwords-import', async (_event, owner: unknown) => {
    const id = appId(owner);
    if (!id) return null;
    const picked = await whileDialog(
      dialog.showOpenDialog(win, {
        properties: ['openFile'],
        filters: [{ name: 'Passwords export', extensions: ['csv'] }],
      }),
    );
    const file = picked.canceled ? undefined : picked.filePaths[0];
    return file ? credentials.import(id, await readFile(file, 'utf8')) : null;
  });
  // The person's pick of a browser, the app the window names as their
  // browser now, and ad blocking and dark pages in that app's pages.
  answer('hs:browser-pick', () => browser.pick());
  answer('hs:browser-set-pick', async (_event, pick: unknown) => {
    if (pick === null || pick === SYSTEM_APP || appId(pick)) {
      await browser.setPick(pick as string | null);
    }
  });
  // The person's default app for each kind of file, by its extension.
  answer('hs:file-defaults', () => fileDefaults.all());
  answer('hs:file-default-set', async (_event, kind: unknown, choice: unknown) => {
    if (
      typeof kind === 'string' &&
      /^\.[a-z0-9]+$/.test(kind) &&
      (choice === null || choice === SYSTEM_APP || appId(choice))
    ) {
      await fileDefaults.set(kind, choice as string | null);
    }
  });
  answer('hs:browser-app', async (_event, owner: unknown) => {
    if (owner === null || appId(owner)) {
      if (await browser.setBrowser(owner as string | null)) {
        adBlocking.applyAll();
        darkPages.applyAll();
      }
    }
  });
  answer('hs:web-ad-blocking', (_event, owner: unknown) => {
    const id = appId(owner);
    return id ? adBlocking.state(id) : null;
  });
  answer('hs:web-set-ad-blocking', async (_event, owner: unknown, on: unknown) => {
    const id = appId(owner);
    if (id && browser.isBrowser(id)) {
      await adBlocking.set(on === true);
    }
  });
  answer('hs:web-dark-pages', (_event, owner: unknown) => {
    const id = appId(owner);
    return id ? darkPages.state(id) : null;
  });
  answer('hs:web-set-dark-pages', async (_event, owner: unknown, on: unknown) => {
    const id = appId(owner);
    if (id && browser.isBrowser(id)) {
      await darkPages.set(on === true);
    }
  });
  // Where an app's downloads go, and a download opened, shown or
  // cancelled; only a download of that app's pages.
  answer('hs:web-downloads', (_event, owner: unknown, ask: unknown) => {
    const id = appId(owner);
    if (id) webSurfaces.setAsking(id, ask === true);
  });
  answer('hs:web-downloads-folder', (_event, owner: unknown) => {
    const id = appId(owner);
    return id ? webSurfaces.folder(id) : null;
  });
  answer('hs:web-set-downloads-folder', async (_event, owner: unknown, pick: unknown) => {
    const id = appId(owner);
    if (!id) return null;
    if (pick !== true) {
      await webSurfaces.setFolder(id, null);
      return null;
    }
    const picked = await whileDialog(
      dialog.showOpenDialog(win, {
        properties: ['openDirectory', 'createDirectory'],
        defaultPath: webSurfaces.folder(id) ?? app.getPath('downloads'),
      }),
    );
    const folder = picked.canceled ? undefined : picked.filePaths[0];
    if (folder) await webSurfaces.setFolder(id, folder);
    return webSurfaces.folder(id);
  });
  answer('hs:web-keys', (_event, owner: unknown, keys: unknown) => {
    const id = appId(owner);
    if (id && Array.isArray(keys) && keys.every((k) => typeof k === 'string')) {
      pageKeys.set(id, new Set((keys as string[]).filter(takesFromPages)));
    }
  });
  answer('hs:web-download', (_event, owner: unknown, download: unknown, action: unknown) => {
    const id = appId(owner);
    if (
      id &&
      typeof download === 'string' &&
      (action === 'open' || action === 'show' || action === 'cancel')
    ) {
      webSurfaces.act(id, download, action);
    }
  });
  // A page an agent's turn drives runs at full speed and draws while out
  // of sight, until the turn ends and it rests as a background page again.
  answer('hs:browser-awake', (_event, id: unknown, awake: unknown) => {
    browserPage(id)?.setBackgroundThrottling(awake !== true);
  });

  // A page is handed to the machine's own browser. Only the web schemes
  // travel, so a page cannot aim the shell at a file or a protocol handler.
  answer('hs:open-external', (_event, url: string) => {
    if (!/^https?:\/\//i.test(url)) return;
    return shell.openExternal(url);
  });

  // The page draws the caption symbols but never sees the pointer on them:
  // the system's buttons take those events. So the page says where its own
  // half of the bar ends and when the pointer has reached the bar, and the
  // cursor is read from here for as long as it stays; nothing polls while
  // the pointer is anywhere else.
  if (platform.caption === 'page') {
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
    hear('hs:caption-area', (_event, width: number) => {
      captionArea = width;
    });
    hear('hs:caption-near', watchCursor);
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
    answer('hs:maximized', () => win.isMaximized());
    const sendMaximized = () => win.webContents.send('hs:maximized-changed', win.isMaximized());
    win.on('maximize', sendMaximized);
    win.on('unmaximize', sendMaximized);
  }

  // The window's backing colour is main-process state: the preload applies
  // an appearance change to the page in place, but the first frame after a
  // resize paints this colour. The OS scheme flipping under `system` arrives as a
  // nativeTheme event; a settings change as a write to an appearance file.
  const recolorFrame = () => {
    const next = frameColors();
    if (nativeTheme.themeSource !== next.source) nativeTheme.themeSource = next.source;
    win.setBackgroundColor(next.bg);
    // Where the system draws the symbols, they follow the colourway too.
    if (platform.caption === 'system') win.setTitleBarOverlay(captionOverlay(next.symbol));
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
  const unhearAppearance = hear('hs:appearance', appearanceChanged);
  const appearanceFile = join(sharedDir, 'appearance.json');
  watchFile(appearanceFile, { interval: 500 }, appearanceWritten);
  halts.push(() => {
    nativeTheme.off('updated', recolorFrame);
    unhearAppearance();
    unwatchFile(appearanceFile, appearanceWritten);
    themesWatcher?.close();
    devWatcher?.close();
    wornWatcher?.close();
    clearTimeout(bounce);
  });

  // While an app captures or acts, the mark carries a red dot, which no
  // app can take off.
  const trayImage = (sensing: boolean) =>
    nativeImage.createFromPath(join(RESOURCES, platform.trayIcon(sensing)));
  const tray = new Tray(trayImage(false));
  tray.setToolTip('Hearthscale');
  let trayItems: MenuItemConstructorOptions[] = [];
  /** The apps' popovers, each an entry that opens it at the tray icon. */
  let popoverItems: MenuItemConstructorOptions[] = [];
  /** Each app and what it uses now, in words. */
  let sensing: string[] = [];
  /** Stops every capture, typing and note of this process at once, then
   *  sets the switch of Settings > Sensors. */
  const stopSensing = () => {
    sensors.stopAll();
    void daemon
      .windowClient()
      ?.sensors.setStopped(true)
      .catch((e: unknown) =>
        console.error('sensors: the stop of all did not reach the platform', e),
      );
  };
  const openSensors = () => {
    if (quitting) return;
    bringUp();
    win.webContents.send('hs:open-settings', 'sensors');
  };
  // What apps use now, each opening Settings > Sensors, and the apps' tray
  // items and popovers, sit between Open and Quit.
  const trayMenu = () => {
    const apps = [...trayItems, ...popoverItems];
    const parts: MenuItemConstructorOptions[][] = [
      ...(sensing.length > 0
        ? [
            [
              ...sensing.map((label) => ({ label, click: openSensors })),
              { label: 'Stop all sensors and actions', click: stopSensing },
            ],
          ]
        : []),
      ...(apps.length > 0 ? [apps] : []),
    ];
    return Menu.buildFromTemplate([
      {
        label: 'Open Hearthscale',
        click: bringUp,
      },
      ...parts.flatMap((part) => [{ type: 'separator' as const }, ...part]),
      ...(parts.length > 0 ? [{ type: 'separator' as const }] : []),
      { label: 'Quit Hearthscale', click: () => quit(true) },
    ]);
  };
  tray.setContextMenu(trayMenu());
  const showSensing = (uses: string[]) => {
    if (quitting) return;
    if (uses.length > 0 !== sensing.length > 0) {
      tray.setImage(trayImage(uses.length > 0));
      if (!win.isDestroyed()) platform.markTaskbar(win, uses.length > 0, RESOURCES);
    }
    sensing = uses;
    tray.setToolTip(['Hearthscale', ...uses].join('\n'));
    tray.setContextMenu(trayMenu());
  };
  const triggers = new Triggers(
    () => daemon.windowClient(),
    (items) => {
      trayItems = items;
      if (!quitting) tray.setContextMenu(trayMenu());
    },
    helper,
    (unregistered) => {
      if (!quitting && !win.isDestroyed()) {
        win.webContents.send('hs:triggers:unregistered', unregistered);
      }
    },
  );
  answer('hs:triggers:set', (_event, states: TriggerState[]) => triggers.set(states));
  answer('hs:triggers:suspend', (_event, on: unknown, recorded: unknown) =>
    triggers.suspend(on === true, recorded === true),
  );
  answer('hs:keyboard-rule', () => platform.keyboardRule?.installed() ?? null);
  answer('hs:keyboard-rule:remove', async () => {
    await platform.keyboardRule?.remove();
    const unregistered = await triggers.refresh();
    if (!win.isDestroyed()) win.webContents.send('hs:triggers:unregistered', unregistered);
  });
  halts.push(() => triggers.stop());
  // Linux gives no tray bounds, which Electron answers as an empty
  // rectangle.
  const trayBounds = () => {
    const bounds = tray.getBounds();
    return bounds.width > 0 ? bounds : null;
  };
  const overlays = new Overlays(trayBounds);
  // The windows of the apps' views outside this one: their views over
  // other programs, and the popovers of the tray's menu.
  const viewWindows = new ViewWindows({
    shell: win,
    trayBounds,
    client: () => daemon.windowClient(),
    // Each entry names its app, as a tray item does.
    popovers: (placed) => {
      popoverItems = placed.map(({ app, appName, surface, title }) => ({
        label: `${appName}: ${title}`,
        click: () => {
          if (covered()) bringUp();
          else viewWindows.openPopover(app, surface);
        },
      }));
      if (!quitting) tray.setContextMenu(trayMenu());
    },
  });
  // A new attachment of the window, or the daemon's stop, ends the views
  // the window showed on the attachment before.
  daemon.onAttachment(() => viewWindows.closeAll('the window attached to the platform again'));
  hear('hs:overlay:appearance', (_event, appearance: ViewAppearance) => overlays.wear(appearance));
  hear('hs:overlay:cover', (_event, asks: unknown) => windowAsks(asks === true));
  onCover((on) => {
    overlays.cover(on);
    viewWindows.cover(on);
  });
  const sensors = new ComputerSensors(
    platform,
    () => daemon.windowClient(),
    overlays,
    viewWindows,
    helper,
    win.webContents,
  );
  // Electron refuses a request answered with null, which its types leave
  // out.
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) =>
    (callback as (streams: Streams | null) => void)(sensors.displayFor(request)),
  );
  answer('hs:sensors:report', () => sensors.report());
  answer('hs:sensors:display', (_event, choice: DisplayChoice) => sensors.expectDisplay(choice));
  // A page that is out of sight runs its timers once a second at most, and
  // the pictures of a window or the camera follow the interval an app
  // names.
  hear('hs:sensors:pictures', (_event, running: unknown) => {
    if (!quitting) win.webContents.setBackgroundThrottling(running !== true);
  });
  answer('hs:region-locale', () => platform.regionLocale());
  answer('hs:sensors:perform', (_event, request: SensorRequest) => sensors.perform(request));
  hear('hs:sensors:shown', (_event, shown: SensorsShown) => {
    if (shown.stopped) sensors.stopAll();
    showSensing(shown.uses);
  });
  halts.push(() => sensors.stopAll());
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
    await Promise.all([
      daemon
        .stop(options.onDraining)
        .catch((e: unknown) => console.error('shutdown: the platform did not close cleanly', e)),
      telemetry.close(),
    ]);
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

  // macOS opens a running app again, or answers its Dock icon, with
  // `activate` in place of a second instance.
  app.on('activate', () => {
    if (!quitting) bringUp();
  });
  // A link that arrives before the shell listens waits for it.
  let pendingLink: string | null = null;
  let shellListening = false;
  const openLink = (url: string) => {
    bringUp();
    if (shellListening) win.webContents.send('hs:open-url', url);
    else pendingLink = url;
  };
  hear('hs:open-url-ready', () => {
    shellListening = true;
    if (pendingLink) {
      win.webContents.send('hs:open-url', pendingLink);
      pendingLink = null;
    }
  });
  if (app.isPackaged) app.setAsDefaultProtocolClient(SCHEME);
  const launchLink = linkIn(process.argv);
  if (launchLink) openLink(launchLink);
  handOff = (link) => {
    if (quitting) return;
    if (link) openLink(link);
    else bringUp();
  };
  for (const link of handedOff.splice(0)) handOff(link);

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
    // A worker encodes each capture, so a capture never holds up the
    // window's input; a capture waits while the one before it is written.
    const encoder = createShotEncoder({});
    let writing = false;
    encoder.on('message', () => {
      writing = false;
    });
    const capture = async () => {
      if (writing) return;
      writing = true;
      try {
        const image = await win.capturePage();
        if (image.isEmpty()) {
          writing = false;
          return;
        }
        const scaleFactor = screen.getDisplayMatching(win.getBounds()).scaleFactor;
        const { width, height } = image.getSize(scaleFactor);
        const pixels = image.toBitmap({ scaleFactor });
        encoder.postMessage({ width, height, pixels, path: shot }, [pixels.buffer as ArrayBuffer]);
      } catch {
        writing = false;
      }
    };
    const shots = setInterval(() => {
      void capture();
    }, 2500);
    halts.push(() => {
      clearInterval(shots);
      void encoder.terminate();
    });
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
  stopsOnFailure.length = 0;
}

/** What a start that fails stops before the process ends: the daemon it
 *  started or attached to, then the Server it started. */
const stopsOnFailure: (() => Promise<void>)[] = [];

/** What another start of the client, or macOS, hands over before the
 *  window exists, in order: a link, or null for a start that carries
 *  none; and the way the window takes one once it does. */
const handedOff: (string | null)[] = [];
let handOff: ((link: string | null) => void) | null = null;
const handOver = (link: string | null) => {
  if (handOff) handOff(link);
  else handedOff.push(link);
};

/** The scheme other programs open the client through. */
const SCHEME = 'hearthscale';

/** The `hearthscale://` address among a launch's arguments, if any. */
function linkIn(argv: string[]): string | null {
  return argv.find((arg) => arg.startsWith(`${SCHEME}://`)) ?? null;
}

platform.nameForNotifications(build.appId);

// The permissions policy `focus-without-user-activation`, which every
// view's frame sets to 'none': the frame takes the keyboard focus only
// right after the person's own click or key press in it, so a view that
// calls focus() on its own cannot take the keys typed into the shell or
// another tile.
app.commandLine.appendSwitch('enable-blink-features', 'BlockingFocusWithoutUserActivation');

// One client per user: a second start hands off to the running one, which
// brings its window forward. A start that fails says why and ends, so no
// process without a window keeps the lock.
if (platform.startsAgainForChromium()) app.exit(0);
else if (app.requestSingleInstanceLock()) {
  app.on('second-instance', (_event, argv) => handOver(linkIn(argv)));
  app.on('open-url', (event, url) => {
    event.preventDefault();
    handOver(url);
  });
  app
    .whenReady()
    .then(start)
    .catch(async (e: unknown) => {
      dialog.showErrorBox(
        'Hearthscale',
        `Hearthscale could not start.\n\n${e instanceof Error ? e.message : String(e)}`,
      );
      for (const stop of stopsOnFailure) {
        await stop().catch((failed: unknown) => console.error('a part did not stop', failed));
      }
      app.exit(1);
    });
} else app.quit();
