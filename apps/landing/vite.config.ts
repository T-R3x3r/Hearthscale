import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { docsPlugin } from './vite-docs.ts';

// The dependency cache and the build-time render bundle live outside the
// repository: Dropbox holds a lock on freshly written folders, and both the
// rename of the cache into place and the removal of the bundle fail against
// it.
//
// The build-time render bundles every dependency, so the bundle runs from
// the temp folder with no node_modules beside it, and so that the ui
// package's `@xterm/*` imports can be pointed at a stub; a plain Node
// process cannot load them.
export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react(), docsPlugin()],
  cacheDir: join(tmpdir(), 'hearthscale-landing-vite'),
  // The dev server hands `/api` to a local api, so the sign-in page works
  // on one origin, as it does in production behind the api. `API_ORIGIN`
  // names an api on another port.
  server: { proxy: { '/api': process.env.API_ORIGIN ?? 'http://localhost:3001' } },
  ...(isSsrBuild && {
    ssr: { noExternal: true },
    resolve: {
      alias: [
        {
          find: /^@xterm\/.*$/,
          replacement: fileURLToPath(new URL('./src/xterm-stub.ts', import.meta.url)),
        },
      ],
    },
    build: {
      outDir: join(tmpdir(), 'hearthscale-landing-ssr'),
      // The ui package reaches these through dynamic imports the page never
      // takes, so they stay as bare imports instead of being bundled.
      rollupOptions: { external: [/^vega/, 'mermaid', 'dompurify', 'canvas'] },
    },
  }),
}));
