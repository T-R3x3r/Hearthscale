/**
 * The preload of the window that draws the dashboard of a Server on
 * another computer: the look the window wears, its frame's controls, and
 * the person's browser for a web page the dashboard opens.
 */
import { contextBridge, ipcRenderer } from 'electron';

const bridge = {
  appearance: (): Promise<unknown> => ipcRenderer.invoke('hs:server-window:appearance'),
  isMaximized: (): Promise<boolean> => ipcRenderer.invoke('hs:server-window:maximized'),
  /** Calls back whenever the window changes size; returns the way to stop
   *  listening. */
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

/** What the dashboard's page reaches as `window.serverWindow`. */
export type ServerWindowBridge = typeof bridge;
