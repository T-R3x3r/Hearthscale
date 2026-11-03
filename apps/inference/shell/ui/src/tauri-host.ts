/**
 * The Server's own window: the Tauri shell embeds the daemon, which the
 * dashboard reaches on loopback with the install's bearer token.
 */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { get, post } from './daemon.ts';
import type { Appearance, Host, ServerState, Shown } from './host.ts';
import type { Progress } from './types.ts';

export async function tauriHost(): Promise<Host> {
  const bearer = await invoke<string>('inference_token');
  const frame = getCurrentWindow();
  return {
    base: 'http://127.0.0.1:7283',
    bearer,
    remote: null,
    serverStatus: () => invoke<ServerState>('server_status'),
    onServerState: (onState) =>
      listen<ServerState>('server-state', (event) => onState(event.payload)),
    setServerRunning: (running) => invoke(running ? 'start_server' : 'shutdown_server'),
    takeShown: () => invoke<Shown | null>('take_shown'),
    onShow: (fn) => listen('show', () => fn()),
    keepOnTop: (on) => invoke('keep_on_top', { on }),
    pickModelFile: (projector) => invoke<string | null>('pick_model_file', { projector }),
    pickModelsFolder: () => invoke<string | null>('pick_models_folder'),
    // The webview opens no page outside itself; the daemon on this
    // computer opens it in the person's browser.
    openExternal: (url) => post('/local/open', { url }),
    installUpdate: async (onProgress) => {
      const stop = await listen<Progress>('update-progress', (event) => onProgress(event.payload));
      try {
        await invoke('install_update');
      } finally {
        stop();
      }
    },
    // The machine-shared appearance, which the daemon reads from the file
    // the client on this computer writes.
    appearance: () => get<Appearance>('/local/appearance'),
    window: {
      isMaximized: () => frame.isMaximized(),
      onResized: (fn) => frame.onResized(fn),
      minimize: () => void frame.minimize(),
      toggleMaximize: () => void frame.toggleMaximize(),
      close: () => void frame.close(),
    },
  };
}
