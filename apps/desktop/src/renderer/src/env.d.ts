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

/** Exposed by the preload script; the renderer's only Electron-provided
 *  facts. Everything else arrives over the session API. */
interface Window {
  hearthscale: {
    harnessUrl: string;
    token: string;
    appearance: {
      scheme: 'system' | 'light' | 'dark';
      theme: { name: string; base: 'light' | 'dark'; css: string } | null;
    };
    platform: string;
    openPath(path: string): Promise<string>;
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
    realmShow(
      app: string,
      slot: { kind: 'main' | 'panel'; id?: string },
      bounds: { x: number; y: number; width: number; height: number },
    ): void;
    realmHide(app: string): void;
    fileIcon(path: string, isDir: boolean): Promise<string | null>;
    folderIcon(): Promise<string | null>;
    onPanelStep(fn: (direction: 'back' | 'forward') => void): () => void;
    onCaptionHover(fn: (index: number) => void): void;
    onMaximized(fn: (maximized: boolean) => void): void;
    loadTheme(name: string): { name: string; base: 'light' | 'dark'; css: string } | null;
    listThemes(): string[];
    setAppearance(next: { scheme: 'system' | 'light' | 'dark'; theme: string | null }): void;
    keybindings: Record<string, string | null>;
    setKeybindings(next: Record<string, string | null>): void;
  };
}
