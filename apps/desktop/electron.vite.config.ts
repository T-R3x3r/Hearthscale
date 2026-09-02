import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

/**
 * Main and preload bundle the workspace packages (they ship TypeScript
 * source, which plain Node cannot load). Electron, the native keychain,
 * and the sandbox runtime stay external: the last two carry binaries the
 * bundler cannot inline — the sandbox helper resolves its vendored
 * `srt-win.exe` relative to its own node_modules location.
 *
 * The renderer's dep-optimizer cache lives outside the repo: Dropbox holds
 * file locks that make vite's cache-directory renames fail with EBUSY.
 */
export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        external: ['@napi-rs/keyring', '@anthropic-ai/sandbox-runtime'],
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
      },
    },
  },
  renderer: {
    cacheDir: join(process.env.LOCALAPPDATA ?? '.', 'hearthscale-vite'),
    plugins: [react()],
  },
});
