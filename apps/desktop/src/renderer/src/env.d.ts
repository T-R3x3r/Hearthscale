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
    onCaptionHover(fn: (index: number) => void): void;
    onMaximized(fn: (maximized: boolean) => void): void;
    loadTheme(name: string): { name: string; base: 'light' | 'dark'; css: string } | null;
    listThemes(): string[];
    setAppearance(next: {
      scheme: 'system' | 'light' | 'dark';
      theme: string | null;
    }): void;
  };
}

/** The Window Controls Overlay geometry: where the page's half of the grab
 *  bar ends, and when that edge moves. */
interface Navigator {
  windowControlsOverlay?: {
    getTitlebarAreaRect(): DOMRect;
    addEventListener(type: 'geometrychange', listener: () => void): void;
    removeEventListener(type: 'geometrychange', listener: () => void): void;
  };
}
