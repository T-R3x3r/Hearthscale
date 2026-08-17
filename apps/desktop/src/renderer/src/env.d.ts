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
  };
}
