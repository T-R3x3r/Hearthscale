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
import { BrowserWindow, Menu, app, dialog, ipcMain, nativeTheme, screen, shell } from 'electron';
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

/** The caption overlay paints nothing of its own, so the grab bar's glass
 *  carries straight through beneath the system's buttons. */
const TRANSPARENT = '#00000000';

/** The grab bar's height, which the overlay matches. */
const CAPTION_HEIGHT = 42;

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
      lit: (theme && themeColor(theme.css, 'text')) ?? (scheme === 'dark' ? '#ebedf2' : '#15181f'),
      source: (theme?.base ?? (appearance.scheme === 'system' ? 'system' : appearance.scheme)) as
        | 'system'
        | 'light'
        | 'dark',
    };
  };
  const { bg, symbol, source } = frameColors();
  // Chromium shades the caption buttons from its own colour provider, not from
  // the overlay colour, so its theme has to agree with the colourway or the
  // hover wash lands invisible on one of them.
  nativeTheme.themeSource = source;

  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 860,
    minHeight: 560,
    backgroundColor: bg,
    icon: join(import.meta.dirname, '../../resources/icon.png'),
    // No OS title bar; the caption buttons are the system's, drawn into the
    // grab bar as an overlay and recoloured with the colourway (macOS keeps
    // its traffic lights, which `titleBarStyle: 'hidden'` provides there).
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin'
      ? {}
      : { titleBarOverlay: { color: TRANSPARENT, symbolColor: symbol, height: CAPTION_HEIGHT } }),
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

  // Where the grab bar stops and the system's buttons begin. Only the page
  // is told this, so it reports it here and on every change.
  let captionArea = 0;
  ipcMain.on('hs:caption-area', (_event, width: number) => {
    captionArea = width;
  });

  // The window's backing color is main-process state: an appearance change
  // applies to the renderer by reload, but the first frame after a resize
  // paints this color. The OS scheme flipping under `system` arrives as a
  // nativeTheme event; a settings change as a write to an appearance file.
  // Chromium gives the close button a hover symbol of its own and leaves
  // the other two on the overlay's single color, so the pointer resting on
  // minimize or maximize lifts the group to the reading ink instead.
  let ink = frameColors();
  let captionLit = false;
  const applyOverlay = () => {
    if (process.platform === 'darwin') return;
    win.setTitleBarOverlay({
      color: TRANSPARENT,
      symbolColor: captionLit ? ink.lit : ink.symbol,
      height: CAPTION_HEIGHT,
    });
  };
  const recolorFrame = () => {
    ink = frameColors();
    if (nativeTheme.themeSource !== ink.source) nativeTheme.themeSource = ink.source;
    win.setBackgroundColor(ink.bg);
    applyOverlay();
  };
  nativeTheme.on('updated', recolorFrame);
  if (process.platform === 'win32') {
    // The pointer over the system's buttons is invisible to us: they are
    // painted outside the page, and only the maximize button is a
    // non-client area, so no window message says where the pointer is.
    // The cursor is read directly instead, for as long as it stays in the
    // bar — the frame reports it entering from outside, the page reports
    // it arriving from below.
    const WM_NCMOUSEMOVE = 0x00a0;
    let poll: ReturnType<typeof setInterval> | null = null;
    const setLit = (lit: boolean) => {
      if (lit === captionLit) return;
      captionLit = lit;
      applyOverlay();
    };
    const stop = () => {
      if (poll) clearInterval(poll);
      poll = null;
      setLit(false);
    };
    const read = () => {
      const bounds = win.getContentBounds();
      const cursor = screen.getCursorScreenPoint();
      const x = cursor.x - bounds.x;
      const y = cursor.y - bounds.y;
      if (y < 0 || y >= CAPTION_HEIGHT || x < 0 || x >= bounds.width) {
        stop();
        return;
      }
      // The strip holds minimize, maximize and close in equal parts; the
      // close button carries a hover symbol of Chromium's own.
      const button = (bounds.width - captionArea) / 3;
      setLit(x >= captionArea && x < captionArea + button * 2);
    };
    const watch = () => {
      if (!captionArea) return;
      if (!poll) poll = setInterval(read, 60);
      read();
    };
    win.hookWindowMessage(WM_NCMOUSEMOVE, watch);
    ipcMain.on('hs:caption-near', watch);
    win.on('blur', stop);
  }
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
