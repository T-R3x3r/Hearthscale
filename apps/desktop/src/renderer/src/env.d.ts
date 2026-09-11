/** The right panel's browser renders through Electron's <webview>. */
declare namespace React {
  namespace JSX {
    interface IntrinsicElements {
      webview: React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        src?: string;
        allowpopups?: string;
        partition?: string;
        /** Presence enables browser plugins in the guest — Chromium's
         *  built-in PDF viewer rides this. */
        plugins?: string;
      };
    }
  }
}

/** The update flow's whole state, as the main process holds it. */
type UpdateState = import('../../main/updates.ts').UpdateState;

/** A theme folder as the loader read it, its lint failures included. */
type ThemeData = import('../../shared/theme.ts').ThemeData;
type IconSetData = import('../../shared/interface.ts').IconSetData;
type FontSetData = import('../../shared/interface.ts').FontSetData;

/** Exposed by the preload script; the renderer's only Electron-provided
 *  facts. Everything else arrives over the session API. */
interface Window {
  hearthscale: {
    harnessUrl: string;
    token: string;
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
    platform: string;
    home: string;
    openPath(path: string): Promise<string>;
    pick(kind: 'files' | 'folder'): Promise<string[]>;
    openExternal(url: string): Promise<void>;
    browserAuthenticated(origin: string): Promise<boolean>;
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
    connectorLogin(id: string): Promise<{ connector?: string; error?: string }>;
    sandboxSetup(): Promise<{ cancelled: boolean; status: string }>;
    serverStatus(): Promise<{
      conflict: string | null;
      stopped: { exitCode: number | null; lastLine: string } | null;
    }>;
    serverRetry(): Promise<void>;
    showServer(): void;
    updateState(): Promise<UpdateState>;
    updateCheck(): Promise<UpdateState>;
    updateDownload(): Promise<UpdateState>;
    updateInstall(): Promise<UpdateState>;
    updateAuto(on: boolean): Promise<UpdateState>;
    onUpdateChanged(fn: (state: UpdateState) => void): () => void;
    realmShow(
      app: string,
      slot: { kind: 'main' | 'panel'; id?: string; key?: string },
      bounds: { x: number; y: number; width: number; height: number },
    ): void;
    realmHide(app: string, kind: 'main' | 'panel'): void;
    onRealmPanel(
      fn: (request: {
        app: string;
        action: 'open' | 'close';
        id: string;
        key?: string;
        title?: string;
      }) => void,
    ): () => void;
    onRealmOpenSession(fn: (sessionId: string) => void): () => void;
    fileIcon(path: string, isDir: boolean, thumbnail: boolean): Promise<string | null>;
    folderIcon(): Promise<string | null>;
    onPanelStep(fn: (direction: 'back' | 'forward') => void): () => void;
    onCaptionHover(fn: (index: number) => void): void;
    onMaximized(fn: (maximized: boolean) => void): void;
    readTheme(folder: string): ThemeData | null;
    listThemes(): ThemeData[];
    userThemes(): string[];
    deleteTheme(folder: string): void;
    onThemesChanged(fn: () => void): () => void;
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
    onboardingSeen(): Record<string, number | boolean>;
    markOnboardingSeen(key: string, value: number | boolean): void;
    keybindings: Record<string, string | null>;
    setKeybindings(next: Record<string, string | null>): void;
  };
}
