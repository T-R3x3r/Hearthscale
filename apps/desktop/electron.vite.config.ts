import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

/**
 * Main and preload bundle the workspace packages (they ship TypeScript
 * source, which plain Node cannot load). Electron and the native keychain
 * stay external: the keychain carries a binary the bundler cannot inline.
 * The preloads are CommonJS: the realm's runs under the Chromium sandbox,
 * which loads no ES module preload.
 *
 * The renderer's dep-optimizer cache lives outside the repo: Dropbox holds
 * file locks that make vite's cache-directory renames fail with EBUSY.
 */
export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        external: ['@napi-rs/keyring'],
      },
    },
  },
  preload: {
    build: {
      rollupOptions: {
        input: {
          index: join(import.meta.dirname, 'src/preload/index.ts'),
          realm: join(import.meta.dirname, 'src/preload/realm.ts'),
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
