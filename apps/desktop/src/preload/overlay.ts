/**
 * The preload of the window an app's note shows in: the note and the look
 * it wears, from the main process, the note's height back to it, and the
 * press that dismisses the note.
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { ViewAppearance } from '@hearthscale/contract';

/** A note as the window draws it. */
export interface ShownNote {
  /** The name of the app the note is from. */
  app: string;
  title?: string;
  text: string;
  appearance: ViewAppearance | null;
}

const bridge = {
  /** The window's note, then each note that replaces it; returns the way
   *  to stop listening. */
  onNote: (fn: (note: ShownNote) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, note: ShownNote) => fn(note);
    ipcRenderer.on('hs:overlay:note', listener);
    ipcRenderer.send('hs:overlay:ready');
    return () => ipcRenderer.off('hs:overlay:note', listener);
  },
  /** The height the note takes, in CSS pixels. */
  fit: (height: number): void => ipcRenderer.send('hs:overlay:fit', height),
  dismiss: (): void => ipcRenderer.send('hs:overlay:dismiss'),
};
contextBridge.exposeInMainWorld('overlay', bridge);

/** What the note's page reaches as `window.overlay`. */
export type OverlayBridge = typeof bridge;
