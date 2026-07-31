import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Proxy /api to the Express server in dev so the same-origin fetch code works
// identically in dev and in the container.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // The workspace packages publish dist/ for production consumers, while
    // Vite dev should work on a clean checkout before their builds exist.
    alias: {
      '@hearthscale/protocol': fileURLToPath(
        new URL('../../packages/protocol/src/index.ts', import.meta.url),
      ),
      '@hearthscale/ui': fileURLToPath(new URL('../../packages/ui/src/index.ts', import.meta.url)),
    },
  },
  build: { outDir: 'dist', sourcemap: false },
  server: {
    port: 5173,
    // Override when 3001 is taken by another project's API — the dev server is
    // otherwise unusable alongside one.
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY ?? 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
