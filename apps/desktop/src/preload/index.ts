/**
 * The renderer's one bridge: where the session server listens, the token to
 * speak to it, and the machine's appearance preference with the selected
 * community theme already read from disk. Everything else the renderer does
 * goes over that HTTP API, exactly like every other surface.
 */
import { contextBridge } from 'electron';
import { loadTheme, readAppearance } from '../shared/appearance.ts';

function arg(name: string): string {
  const prefix = `--${name}=`;
  return process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length) ?? '';
}

const sharedDir = process.env.HEARTHSCALE_SHARED_DIR ?? '';
const dataDir = process.env.HEARTHSCALE_DATA_DIR ?? '';
const appearance = readAppearance(sharedDir, dataDir);

contextBridge.exposeInMainWorld('hearthscale', {
  harnessUrl: `http://127.0.0.1:${arg('harness-port')}`,
  token: arg('harness-token'),
  appearance: {
    scheme: appearance.scheme,
    theme: appearance.theme ? loadTheme(sharedDir, appearance.theme) : null,
  },
});
