import { tmpdir } from 'node:os';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The dependency cache lives outside the repository: Dropbox holds a lock on
// freshly written folders, and Vite's rename of its cache into place fails
// against it.
export default defineConfig({
  plugins: [react()],
  cacheDir: join(tmpdir(), 'hearthscale-landing-vite'),
});
