import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

/**
 * Main and preload bundle all dependencies (the workspace packages ship
 * TypeScript source, which plain Node cannot load); only Electron itself
 * stays external.
 */
export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    plugins: [react()],
  },
});
