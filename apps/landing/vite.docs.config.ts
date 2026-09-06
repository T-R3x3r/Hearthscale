import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The documentation prerender: a Node bundle of `src/docs/prerender.tsx`,
// written beside the client build and never into it, because Vite empties
// its output directory and the client manifest must survive.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@hearthscale/ui': fileURLToPath(new URL('../../packages/ui/src/index.ts', import.meta.url)),
    },
  },
  build: {
    ssr: 'src/docs/prerender.tsx',
    outDir: 'dist-ssr',
    rollupOptions: { output: { entryFileNames: 'prerender.js' } },
  },
});
