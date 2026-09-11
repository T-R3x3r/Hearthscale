import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

/**
 * Main and preload bundle the workspace packages (they ship TypeScript
 * source, which plain Node cannot load). Electron, the native keychain,
 * the sandbox runtime, the pty and the shell parser stay external: they
 * carry binaries the bundler cannot inline — the sandbox helper resolves
 * its vendored `srt-win.exe` relative to its own node_modules location,
 * the pty loads its prebuild relative to its own, and the parser and the
 * bash grammar load their wasm builds relative to theirs.
 *
 * The renderer's dep-optimizer cache lives outside the repo: Dropbox holds
 * file locks that make vite's cache-directory renames fail with EBUSY.
 */
export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        external: [
          '@napi-rs/keyring',
          '@anthropic-ai/sandbox-runtime',
          'node-pty',
          'web-tree-sitter',
          'tree-sitter-bash',
        ],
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
