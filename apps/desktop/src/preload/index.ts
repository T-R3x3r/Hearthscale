/**
 * The renderer's one bridge: where the session server listens and the token
 * to speak to it. Everything else the renderer does goes over that HTTP
 * API, exactly like every other surface.
 */
import { contextBridge } from 'electron';

function arg(name: string): string {
  const prefix = `--${name}=`;
  return process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length) ?? '';
}

contextBridge.exposeInMainWorld('hearthscale', {
  harnessUrl: `http://127.0.0.1:${arg('harness-port')}`,
  token: arg('harness-token'),
});
