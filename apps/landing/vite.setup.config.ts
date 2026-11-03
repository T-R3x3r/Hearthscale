import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The setup page of a Server with no screen, which `hearthd run --setup`
// serves from the `setup/` folder beside the executable: its own page in
// the site's look, built apart from the site into `dist-setup/`, with
// paths relative to the page so it serves from any address. The site's
// public folder stays out; the page takes only the icon it names.
export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [react()],
  build: {
    outDir: 'dist-setup',
    emptyOutDir: true,
    rollupOptions: { input: 'setup.html' },
  },
});
