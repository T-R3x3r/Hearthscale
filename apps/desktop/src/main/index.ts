/**
 * Electron main process: the harness host. It boots the session server on
 * an ephemeral loopback port with a per-run token, hands both to the
 * renderer through the preload script, and opens the window. The renderer
 * is a client of the session API — no product data crosses Electron IPC.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { watchFile } from 'node:fs';
import { join } from 'node:path';
import {
  BrowserWindow,
  Menu,
  app,
  dialog,
  ipcMain,
  nativeImage,
  nativeTheme,
  screen,
  shell,
} from 'electron';
import { loadTheme, readAppearance, themeColor } from '../shared/appearance.ts';
import type { TierBundle } from '@hearthscale/contract';
import {
  FolderGrants,
  LoopbackProvider,
  PluginHost,
  connectMcpServers,
  filePolicy,
  startServer,
  type McpConnections,
} from '@hearthscale/harness';
import { chatHarness } from './chat.ts';
import { loadPlatform } from './platform/platform.ts';

/** The bundle's chat model is the harness's model — there is no model
 *  menu — and its utility model, where one exists, folds summaries. */
async function resolveModels(
  provider: LoopbackProvider,
): Promise<{ model: string; summaryModel: string; contextTokens: number }> {
  const res = await fetch(`${provider.baseUrl}/control/bundle`);
  if (!res.ok) throw new Error(`bundle: HTTP ${res.status}`);
  const bundle = (await res.json()) as TierBundle;
  const chat = bundle.models.find((m) => m.role === 'chat');
  if (!chat) throw new Error('the installed bundle has no chat model');
  const utility = bundle.models.find((m) => m.role === 'utility');
  return {
    model: chat.id,
    summaryModel: (utility ?? chat).id,
    contextTokens: chat.contextLength,
  };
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
  await mkdir(dataDir, { recursive: true });

  // Themes and plugins install once for every Hearthscale app on the
  // machine; `shared` sits beside each app's own data directory.
  const sharedDir = join(dataDir, '..', 'shared');
  await mkdir(join(sharedDir, 'themes'), { recursive: true });
  await mkdir(join(sharedDir, 'plugins'), { recursive: true });

  const provider = new LoopbackProvider();
  let models: { model: string; summaryModel: string; contextTokens: number };
  try {
    await provider.hello();
    models = await resolveModels(provider);
  } catch (e) {
    dialog.showErrorBox(
      'Hearthscale',
      `The Hearthscale inference client is not reachable on this computer.\n\n${
        e instanceof Error ? e.message : String(e)
      }`,
    );
    app.quit();
    return;
  }

  const grants = new FolderGrants(join(dataDir, 'grants.json'));
  await grants.load();

  // A broken MCP config or a server that will not start must not keep the
  // app from opening; it is reported and the session runs without it.
  let mcp: McpConnections = { tools: [], close: async () => {} };
  try {
    mcp = await connectMcpServers(join(dataDir, 'mcp.json'));
    if (mcp.tools.length) console.log(`mcp: ${mcp.tools.map((t) => t.definition.name).join(', ')}`);
  } catch (e) {
    console.warn(`mcp: ${e instanceof Error ? e.message : e}`);
  }

  const harness = chatHarness(provider, dataDir);
  harness.tools.push(...mcp.tools);

  const plugins = new PluginHost(sharedDir, { provider, controlUrl: provider.baseUrl });
  await plugins.init();

  const token = randomUUID();
  const server = await startServer({
    harnesses: [harness],
    plugins,
    provider,
    policy: filePolicy(grants),
    grants,
    ...models,
    dataDir,
    port: 0,
    token,
  });
  console.log(`harness server on http://127.0.0.1:${server.port}`);

  // Quit waits briefly for the server and MCP children so running turns
  // settle and persist; a hung close must still not trap the user in a
  // zombie process.
  app.on('window-all-closed', () => {
    void Promise.race([
      Promise.all([server.close(), mcp.close()]),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]).finally(() => app.quit());
  });

  // The preload script re-reads appearance from these paths. They travel as
  // environment variables because Windows re-parses a child's command line,
  // which mangles argv entries containing spaces.
  process.env.HEARTHSCALE_DATA_DIR = dataDir;
  process.env.HEARTHSCALE_SHARED_DIR = sharedDir;

  // The window paints its background before the renderer resolves the
  // palette; matching it here is what keeps the first frame from flashing
  // the wrong scheme. A community theme pins the scheme to its base, and
  // its own token values color the frame and the caption-button overlay.
  const frameColors = () => {
    const appearance = readAppearance(sharedDir, dataDir);
    const theme = appearance.theme ? loadTheme(sharedDir, appearance.theme) : null;
    const scheme =
      theme?.base ??
      (appearance.scheme === 'system'
        ? nativeTheme.shouldUseDarkColors
          ? 'dark'
          : 'light'
        : appearance.scheme);
    return {
      bg: (theme && themeColor(theme.css, 'bg')) ?? (scheme === 'dark' ? '#0b0b0c' : '#eef0f2'),
      symbol: (theme && themeColor(theme.css, 'capt')) ?? (scheme === 'dark' ? '#46484e' : '#b0b5be'),
      source: (theme?.base ?? (appearance.scheme === 'system' ? 'system' : appearance.scheme)) as
        | 'system'
        | 'light'
        | 'dark',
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
    icon: join(import.meta.dirname, '../../resources/icon.png'),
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
      additionalArguments: [`--harness-port=${server.port}`, `--harness-token=${token}`],
      // The right panel's browser view renders through <webview>.
      webviewTag: true,
      // ESM preloads need the sandbox off; context isolation stays on and
      // is the boundary that matters.
      sandbox: false,
    },
  });
  // The default application menu was invisible under the hidden title bar
  // but still alive — accelerators registered, structures resident. The
  // shell owns every shortcut, so no menu exists at all.
  Menu.setApplicationMenu(null);
  win.setMenuBarVisibility(false);

  // The Files view's "open with the system app" action. shell.openPath
  // resolves to an empty string on success, an error message otherwise.
  ipcMain.handle('hs:open-path', (_event, path: string) => shell.openPath(path));

  // The icon the machine itself shows for a thing, so a PDF or an archive
  // in this app looks like the one in the file manager.
  //
  // Two calls, because they answer different questions. For a file the
  // association is what matters, and getFileIcon reads it from the
  // extension alone without touching the disk. It cannot answer for a
  // folder at all — a folder has no extension, and what comes back is
  // whatever that empty lookup lands on. The shell's own image for the
  // item does answer, and honours the marks a desktop puts on its special
  // folders.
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
  ipcMain.handle('hs:file-icon', async (_event, path: string, isDir: boolean) => {
    if (isDir) return folderImage(path);
    const icon = await app.getFileIcon(path, { size: 'normal' });
    return icon.isEmpty() ? null : icon.toDataURL();
  });

  // The panel's browser hands a page to the machine's own browser. Only
  // the web schemes travel, so a page cannot aim the shell at a file or a
  // protocol handler.
  ipcMain.handle('hs:open-external', (_event, url: string) => {
    if (!/^https?:\/\//i.test(url)) return;
    return shell.openExternal(url);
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

  // A page inside the panel takes the pointer's own events, so the window
  // never sees the side buttons pressed over one — the window's
  // `app-command` does not fire at all, and the guest does not walk its own
  // history either. The guest's input stream is where they surface, named
  // `back` and `forward`, which the declared button union does not carry.
  // Only the panel's visible tab can be under the pointer, so the page half
  // says which way to go and the page decides whose history moves.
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
  };
  nativeTheme.on('updated', recolorFrame);
  // The settings surface says so the moment it writes; the watchers still
  // cover a change made by another app on the machine.
  ipcMain.on('hs:appearance', recolorFrame);
  for (const file of [join(sharedDir, 'appearance.json'), join(dataDir, 'appearance.json')]) {
    watchFile(file, { interval: 500 }, recolorFrame);
  }

  if (process.env.ELECTRON_RENDERER_URL) {
    await win.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    await win.loadFile(join(import.meta.dirname, '../renderer/index.html'));
  }

  // Headless verification hook: capture the window to the given PNG every
  // few seconds and print the API token, so a build can be checked and
  // driven without eyes on the screen. Dev-run only, off unless set.
  if (process.env.HEARTHSCALE_SHOT) {
    console.log(`verification token: ${token}`);
    win.webContents.on('console-message', (event) => {
      console.log(`[renderer:${event.level}] ${event.message}`);
    });
    setInterval(async () => {
      const image = await win.capturePage();
      await writeFile(process.env.HEARTHSCALE_SHOT!, image.toPNG());
    }, 2500);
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

app.whenReady().then(start);
