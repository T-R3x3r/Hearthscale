import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

/**
 * Main and preload bundle the workspace packages (they ship TypeScript
 * source, which plain Node cannot load). Electron and every `dependencies`
 * entry stay external, electron-vite's default; the native keychain and
 * koffi carry binaries the bundler cannot inline. The window's preload is
 * CommonJS, which main loads as `index.cjs`.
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
    build: {
      rollupOptions: {
        input: {
          index: join(import.meta.dirname, 'src/preload/index.ts'),
        },
        output: { format: 'cjs' },
      },
    },
  },
  renderer: {
    plugins: [react()],
  },
});
