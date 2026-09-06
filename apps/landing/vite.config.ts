import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Proxy /api to the Express server in dev so the same-origin fetch code works
// identically in dev and in the container.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // The workspace package publishes dist/ for production consumers, while
    // Vite dev should work on a clean checkout before its build exists.
    alias: {
      '@hearthscale/ui': fileURLToPath(new URL('../../packages/ui/src/index.ts', import.meta.url)),
    },
  },
  // The manifest names the stylesheets the documentation build links.
  build: { outDir: 'dist', sourcemap: false, manifest: true },
  server: {
    port: 5174,
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY ?? 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
