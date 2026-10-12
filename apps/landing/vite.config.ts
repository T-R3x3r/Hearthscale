import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { docsPlugin } from './vite-docs.ts';

// The build-time render bundles every dependency, so the bundle runs from
// the temp folder with no node_modules beside it, and so that the ui
// package's `@xterm/*` imports can be pointed at a stub; a plain Node
// process cannot load them.
export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react(), docsPlugin()],
  // The PostHog host and project token the website analytics send to, read
  // from the build's environment: PostHog Cloud EU for the deployed site,
  // the stand-in in `tools/` for a local build.
  define: {
    __POSTHOG_HOST__: JSON.stringify((process.env.POSTHOG_HOST ?? '').trim()),
    __POSTHOG_PROJECT_TOKEN__: JSON.stringify((process.env.POSTHOG_PROJECT_TOKEN ?? '').trim()),
  },
  // The dev server hands `/api` to a local api, so the sign-in page works
  // on one origin, as it does in production behind the api. `API_ORIGIN`
  // names an api on another port.
  server: { proxy: { '/api': process.env.API_ORIGIN ?? 'http://localhost:3001' } },
  ...(isSsrBuild
    ? {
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
      }
    : {
        // Beside the site's pages, the script the api's device-link page
        // loads, under a name that does not change between builds.
        build: {
          rollupOptions: {
            input: {
              index: fileURLToPath(new URL('./index.html', import.meta.url)),
              'link-page': fileURLToPath(new URL('./src/link-page.ts', import.meta.url)),
            },
            output: {
              entryFileNames: (chunk: { name: string }) =>
                chunk.name === 'link-page' ? '[name].js' : 'assets/[name]-[hash].js',
            },
          },
        },
      }),
}));
