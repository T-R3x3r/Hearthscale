import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

/**
 * Main and preload bundle all dependencies (the workspace packages ship
 * TypeScript source, which plain Node cannot load); only Electron itself
 * stays external.
 *
 * The renderer's dep-optimizer cache lives outside the repo: Dropbox holds
 * file locks that make vite's cache-directory renames fail with EBUSY.
 */
export default defineConfig({
  main: {},
  preload: {
    build: {
      rollupOptions: {
        input: {
          index: join(import.meta.dirname, 'src/preload/index.ts'),
          realm: join(import.meta.dirname, 'src/preload/realm.ts'),
        },
      },
    },
  },
  renderer: {
    cacheDir: join(process.env.LOCALAPPDATA ?? '.', 'hearthscale-vite'),
    plugins: [react()],
  },
});
