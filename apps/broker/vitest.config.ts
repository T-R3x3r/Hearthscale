import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      // Test against the protocol's source, not its last build — otherwise a
      // stale `dist/` quietly turns a contract change into a green run.
      '@hearthscale/protocol': fileURLToPath(
        new URL('../../packages/protocol/src/index.ts', import.meta.url),
      ),
      '@hearthscale/db': fileURLToPath(new URL('../../packages/db/src/index.ts', import.meta.url)),
      '@hearthscale/fake-device': fileURLToPath(
        new URL('../../packages/fake-device/src/index.ts', import.meta.url),
      ),
    },
  },
  test: {
    environment: 'node',
    testTimeout: 15_000,
  },
});
