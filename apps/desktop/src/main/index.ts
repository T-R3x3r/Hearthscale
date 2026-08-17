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
import { BrowserWindow, app, dialog, nativeTheme } from 'electron';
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
      bg: (theme && themeColor(theme.css, 'bg')) ?? (scheme === 'dark' ? '#010409' : '#f8f7f4'),
      symbol:
        (theme && themeColor(theme.css, 'fg2')) ?? (scheme === 'dark' ? '#8b9ab4' : '#5a6579'),
    };
  };
  const { bg, symbol } = frameColors();

  const win = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 760,
    minHeight: 520,
    backgroundColor: bg,
    icon: join(import.meta.dirname, '../../resources/icon.png'),
    // No OS title bar; the native caption buttons overlay the renderer's
    // top-right corner and the renderer reserves a drag strip under them.
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: bg, symbolColor: symbol, height: 32 },
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.mjs'),
      additionalArguments: [`--harness-port=${server.port}`, `--harness-token=${token}`],
      // ESM preloads need the sandbox off; context isolation stays on and
      // is the boundary that matters.
      sandbox: false,
    },
  });
  win.setMenuBarVisibility(false);

  // The overlay is main-process state: an appearance change applies to the
  // renderer by reload, but the native frame must be recolored here. The
  // OS scheme flipping under `system` arrives as a nativeTheme event; a
  // settings change arrives as a write to one of the appearance files.
  const recolorFrame = () => {
    const colors = frameColors();
    win.setBackgroundColor(colors.bg);
    win.setTitleBarOverlay({ color: colors.bg, symbolColor: colors.symbol, height: 32 });
  };
  nativeTheme.on('updated', recolorFrame);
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
