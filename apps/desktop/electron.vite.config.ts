import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'electron-vite';

/** The design system's view-host pages, carried into the main build as
 *  `view-host/` beside the main process, which serves every view from
 *  them. */
function viewHostPages(): Plugin {
  const folder = dirname(
    createRequire(import.meta.url).resolve('@hearthscale/ui/view-host/sandbox.html'),
  );
  return {
    name: 'view-host-pages',
    generateBundle() {
      for (const page of readdirSync(folder)) {
        this.emitFile({
          type: 'asset',
          fileName: `view-host/${page}`,
          source: readFileSync(join(folder, page)),
        });
      }
    },
  };
}

/**
 * Main and preload bundle the workspace packages (they ship TypeScript
 * source, which plain Node cannot load). Electron and every `dependencies`
 * entry stay external, electron-vite's default; the native keychain and
 * koffi carry binaries the bundler cannot inline. The preloads are
 * CommonJS: the window's, which main loads as `index.cjs`, and the web
 * pages', the apps' notes' and the Server windows', which run under the
 * Chromium sandbox, which loads no ES module preload.
 */
export default defineConfig({
  main: {
    plugins: [viewHostPages()],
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
          'web-page': join(import.meta.dirname, 'src/preload/web-page.ts'),
          overlay: join(import.meta.dirname, 'src/preload/overlay.ts'),
          server: join(import.meta.dirname, 'src/preload/server.ts'),
        },
        output: { format: 'cjs' },
      },
    },
  },
  renderer: {
    plugins: [react()],
    build: {
      rollupOptions: {
        input: {
          index: join(import.meta.dirname, 'src/renderer/index.html'),
          overlay: join(import.meta.dirname, 'src/renderer/overlay.html'),
          server: join(import.meta.dirname, 'src/renderer/server.html'),
        },
      },
    },
  },
});
