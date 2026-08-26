/** The right panel's browser renders through Electron's <webview>. */
declare namespace React {
  namespace JSX {
    interface IntrinsicElements {
      webview: React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        src?: string;
        allowpopups?: string;
        partition?: string;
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
    window: { minimize(): void; maximize(): void; close(): void };
    listThemes(): string[];
    setAppearance(next: {
      scheme: 'system' | 'light' | 'dark';
      theme: string | null;
    }): void;
  };
}
