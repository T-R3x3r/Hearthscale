/// <reference types="vite/client" />

/** The daemon as the main process reports it. */
type DaemonState = import('../../main/daemon.ts').DaemonState;
/** The Server app as the main process supervises it. */
type ServerAppState = import('../../main/server-app.ts').ServerAppState;
type StreamOpened = import('../../main/daemon.ts').StreamOpened;
type ThemeInstall = import('../../main/theme-install.ts').ThemeInstall;

/** An OS notification the shell asks for. */
type Notice = import('../../shared/notice.ts').Notice;

/** One frame of a streamed answer relayed from the main process. */
type StreamFrame = import('../../preload/index.ts').StreamFrame;

/** The update flow's whole state, as the main process holds it. */
type UpdateState = import('../../main/updates.ts').UpdateState;

/** A theme folder as the loader read it, its lint failures included. */
type ThemeData = import('../../shared/theme.ts').ThemeData;
type IconSetData = import('../../shared/interface.ts').IconSetData;
type FontSetData = import('../../shared/interface.ts').FontSetData;

/** A tool result a hosted view renders, and where a view sits. */
type ViewTarget = import('@hearthscale/ui').ViewTarget;
type ViewMode = import('@hearthscale/ui').ViewMode;

/** Exposed by the preload script; the renderer's only Electron-provided
 *  facts. Everything else arrives over the session API through the
 *  platform transport. */
interface Window {
  hearthscale: {
    platform: {
      request(
        method: string,
        path: string,
        body?: unknown,
      ): Promise<{ status: number; body: unknown; text: string }>;
      streamOpen(id: string, method: string, path: string, body?: unknown): Promise<StreamOpened>;
      upload(
        path: string,
        bytes: Uint8Array,
        mediaType: string,
      ): Promise<{ status: number; body: unknown; text: string }>;
      uploadFile(
        path: string,
        session: string,
      ): Promise<{ status: number; body: unknown; text: string }>;
      streamAbort(id: string): void;
      onStream(fn: (id: string, frame: StreamFrame) => void): () => void;
      daemon(): Promise<DaemonState>;
      onDaemon(fn: (state: DaemonState) => void): () => void;
      restartDaemon(): Promise<DaemonState>;
    };
    platformName: string;
    appearance: {
      scheme: 'system' | 'light' | 'dark';
      theme: string | null;
      light: string | null;
      dark: string | null;
      glass: number;
      uiSize: number;
      chatSize: number;
      icons: string | null;
      font: string | null;
    };
    /** What a preference wears on each of its five axes, read from disk. */
    theme(prefs: Window['hearthscale']['appearance']): {
      theme: ThemeData | null;
      light: string | null;
      dark: string | null;
      icons: IconSetData | null;
      font: FontSetData | null;
    };
    openPath(path: string): Promise<string>;
    openExternal(url: string): Promise<void>;
    files: {
      icon(name: string): Promise<string | null>;
      folderIcon(path: string): Promise<string | null>;
      defaultApp(path: string): Promise<string | null>;
      preview(app: string, path: string): Promise<string | null>;
      stat(path: string): Promise<{ size: number; dir: boolean } | null>;
      picture(path: string): Promise<string | null>;
      pathOf(file: File): string | null;
      save(asset: string, name: string): Promise<boolean>;
      open(asset: string, name: string): Promise<boolean>;
    };
    home: string;
    docsOrigin: string;
    realm: {
      catalogue(entries: { id: string; name: string; version: string }[]): void;
      onPanel(
        fn: (request: {
          app: string;
          action: 'open' | 'close';
          id: string;
          key?: string;
          title?: string;
        }) => void,
      ): () => void;
    };
    views: {
      bind(guest: number, target: ViewTarget, mode: ViewMode): void;
    };
    notify(notice: Notice): void;
    onOpenSession(fn: (session: string) => void): () => void;
    pickFolder(): Promise<string | null>;
    pickFile(): Promise<string | null>;
    pickFiles(): Promise<string[]>;
    oauthLoopback(): Promise<string>;
    oauthCallback(): Promise<{ code?: string; state?: string; iss?: string } | null>;
    browserCapture(webContentsId: number): Promise<string | null>;
    hbNavigate(
      sessionId: string,
      url: string,
    ): Promise<{ url: string; title: string; wcId: number }>;
    hbExec(
      sessionId: string,
      code: string,
    ): Promise<{ result: unknown; url: string; title: string; wcId: number }>;
    hbClose(sessionId: string): Promise<void>;
    server: {
      state(): Promise<ServerAppState>;
      onState(fn: (state: ServerAppState) => void): () => void;
    };
    serverRetry(): Promise<void>;
    showServer(model?: string): void;
    serverAutomatic(): Promise<boolean>;
    setServerAutomatic(on: boolean): Promise<boolean>;
    updateState(): Promise<UpdateState>;
    updateCheck(): Promise<UpdateState>;
    updateDownload(): Promise<UpdateState>;
    updateInstall(): Promise<UpdateState>;
    updateAuto(on: boolean): Promise<UpdateState>;
    onUpdateChanged(fn: (state: UpdateState) => void): () => void;
    onQuit(fn: (running: number | null) => void): () => void;
    onCommand(fn: (command: string) => void): () => void;
    onPanelStep(fn: (step: 'back' | 'forward') => void): () => void;
    onCaptionHover(fn: (index: number) => void): void;
    onMaximized(fn: (maximized: boolean) => void): void;
    onboardingSeen(): Record<string, number | boolean>;
    markOnboardingSeen(key: string, value: number | boolean): void;
    readTheme(folder: string): ThemeData | null;
    listThemes(): ThemeData[];
    userThemes(): string[];
    installTheme(entry: ThemeInstall): Promise<void>;
    deleteTheme(folder: string): void;
    onThemesChanged(fn: () => void): () => void;
    onOpenUrl(fn: (url: string) => void): () => void;
    themesDir: string;
    iconsDir: string;
    fontsDir: string;
    listIconSets(): string[];
    loadIconSet(folder: string): IconSetData | null;
    listFontSets(): string[];
    loadFontSet(folder: string): FontSetData | null;
    saveColourway(name: string, lightAccent: string, darkAccent: string): string;
    previewColourwayCss(
      name: string,
      lightAccent: string,
      darkAccent: string,
    ): { folder: string; name: string; light: string; dark: string };
    setAppearance(next: {
      scheme: 'system' | 'light' | 'dark';
      theme: string | null;
      light: string | null;
      dark: string | null;
      glass: number;
      uiSize: number;
      chatSize: number;
      icons: string | null;
      font: string | null;
    }): void;
    setZoom(factor: number): void;
    zoomFactor(): number;
    keybindings: Record<string, string | null>;
    setKeybindings(next: Record<string, string | null>): void;
  };
}
