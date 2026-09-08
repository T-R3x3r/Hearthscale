/**
 * Development runner: the platform on a fixed port with the token `dev`,
 * for driving the API by hand. It uses a scratch data root under the OS
 * temp path unless `HEARTHSCALE_DATA_ROOT` names one, so it never fights
 * the real install for the data-root lock — and starting it twice on one
 * root demonstrates `data-root-busy`.
 *
 * Run from the package: pnpm serve
 */
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FixedSecretStore } from '../src/secrets.ts';
import { startPlatform } from '../src/boot.ts';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

const platform = await startPlatform({
  secrets: new FixedSecretStore('dev'),
  appHostPath: join(packageRoot, 'host', 'app-host.cjs'),
  codexBridgePath: join(packageRoot, 'host', 'codex-bridge.cjs'),
  bundledDir: join(packageRoot, '..', '..', 'bundled'),
  uiDir: join(packageRoot, '..', 'ui', 'dist'),
  dev: true,
  // The dev runner is for local app development; the remote listener adds
  // a relay handshake on every start and no test here needs it.
  iroh: false,
  dataRoot: process.env.HEARTHSCALE_DATA_ROOT ?? join(tmpdir(), 'hearthscale-dev'),
  port: 7301,
});

console.log(`session server on http://127.0.0.1:${platform.port} (token: dev)`);
console.log(`data in ${platform.dataRoot}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void platform.close().finally(() => process.exit(0));
  });
}
