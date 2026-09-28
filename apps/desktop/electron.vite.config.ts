import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'electron-vite';

/** The Chromium sandbox loads a preload as one file and nothing that file
 *  requires, so a module two preloads share is bundled into each of them:
 *  a relative import made from under `src/preload` resolves to a copy
 *  named for the preload that made it, and the bundler keeps the copies
 *  apart. */
function inlinePerPreload(): Plugin {
  const owner = /[\\/]src[\\/]preload[\\/]([^\\/?]+)\.ts(?:\?preload=([^&]+))?$/;
  return {
    name: 'inline-per-preload',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      const from = importer ? owner.exec(importer) : null;
      if (!from || !source.startsWith('.')) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (!resolved || resolved.external) return null;
      return `${resolved.id}?preload=${from[2] ?? from[1]}`;
    },
  };
}

/**
 * Main and preload bundle the workspace packages (they ship TypeScript
 * source, which plain Node cannot load). Electron and every `dependencies`
 * entry stay external, electron-vite's default; the native keychain and
 * koffi carry binaries the bundler cannot inline. The preloads are
 * CommonJS: the realm's and the view host's run under the Chromium
 * sandbox, which loads no ES module preload.
 *
 * The renderer's dep-optimizer cache lives outside the repo: Dropbox holds
 * file locks that make vite's cache-directory renames fail with EBUSY.
 */
export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        external: ['@napi-rs/keyring', 'koffi'],
      },
    },
  },
  preload: {
    plugins: [inlinePerPreload()],
    build: {
      rollupOptions: {
        input: {
          index: join(import.meta.dirname, 'src/preload/index.ts'),
          realm: join(import.meta.dirname, 'src/preload/realm.ts'),
          'view-host': join(import.meta.dirname, 'src/preload/view-host.ts'),
        },
        output: { format: 'cjs' },
      },
    },
  },
  renderer: {
    cacheDir: join(process.env.LOCALAPPDATA ?? '.', 'hearthscale-vite'),
    plugins: [react()],
  },
});
