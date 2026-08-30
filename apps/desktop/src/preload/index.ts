/**
 * The renderer's one bridge: where the session server listens, the token to
 * speak to it, the machine's appearance preference with the selected
 * community theme already read from disk, and the appearance controls the
 * settings surface needs. Everything else the renderer does goes over that
 * HTTP API, exactly like every other surface.
 */
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { contextBridge, ipcRenderer } from 'electron';
import { loadTheme, readAppearance, type Scheme } from '../shared/appearance.ts';

function arg(name: string): string {
  const prefix = `--${name}=`;
  return process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length) ?? '';
}

const sharedDir = process.env.HEARTHSCALE_SHARED_DIR ?? '';
const dataDir = process.env.HEARTHSCALE_DATA_DIR ?? '';
const appearance = readAppearance(sharedDir, dataDir);

// The system's caption buttons are drawn over the page but outside it, so
// only the page is told how much of the grab bar is left to it. The main
// process needs that edge to know when the pointer is on those buttons.
const CAPTION_HEIGHT = 42;

interface OverlayGeometry {
  getTitlebarAreaRect: () => DOMRect;
  addEventListener: (type: 'geometrychange', listener: () => void) => void;
}
const wco = (navigator as Navigator & { windowControlsOverlay?: OverlayGeometry })
  .windowControlsOverlay;
if (wco) {
  // The rect is empty until the page has a layout, so the load is the
  // first moment worth reporting.
  const report = () => ipcRenderer.send('hs:caption-area', wco.getTitlebarAreaRect().width);
  wco.addEventListener('geometrychange', report);
  window.addEventListener('load', report);
  // The page loses sight of the pointer the moment it crosses onto those
  // buttons, so while it is anywhere in the grab bar the main process is
  // kept nudged to watch the cursor itself.
  let nudged = 0;
  window.addEventListener('mousemove', (event) => {
    if (event.clientY >= CAPTION_HEIGHT || Date.now() - nudged < 150) return;
    nudged = Date.now();
    ipcRenderer.send('hs:caption-near');
  });
}

contextBridge.exposeInMainWorld('hearthscale', {
  harnessUrl: `http://127.0.0.1:${arg('harness-port')}`,
  token: arg('harness-token'),
  /** The OS family, for the grab bar's per-OS layout. */
  platform: process.platform,
  /** Opens a file with the OS default application. Resolves to an empty
   *  string on success, an error message otherwise. */
  openPath: (path: string): Promise<string> => ipcRenderer.invoke('hs:open-path', path),
  appearance: {
    scheme: appearance.scheme,
    theme: appearance.theme ? loadTheme(sharedDir, appearance.theme) : null,
  },
  /** A community theme's manifest and stylesheet, for switching in place. */
  loadTheme: (name: string) => loadTheme(sharedDir, name),
  /** Theme folder names that carry a loadable manifest and stylesheet. */
  listThemes: (): string[] => {
    try {
      return readdirSync(join(sharedDir, 'themes'), { withFileTypes: true })
        .filter((f) => f.isDirectory() && loadTheme(sharedDir, f.name) !== null)
        .map((f) => f.name);
    } catch {
      return [];
    }
  },
  /** Writes the machine-shared appearance preference; the caller reloads
   *  to apply it. `theme: null` selects the built-in look. */
  setAppearance: (next: { scheme: Scheme; theme: string | null }): void => {
    writeFileSync(join(sharedDir, 'appearance.json'), JSON.stringify(next, null, 2));
    ipcRenderer.send('hs:appearance');
  },
});
