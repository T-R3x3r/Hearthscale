import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The realm loads exactly `ui.js` and `ui.css` from the app's folder, so
// the build lands both there as single files and touches nothing else.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: '..',
    emptyOutDir: false,
    cssCodeSplit: false,
    rollupOptions: {
      input: 'src/index.tsx',
      // The entry's default export is what the window calls.
      preserveEntrySignatures: 'strict',
      output: {
        format: 'es',
        inlineDynamicImports: true,
        entryFileNames: 'ui.js',
        assetFileNames: 'ui.css',
      },
    },
  },
});
