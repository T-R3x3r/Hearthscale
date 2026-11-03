import { contextBridge, ipcRenderer } from 'electron';
import type { Appearance } from '@hearthscale/inference-ui/host';

const bridge = {
  appearance: (): Promise<Appearance> => ipcRenderer.invoke('hs:server-window:appearance'),
  isMaximized: (): Promise<boolean> => ipcRenderer.invoke('hs:server-window:maximized'),
  onResized: (fn: () => void): (() => void) => {
    const listener = () => fn();
    ipcRenderer.on('hs:server-window:resized', listener);
    return () => ipcRenderer.off('hs:server-window:resized', listener);
  },
  minimize: (): void => ipcRenderer.send('hs:server-window:minimize'),
  toggleMaximize: (): void => ipcRenderer.send('hs:server-window:toggle-maximize'),
  close: (): void => ipcRenderer.send('hs:server-window:close'),
  openExternal: (url: string): Promise<void> =>
    ipcRenderer.invoke('hs:server-window:open-external', url),
};
contextBridge.exposeInMainWorld('serverWindow', bridge);

export type ServerWindowBridge = typeof bridge;
