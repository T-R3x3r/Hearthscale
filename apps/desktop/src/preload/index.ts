/**
 * The shell renderer's one bridge to this machine: the platform through
 * the main process's relay, the daemon's and the Server's states, the
 * appearance, theme, keybinding and onboarding files, and what only the
 * main process can do: the pickers, file icons and saves, a data export's
 * conversations, a form card's pictures from the network, notifications,
 * a connector sign-in's loopback, a browser page's capture and waking,
 * this computer's sensors and actions, the apps' hotkeys, tray items and
 * notes, the usage events, the updates, the quit, and the window's
 * caption and zoom.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { contextBridge, ipcRenderer, webUtils, webFrame, type IpcRendererEvent } from 'electron';
import type { Answer, Mount } from '@hearthscale/client';
import type {
  ComputerReport,
  SensorRequest,
  TriggerState,
  ViewAppearance,
  WebContact,
} from '@hearthscale/contract';
import type { DaemonState, StreamFrame, StreamOpened } from '../main/daemon.ts';
import type { LoginState } from '../main/login-start.ts';
import type { TerminalRefusal } from '../main/platform/platform.ts';
import type { ServerAppState, ServerTarget } from '../main/server-app.ts';
import type { UpdateChannel, UpdateState } from '../main/updates.ts';
import type { CredentialOffer } from '../main/web-credentials.ts';
import type { DisplayChoice, SensorsShown } from '../main/sensors.ts';
import type { Unregistered } from '../main/triggers.ts';
import type { PlacedPopover, ViewPlacement } from '../main/view-windows.ts';
import type { WebDownloadNote } from '../main/web-surfaces.ts';
import { colourwayFolder, generateColourway } from '../shared/colourway.ts';
import { listSets } from '../shared/interface.ts';
import { keybindingsFile, readKeybindings } from '../shared/keybindings.ts';
import type { Appearance } from '../shared/palette.ts';
import { readAppearance } from '../shared/preference.ts';
import type { ThemeInstall } from '../main/theme-install.ts';
import type { ConversationExport } from '../main/conversation-export.ts';
import type { Notice } from '../shared/notice.ts';
import type { DesktopRecord, LinkPlace, UsageState } from '../shared/telemetry.ts';
import {
  MARKET_MARK,
  brokenMarketThemes,
  isMarketTheme,
  listThemeKinds,
  listThemes,
  marketThemes,
  readTheme,
  themeFolders,
  themePath,
  type ThemeDir,
} from '../shared/theme.ts';
import { readWornAppearance, type WornAppearance } from '../shared/worn-appearance.ts';

/** A folder or an address the main process names in the environment. */
function named(variable: string): string {
  const value = process.env[variable];
  if (!value) throw new Error(`the main process names no ${variable}`);
  return value;
}

const sharedDir = named('HEARTHSCALE_SHARED_DIR');
const appearance = readAppearance(sharedDir);
const themesDir = join(sharedDir, 'themes');
/** The theme folder a development build reads ahead of every other. */
const devTheme = process.env.HEARTHSCALE_DEV_THEME;
const themeDirs: ThemeDir[] = [
  ...(devTheme ? [{ folder: devTheme }] : []),
  themesDir,
  named('HEARTHSCALE_BUNDLED_THEMES_DIR'),
];
// The drop-in folders exist from the first run, so the buttons that open
// them always have somewhere to go.
const iconsDir = join(sharedDir, 'icons');
const fontsDir = join(sharedDir, 'fonts');
/** Which walkthroughs this install has finished: the client's own first
 *  run, and each app's introduction by the version it reached. */
const seenFile = join(sharedDir, 'onboarding.json');

function onboardingSeen(): Record<string, number | boolean> {
  try {
    return JSON.parse(readFileSync(seenFile, 'utf8')) as Record<string, number | boolean>;
  } catch {
    return {};
  }
}
for (const dir of [iconsDir, fontsDir]) mkdirSync(dir, { recursive: true });
const fontDirs = [fontsDir, named('HEARTHSCALE_BUNDLED_FONTS_DIR')];

const worn = (prefs: Appearance) => readWornAppearance(prefs, themeDirs, [iconsDir], fontDirs);

/** Whether a colourway name's folder is taken: a place themes are read
 *  from holds a folder of that name, theme or not. A name that makes no
 *  folder name takes nothing. */
const colourwayTaken = (name: string): boolean => {
  const folder = colourwayFolder(name);
  return (
    folder !== '' &&
    themeDirs.some((dir) => {
      const path = themePath(dir, folder);
      return path !== null && existsSync(path);
    })
  );
};

interface OverlayGeometry {
  getTitlebarAreaRect: () => DOMRect;
  addEventListener: (type: 'geometrychange', listener: () => void) => void;
}
const overlay =
  process.platform === 'win32'
    ? (navigator as Navigator & { windowControlsOverlay?: OverlayGeometry }).windowControlsOverlay
    : undefined;
if (overlay) {
  // Where the page's half of the grab bar ends. The rect is empty until
  // the page has a layout, so the load is the first moment worth telling.
  const report = () =>
    ipcRenderer.send(
      'hs:caption-area',
      overlay.getTitlebarAreaRect().width * webFrame.getZoomFactor(),
    );
  overlay.addEventListener('geometrychange', report);
  window.addEventListener('load', report);

  // The page never sees the pointer on the system's buttons, nor anywhere
  // on the grab bar, which is a drag region and so is hit-tested away from
  // it. A move anywhere else is the last warning it can give, and is what
  // sets the main process watching the cursor.
  let nudged = 0;
  window.addEventListener('mousemove', () => {
    if (Date.now() - nudged < 150) return;
    nudged = Date.now();
    ipcRenderer.send('hs:caption-near');
  });
}

/** The window's listeners to the offline switch, which only this window
 *  sets. */
const offlineHeard = new Set<(on: boolean) => void>();

/** Calls `fn` with the arguments of every message on a channel. Returns
 *  the way to stop listening. */
function subscribe<A extends unknown[]>(channel: string, fn: (...args: A) => void): () => void {
  const listener = (_event: IpcRendererEvent, ...args: unknown[]) => fn(...(args as A));
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.off(channel, listener);
  };
}

const bridge = {
  /** The apps' triggers this client hears, registered from the triggers
   *  the page reads; answers the triggers it could not register, and
   *  tells them again when the native helper's answer changes. */
  triggers: {
    set: (states: TriggerState[]): Promise<Unregistered[]> =>
      ipcRenderer.invoke('hs:triggers:set', states),
    onUnregistered: (fn: (unregistered: Unregistered[]) => void): (() => void) =>
      subscribe('hs:triggers:unregistered', fn),
    /** Lets go of every hotkey while the person records keys, so the
     *  keys reach the page, and registers them again after, with whether
     *  keys were recorded. */
    suspend: (on: boolean, recorded: boolean): Promise<void> =>
      ipcRenderer.invoke('hs:triggers:suspend', on, recorded),
  },
  /** The system rule that lets the person's programs read the keyboard and
   *  send keys: whether it is in, null on a system that needs none, and its
   *  removal, which asks for the person's password. */
  keyboardRule: {
    installed: (): Promise<boolean | null> => ipcRenderer.invoke('hs:keyboard-rule'),
    remove: (): Promise<void> => ipcRenderer.invoke('hs:keyboard-rule:remove'),
  },
  /** The look the window wears, which the apps' notes over other programs
   *  wear too. */
  wearOverlays: (appearance: ViewAppearance): void =>
    ipcRenderer.send('hs:overlay:appearance', appearance),
  /** Whether the window shows a request or a sheet that asks the person,
   *  during which the apps' notes and views over other programs stay out
   *  of sight. */
  coverOverlays: (covered: boolean): void => ipcRenderer.send('hs:overlay:cover', covered),
  /** The windows of the apps' views outside this one, which this page
   *  opens with `window.open` under `hs-view:<id>` and fills: what one
   *  holds, said before it opens; the size its view reports; its close,
   *  with the reason the platform hears for an overlay it did not close
   *  itself; the popovers the apps place, for the tray's menu; the tray's
   *  press of one; and a window the main process closed. */
  viewWindows: {
    expect: (id: string, placement: ViewPlacement): Promise<void> =>
      ipcRenderer.invoke('hs:view-windows:expect', id, placement),
    fit: (id: string, size: { width?: number; height?: number }): void =>
      ipcRenderer.send('hs:view-windows:fit', id, size),
    close: (id: string, reason: string | null): void =>
      ipcRenderer.send('hs:view-windows:close', id, reason),
    popovers: (placed: PlacedPopover[]): void =>
      ipcRenderer.send('hs:view-windows:popovers', placed),
    onPopover: (fn: (app: string, surface: string) => void): (() => void) =>
      subscribe('hs:view-windows:popover', fn),
    onGone: (fn: (id: string) => void): (() => void) => subscribe('hs:view-windows:gone', fn),
  },
  /** This computer's sensors and actions, which the main process serves
   *  but for the microphone, the camera, the sound the computer plays and
   *  the pictures of a window. */
  sensors: {
    report: (): Promise<Omit<ComputerReport, 'region'>> => ipcRenderer.invoke('hs:sensors:report'),
    perform: (request: SensorRequest): Promise<unknown> =>
      ipcRenderer.invoke('hs:sensors:perform', request),
    /** What the page's next `getDisplayMedia` captures: a window, or the
     *  sound the computer plays. */
    expectDisplay: (choice: DisplayChoice): Promise<void> =>
      ipcRenderer.invoke('hs:sensors:display', choice),
    /** Whether the page captures pictures, whose interval holds also while
     *  the window is out of sight. */
    pictures: (running: boolean): void => ipcRenderer.send('hs:sensors:pictures', running),
    /** What runs now, which the tray shows, and whether the person
     *  stopped all sensors, which ends every capture, watch, typing and
     *  note the main process runs. */
    shown: (shown: SensorsShown): void => ipcRenderer.send('hs:sensors:shown', shown),
  },
  /** The platform through the main process, which holds this window's
   *  attachment: one request with a JSON answer, one streamed answer, and
   *  the daemon's state with the Restart a crash bar offers. */
  platform: {
    request: (method: string, path: string, body?: unknown): Promise<Answer> =>
      ipcRenderer.invoke('hs:platform:request', method, path, body),
    streamOpen: (id: string, method: string, path: string, body?: unknown): Promise<StreamOpened> =>
      ipcRenderer.invoke('hs:platform:stream-open', id, method, path, body),
    /** Reads a file the person picked and uploads it into a session. */
    uploadFile: (path: string, session: string): Promise<Answer> =>
      ipcRenderer.invoke('hs:platform:upload-file', path, session),
    streamAbort: (id: string): void => ipcRenderer.send('hs:platform:stream-abort', id),
    onStream: (fn: (id: string, frame: StreamFrame) => void): (() => void) =>
      subscribe('hs:platform:stream', fn),
    daemon: (): Promise<DaemonState> => ipcRenderer.invoke('hs:daemon:state'),
    onDaemon: (fn: (state: DaemonState) => void): (() => void) =>
      subscribe('hs:daemon:changed', fn),
    restartDaemon: (): Promise<DaemonState> => ipcRenderer.invoke('hs:daemon:restart'),
  },
  /** The OS family, for the grab bar's per-OS layout. */
  platformName: process.platform,
  /** The person's home folder, where a terminal with no folder starts. */
  home: homedir(),
  /** Opens a folder with the OS file manager. Resolves to an empty string
   *  on success, an error message otherwise. */
  openPath: (path: string): Promise<string> => ipcRenderer.invoke('hs:open-path', path),
  /** Hands an http(s) page to the machine's default browser. */
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('hs:open-external', url),
  /** Files outside the platform: the system's icon for a file's name or a
   *  folder as a picture address, and a file of a conversation saved where
   *  the person picks or opened in the system's own app. */
  files: {
    icon: (name: string): Promise<string | null> => ipcRenderer.invoke('hs:file-icon', name),
    folderIcon: (path: string): Promise<string | null> =>
      ipcRenderer.invoke('hs:folder-icon', path),
    stat: (path: string): Promise<{ size: number; dir: boolean; real: string } | null> =>
      ipcRenderer.invoke('hs:file-stat', path),
    /** A small picture of a picture file, for its tile on the shelf. */
    picture: (path: string): Promise<string | null> => ipcRenderer.invoke('hs:file-picture', path),
    /** A BMP picture's bytes, for its conversion to a PNG. */
    bmp: (path: string): Promise<Uint8Array<ArrayBuffer>> =>
      ipcRenderer.invoke('hs:file-bmp', path),
    /** A dropped or pasted file's path on this computer; empty for one that
     *  came as bytes alone. */
    pathOf: (file: File): string | null => webUtils.getPathForFile(file) || null,
    save: (asset: string, name: string): Promise<boolean> =>
      ipcRenderer.invoke('hs:asset:save', asset, name),
    bytes: (asset: string): Promise<{ bytes: Uint8Array; mediaType: string }> =>
      ipcRenderer.invoke('hs:asset:bytes', asset),
    open: (asset: string, name: string): Promise<boolean> =>
      ipcRenderer.invoke('hs:asset:open', asset, name),
  },
  /** A form card's picture from the network, read with no redirect, as a
   *  `data:` address. */
  formPicture: (src: string): Promise<string> => ipcRenderer.invoke('hs:form-picture', src),
  /** The views the shell frames: saves a file a view hands over where the
   *  person picks; opens the system's picker for a view's app, whose pick
   *  becomes a grant and a mount; and the offline switch, which takes every
   *  declared host away from every view. */
  /** The devices the person picked for the apps' views. */
  devices: {
    /** The grants changed, a device's among them maybe. */
    grantsChanged: (): void => ipcRenderer.send('hs:devices:grants'),
  },
  views: {
    pickRoot: (
      app: string,
      purpose: string,
      shape: 'folder' | 'file',
      mode: 'read' | 'read-write',
    ): Promise<Mount | null> => ipcRenderer.invoke('hs:view:pick-root', app, purpose, shape, mode),
    offline: (): Promise<boolean> => ipcRenderer.invoke('hs:views:offline'),
    setOffline: async (on: boolean): Promise<void> => {
      await ipcRenderer.invoke('hs:views:set-offline', on);
      for (const heard of offlineHeard) heard(on);
    },
    /** Each change of the offline switch from now on; returns the way to
     *  stop listening. */
    onOffline: (fn: (on: boolean) => void): (() => void) => {
      offlineHeard.add(fn);
      return () => {
        offlineHeard.delete(fn);
      };
    },
  },
  /** The browser data of apps: the apps whose views or pages ran here;
   *  those of them the platform holds no more, neither installed nor left
   *  behind; and forgetting one, which clears its web pages' data once the
   *  window cleared its views' origin. */
  appStorage: {
    apps: (): Promise<string[]> => ipcRenderer.invoke('hs:app-storage:apps'),
    gone: (): Promise<string[]> => ipcRenderer.invoke('hs:app-storage:gone'),
    forget: (app: string): Promise<void> => ipcRenderer.invoke('hs:app-storage:forget', app),
  },
  /** An OS notification, in the person's own notification centre; a
   *  click opens its session. With `whileHidden`, it shows only while no
   *  window of the client shows. */
  notify: (notice: Notice): void => ipcRenderer.send('hs:notify', notice),
  /** The person's locale for dates and numbers, with the first day of the
   *  week and the hour cycle the system's settings state. */
  regionLocale: (): Promise<string> => ipcRenderer.invoke('hs:region-locale'),
  /** A session to open, asked by a notification click. */
  onOpenSession: (fn: (session: string) => void): (() => void) => subscribe('hs:open-session', fn),
  onOpenAppPage: (fn: (app: string) => void): (() => void) => subscribe('hs:open-app-page', fn),
  /** A settings page to open, asked by the tray menu. */
  onOpenSettings: (fn: (page: string) => void): (() => void) => subscribe('hs:open-settings', fn),
  /** A place in an app to open, asked by a notification click. */
  onOpenSurface: (
    fn: (open: { app: string; surface: string; path?: string }) => void,
  ): (() => void) => subscribe('hs:open-surface', fn),
  /** The OS folder picker; null when the person cancelled. */
  pickFolder: (): Promise<string | null> => ipcRenderer.invoke('hs:pick-folder'),
  /** The OS file picker for one file; null when the person cancelled. */
  pickFile: (): Promise<string | null> => ipcRenderer.invoke('hs:pick-file'),
  /** Asks for a folder, then starts a coding tool of the model API on one
   *  of its models in the person's default terminal app there: `opened`,
   *  or why none opened with the command line to run by hand; null when
   *  the person cancelled the pick. */
  openCodingTool: (tool: string, model: string): Promise<TerminalRefusal | 'opened' | null> =>
    ipcRenderer.invoke('hs:model-api:open', tool, model),
  /** The conversations of a ChatGPT or Claude data export the person
   *  picks; null when the person cancelled. */
  readConversationExport: (): Promise<ConversationExport | null> =>
    ipcRenderer.invoke('hs:read-conversation-export'),
  /** The OS file picker; empty when the person cancelled. */
  pickFiles: (only?: { extensions?: string[]; multiple?: boolean }): Promise<string[]> =>
    ipcRenderer.invoke('hs:pick-files', only),
  /** Starts a loopback listener a sign-in's browser page comes back to;
   *  the answer is the redirect address to hand the daemon. */
  oauthLoopback: (): Promise<string> => ipcRenderer.invoke('hs:oauth-loopback'),
  /** The query fields the browser brought to the listener at this
   *  redirect address, or null when it never came within the listener's
   *  ten minutes. */
  oauthCallback: (
    redirectUri: string,
  ): Promise<{
    code?: string;
    state?: string;
    iss?: string;
    error?: string;
  } | null> => ipcRenderer.invoke('hs:oauth-callback', redirectUri),
  /** Closes the loopback listener at this redirect address. */
  oauthClose: (redirectUri: string): Promise<void> =>
    ipcRenderer.invoke('hs:oauth-close', redirectUri),
  /** A driven tab's screenshot as base64 PNG, captured in the main
   *  process so occlusion cannot blank it. */
  browserCapture: (webContentsId: number): Promise<string | null> =>
    ipcRenderer.invoke('hs:browser-capture', webContentsId),
  /** Sends a driven tab's page a click, typed text or a key press as the
   *  person's own input; answers null once the page took it, or the words
   *  of the refusal. */
  browserInput: (
    webContentsId: number,
    op: 'click' | 'type' | 'press',
    args: Record<string, unknown>,
  ): Promise<string | null> => ipcRenderer.invoke('hs:browser-input', webContentsId, op, args),
  /** The machine's free memory and what one view frame or web page holds
   *  on average, in bytes; null when the window cannot say. */
  surfaceMemory: (): Promise<{ free: number; footprint: number | null } | null> =>
    ipcRenderer.invoke('hs:surface-memory'),
  /** A picture of a part of the window, given in the page's own pixels,
   *  small enough for a tab's hover card, as an image address; null when
   *  the window has nothing there to show. */
  surfacePicture: (rect: { x: number; y: number; width: number; height: number }) => {
    const zoom = webFrame.getZoomFactor();
    return ipcRenderer.invoke('hs:surface-picture', {
      x: rect.x * zoom,
      y: rect.y * zoom,
      width: rect.width * zoom,
      height: rect.height * zoom,
    }) as Promise<string | null>;
  },
  /** Keeps a tab's web page running at full speed and drawing while out
   *  of sight, or lets it rest as a background page again. */
  browserAwake: (webContentsId: number, awake: boolean): Promise<void> =>
    ipcRenderer.invoke('hs:browser-awake', webContentsId, awake),
  /** The Server app as supervision sees it: the standing state, then
   *  every change. Subscribing returns the way to stop listening. */
  server: {
    state: (): Promise<ServerAppState> => ipcRenderer.invoke('hs:server:state'),
    onState: (fn: (state: ServerAppState) => void): (() => void) =>
      subscribe('hs:server:changed', fn),
  },
  /** Clears the restart counter and the stop, and starts the engine. */
  serverRetry: (): Promise<void> => ipcRenderer.invoke('hs:server:retry'),
  /** Brings the Server window up, at one model's settings or at its
   *  Runtime page when named. */
  showServer: (target?: ServerTarget): void => ipcRenderer.send('hs:server:show', target),
  showRemoteServer: (server: { id: string; name: string }): void =>
    ipcRenderer.send('hs:server:show-remote', server),
  keepRemoteServers: (servers: { id: string; name: string }[]): void =>
    ipcRenderer.send('hs:server:managed', servers),
  /** Whether the client opens at sign-in and stays in the tray then;
   *  null in a development build, which the OS never starts. */
  loginStart: (): Promise<LoginState | null> => ipcRenderer.invoke('hs:login'),
  setLoginStart: (patch: Partial<LoginState>): Promise<LoginState> =>
    ipcRenderer.invoke('hs:login:set', patch),
  serverAutomatic: (): Promise<boolean> => ipcRenderer.invoke('hs:server:automatic'),
  setServerAutomatic: (on: boolean): Promise<boolean> =>
    ipcRenderer.invoke('hs:server:set-automatic', on),
  /** This installation's usage events, which the main process records,
   *  queues and sends: the switch with what waits and what left, a record
   *  of the window's own, and what the window tells of the account. */
  telemetry: {
    state: (): Promise<UsageState> => ipcRenderer.invoke('hs:telemetry:state'),
    share: (on: boolean): Promise<UsageState> => ipcRenderer.invoke('hs:telemetry:share', on),
    record: (recorded: DesktopRecord): void => ipcRenderer.send('hs:telemetry:record', recorded),
    /** A link the person started at a place, their sign-out, or null for
     *  a change of the authority log. */
    account: (hint: LinkPlace | 'signed_out' | null): void =>
      ipcRenderer.send('hs:telemetry:account', hint),
    /** Every move of the switch, the queue or the sent events. Returns the
     *  way to stop listening. */
    onChanged: (fn: () => void): (() => void) => subscribe('hs:telemetry:changed', () => fn()),
  },
  /** The update flow, whose whole state the main process holds: the
   *  standing answer, the three actions, and the automatic check's
   *  toggle. Each action answers with the state it left behind; an
   *  install that starts never answers, because the app quits. */
  updateState: (): Promise<UpdateState> => ipcRenderer.invoke('hs:update:state'),
  updateCheck: (): Promise<UpdateState> => ipcRenderer.invoke('hs:update:check'),
  updateDownload: (): Promise<UpdateState> => ipcRenderer.invoke('hs:update:download'),
  updateInstall: (): Promise<UpdateState> => ipcRenderer.invoke('hs:update:install'),
  updateAuto: (on: boolean): Promise<UpdateState> => ipcRenderer.invoke('hs:update:auto', on),
  updateChannel: (channel: UpdateChannel): Promise<UpdateState> =>
    ipcRenderer.invoke('hs:update:channel', channel),
  /** Every transition, including the drain's falling count. Returns the
   *  way to stop listening. */
  onUpdateChanged: (fn: (state: UpdateState) => void): (() => void) =>
    subscribe('hs:update:changed', fn),
  /** The quit, once it has begun: first with null, then with the count of
   *  turns still finishing each time it is read. Returns the way to stop
   *  listening. */
  onQuit: (fn: (running: number | null) => void): (() => void) => subscribe('hs:quit', fn),
  /** A bound command whose keys were pressed while a guest page had the
   *  focus: an app's web page or a view. Returns the way to stop
   *  listening. */
  onCommand: (fn: (command: string) => void): (() => void) => subscribe('hs:command', fn),
  /** A web page of a view's tab asked for a window at an address: a
   *  popup, or a link it opens in a new window. The main process opens
   *  none; the page is named by its contents id. */
  onWebWindow: (fn: (contents: number, url: string) => void): (() => void) =>
    subscribe('hs:web-window', fn),
  /** Draws an app's web page as a device's screen draws it, at `fit` of
   *  its size, or as its own element again with null. */
  webDevice: (
    webContentsId: number,
    device: { width: number; height: number; scale: number; mobile: boolean; fit: number } | null,
  ): Promise<void> => ipcRenderer.invoke('hs:web-device', webContentsId, device),
  /** Clears the cookies and site storage, or the cached files, of the
   *  partition an app's web pages run on. */
  webClear: (app: string, what: { cookies: boolean; cache: boolean }): Promise<void> =>
    ipcRenderer.invoke('hs:web-clear', app, what),
  /** A page's icon as a `data:` picture for its tab, read on the app's
   *  partition; null for none. */
  webIcon: (app: string, url: string): Promise<string | null> =>
    ipcRenderer.invoke('hs:web-icon', app, url),
  /** Whether an app's downloads ask where to save them. */
  webDownloads: (app: string, ask: boolean): Promise<void> =>
    ipcRenderer.invoke('hs:web-downloads', app, ask),
  /** The folder the person picked for an app's downloads; null for the
   *  system's downloads folder. */
  webDownloadsFolder: (app: string): Promise<string | null> =>
    ipcRenderer.invoke('hs:web-downloads-folder', app),
  /** Picks the folder of an app's downloads with the system's dialog, or
   *  goes back to the system's downloads folder without `pick`; answers
   *  the folder now. */
  webSetDownloadsFolder: (app: string, pick: boolean): Promise<string | null> =>
    ipcRenderer.invoke('hs:web-set-downloads-folder', app, pick),
  /** The keys an app's views take from the app's pages. */
  webKeys: (app: string, keys: string[]): Promise<void> =>
    ipcRenderer.invoke('hs:web-keys', app, keys),
  /** A key an app's view takes, pressed while a page had the keyboard;
   *  the page is named by its contents id. */
  onWebKey: (fn: (contents: number, key: string) => void): (() => void) =>
    subscribe('hs:web-key', fn),
  /** The contact details the keychain keeps for an app's pages. */
  webContact: (app: string): Promise<WebContact | null> =>
    ipcRenderer.invoke('hs:web-contact', app),
  /** Keeps an app's contact details, or forgets them with null. */
  webSetContact: (app: string, contact: WebContact | null): Promise<void> =>
    ipcRenderer.invoke('hs:web-set-contact', app, contact),
  /** Opens, shows or cancels a download of an app's pages. */
  webDownload: (app: string, id: string, action: 'open' | 'show' | 'cancel'): Promise<void> =>
    ipcRenderer.invoke('hs:web-download', app, id, action),
  /** The person's pick of a browser: an app's id, `SYSTEM_APP` for the
   *  system's own browser, or null for none. */
  browserPick: (): Promise<string | null> => ipcRenderer.invoke('hs:browser-pick'),
  setBrowserPick: (pick: string | null): Promise<void> =>
    ipcRenderer.invoke('hs:browser-set-pick', pick),
  /** The person's default app for each kind of file, by its extension:
   *  an app's id, or `SYSTEM_APP` for the system's own app. */
  fileDefaults: (): Promise<Record<string, string>> => ipcRenderer.invoke('hs:file-defaults'),
  /** Makes a choice the default for a kind of file; null drops it. */
  setFileDefault: (kind: string, choice: string | null): Promise<void> =>
    ipcRenderer.invoke('hs:file-default-set', kind, choice),
  /** Names the app that is the person's browser now, whose pages ad
   *  blocking and dark pages act in; null for the system's browser. */
  setBrowserApp: (app: string | null): Promise<void> => ipcRenderer.invoke('hs:browser-app', app),
  /** Whether ad blocking is on in an app's pages; null unless it is the
   *  person's browser. */
  webAdBlocking: (app: string): Promise<boolean | null> =>
    ipcRenderer.invoke('hs:web-ad-blocking', app),
  webSetAdBlocking: (app: string, on: boolean): Promise<void> =>
    ipcRenderer.invoke('hs:web-set-ad-blocking', app, on),
  /** Whether an app's pages draw dark; null unless it is the person's
   *  browser. */
  webDarkPages: (app: string): Promise<boolean | null> =>
    ipcRenderer.invoke('hs:web-dark-pages', app),
  webSetDarkPages: (app: string, on: boolean): Promise<void> =>
    ipcRenderer.invoke('hs:web-set-dark-pages', app, on),
  /** The origins and accounts the keychain keeps an app's passwords for. */
  webPasswords: (app: string): Promise<{ origin: string; username: string }[]> =>
    ipcRenderer.invoke('hs:web-passwords', app),
  /** Keeps a password a page of the app sent. */
  webPasswordSave: (app: string, id: string): Promise<void> =>
    ipcRenderer.invoke('hs:web-password-save', app, id),
  webPasswordRemove: (app: string, origin: string, username: string): Promise<void> =>
    ipcRenderer.invoke('hs:web-password-remove', app, origin, username),
  /** Keeps the passwords of an export file the person picks; how many,
   *  or null for a cancelled pick. */
  webPasswordsImport: (app: string): Promise<number | null> =>
    ipcRenderer.invoke('hs:web-passwords-import', app),
  /** Each password a page's sign-in form sent, without the password. */
  onWebPassword: (fn: (offer: CredentialOffer) => void): (() => void) =>
    subscribe('hs:web-credential', fn),
  /** Each download of an app's pages as it starts, moves and ends. */
  onWebDownload: (fn: (note: WebDownloadNote) => void): (() => void) =>
    subscribe('hs:web-download', fn),
  /** A side button pressed anywhere in the window: its combination and the
   *  pointer's place. Returns the way to stop listening. */
  onSideButton: (fn: (combo: string, x: number, y: number) => void): (() => void) =>
    subscribe('hs:side-button', fn),
  /** Which of the system's caption buttons the pointer is on, counting
   *  from the left of the strip; -1 for none. Returns the way to stop
   *  listening. */
  onCaptionHover: (fn: (index: number) => void): (() => void) => subscribe('hs:caption-hover', fn),
  /** Whether the window fills the screen, for the restore glyph: the
   *  standing answer first, then every change. Returns the way to stop
   *  listening. */
  onMaximized: (fn: (maximized: boolean) => void): (() => void) => {
    const stop = subscribe('hs:maximized-changed', fn);
    void ipcRenderer.invoke('hs:maximized').then(fn);
    return stop;
  },
  /** The appearance preference as the file holds it at boot. */
  appearance,
  /** What a preference wears, read from disk: the five axes at once. */
  theme: (prefs: Appearance): WornAppearance => worn(prefs),
  /** One theme folder, problems and all, for a tile that names them. */
  readTheme: (folder: string) => readTheme(themeDirs, folder),
  /** Every theme folder: a development build's own first, then the
   *  user's, then the bundled. */
  listThemes: () => listThemes(themeDirs),
  /** Every theme folder's name and the pickers that offer it, read no
   *  further than its manifests and sheets. */
  listThemeKinds: () => listThemeKinds(themeDirs),
  /** Only the folders in the user's themes folder, which may be removed. */
  userThemes: () => themeFolders(themesDir),
  /** Whether the user's theme folder of this name is a theme the
   *  Marketplace put in place, its manifest whole. */
  marketTheme: (folder: string): boolean => isMarketTheme(themesDir, folder),
  /** The user's themes the Marketplace put in place, with their versions. */
  marketThemes: () => marketThemes(themesDir),
  /** The user's folders the Marketplace put in place whose manifest does
   *  not make a theme of them, each with why. */
  brokenThemes: () => brokenMarketThemes(themesDir),
  /** Whether a folder of the person's own holds this name in the user's
   *  themes folder, theme or not; a Marketplace install never replaces it. */
  themeFolderTaken: (folder: string): boolean =>
    existsSync(join(themesDir, folder)) && !existsSync(join(themesDir, folder, MARKET_MARK)),
  /** A theme from the catalogue, checked and put under the themes folder. */
  installTheme: (entry: ThemeInstall): Promise<void> =>
    ipcRenderer.invoke('hs:theme-install', entry),
  /** Removes a theme folder of the user's themes folder, named by its own
   *  name alone. */
  deleteTheme: (folder: string): void => {
    if (!folder || folder !== basename(folder) || folder === '.' || folder === '..') {
      throw new Error(`"${folder}" names no theme folder`);
    }
    rmSync(join(themesDir, folder), { recursive: true, force: true });
  },
  /** Every change under the themes folder or inside the worn theme: the
   *  main process watches, the renderer re-reads. Returns the way to stop
   *  listening. */
  onThemesChanged: (fn: () => void): (() => void) => subscribe('hs:themes', () => fn()),
  /** A `hearthscale://` address the machine handed the client, from a
   *  link elsewhere. Subscribing also asks for one that arrived before
   *  the shell was listening. Returns the way to stop listening. */
  onOpenUrl: (fn: (url: string) => void): (() => void) => {
    const stop = subscribe('hs:open-url', fn);
    ipcRenderer.send('hs:open-url-ready');
    return stop;
  },
  /** The user's themes folder, where a new one is dropped. */
  themesDir,
  /** The drop-in folders for icon sets and fonts. */
  iconsDir,
  fontsDir,
  /** The drop-in sets' folders and names, read no further than their
   *  manifests. */
  listIconSets: () => listSets([iconsDir]),
  /** The user's fonts first, then the ones that ship with the app. */
  listFontSets: () => listSets(fontDirs),
  colourwayTaken,
  /** Writes a colourway folder from one accent per scheme: the same three
   *  files a hand-authored one holds. Returns the folder name. A taken
   *  folder is refused. */
  saveColourway: (name: string, lightAccent: string, darkAccent: string): string => {
    const folder = colourwayFolder(name.trim());
    if (colourwayTaken(name)) throw new Error(`the folder ${folder} is taken`);
    const dir = join(themesDir, folder);
    const made = generateColourway(name.trim(), lightAccent, darkAccent);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'manifest.json'), made.manifest);
    writeFileSync(join(dir, 'light.css'), made.light);
    writeFileSync(join(dir, 'dark.css'), made.dark);
    return folder;
  },
  /** The two sheets a colourway would hold, without writing anything. */
  previewColourwayCss: (name: string, lightAccent: string, darkAccent: string) => {
    const made = generateColourway(name, lightAccent, darkAccent);
    return { light: made.light, dark: made.dark };
  },
  /** Every change of the appearance file, by this window or another
   *  surface or program: the preference as the file holds it now. Returns
   *  the way to stop listening. */
  onAppearanceChanged: (fn: (prefs: Appearance) => void): (() => void) =>
    subscribe('hs:appearance-file', () => fn(readAppearance(sharedDir))),
  /** Writes the machine-shared appearance preference; the caller applies it
   *  in place. A null colourway, icon set or font names the built-in one. */
  setAppearance: (next: Appearance): void => {
    writeFileSync(join(sharedDir, 'appearance.json'), JSON.stringify(next, null, 2));
    ipcRenderer.send('hs:appearance');
  },
  /** The interface size: Chromium's page zoom. */
  setZoom: (factor: number): void => webFrame.setZoomFactor(factor),
  onboardingSeen,
  /** Written when a sequence reaches its end, and never anywhere else. */
  markOnboardingSeen: (key: string, value: number | boolean): void => {
    writeFileSync(seenFile, JSON.stringify({ ...onboardingSeen(), [key]: value }, null, 2));
  },
  /** The keybinding overrides as the file holds them at boot. */
  keybindings: readKeybindings(sharedDir),
  /** Writes the whole override map; the renderer applies it in place, and
   *  the main process reads it again for the keys pressed in guest pages. */
  setKeybindings: (next: Record<string, string | null>): void => {
    writeFileSync(keybindingsFile(sharedDir), JSON.stringify(next, null, 2));
    ipcRenderer.send('hs:keybindings');
  },
  /** The commands that fire now, for the keys pressed in guest pages. */
  setCommands: (ids: string[]): void => ipcRenderer.send('hs:commands', ids),
};
contextBridge.exposeInMainWorld('hearthscale', bridge);

// A Blob's bytes reach the main process over a port the page posts to
// itself, which this world hands on: a message port passes no bridge. The
// main process reads the rest of the head.
const PORTED = new Set(['hs:platform:upload', 'hs:view:download']);
window.addEventListener('message', (event) => {
  const { type, ...head } = (event.data ?? {}) as { type?: unknown };
  const [port] = event.ports;
  if (event.source !== window || typeof type !== 'string' || !PORTED.has(type) || !port) return;
  ipcRenderer.postMessage(type, head, [port]);
});

/** What the shell renderer reaches as `window.hearthscale`. */
export type Bridge = typeof bridge;
