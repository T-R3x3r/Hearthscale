import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@hearthscale/db': fileURLToPath(new URL('../../packages/db/src/index.ts', import.meta.url)),
      '@hearthscale/protocol': fileURLToPath(
        new URL('../../packages/protocol/src/index.ts', import.meta.url),
      ),
    },
  },
  test: {
    environment: 'node',
    testTimeout: 30_000,
    fileParallelism: false,
  },
});
