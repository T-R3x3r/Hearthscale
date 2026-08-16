import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// base './' because the Tauri webview serves the build from a local
// directory, not a server root.
export default defineConfig({
  base: './',
  plugins: [react()],
});
