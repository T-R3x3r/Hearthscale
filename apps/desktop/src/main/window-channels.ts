/**
 * The IPC channels of the shell's window: each answers only the window's
 * own page, the one page whose preload names them. A call from any other
 * sender is refused, and a message from any other sender is dropped. The
 * channels of the apps' web pages, which their own preload names, are not
 * among them.
 */
import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from 'electron';

let shellPage: WebContents | null = null;

/** Names the window's page, the one sender these channels answer. */
export function setShellPage(contents: WebContents): void {
  shellPage = contents;
}

/** Answers the window page's calls on a channel. */
export function answer<A extends unknown[]>(
  channel: string,
  handler: (event: IpcMainInvokeEvent, ...args: A) => unknown,
): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (event.sender !== shellPage) throw new Error(`${channel} answers the window only`);
    return handler(event, ...(args as A));
  });
}

/** Hears the window page's messages on a channel; answers how to stop. */
export function hear<A extends unknown[]>(
  channel: string,
  listener: (event: IpcMainEvent, ...args: A) => void,
): () => void {
  const heard = (event: IpcMainEvent, ...args: unknown[]) => {
    if (event.sender === shellPage) listener(event, ...(args as A));
  };
  ipcMain.on(channel, heard);
  return () => ipcMain.off(channel, heard);
}
