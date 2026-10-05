/**
 * The window's hands on files outside the platform: the system's icon for
 * a file's name or a folder, the app it opens a file with, the files the
 * person picks and a small picture of one, and a file of a conversation
 * saved where the person picks or opened in the system's own app.
 */
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { app, dialog, ipcMain, nativeImage, shell, type BrowserWindow } from 'electron';
import { mediaTypeOf, openingExtension } from '@hearthscale/contract';
import type { Daemon } from './daemon.ts';
import { defaultAppOf } from './default-app.ts';
import { folderIconOf } from './folder-icon.ts';

const ASSET_ID = /^[A-Za-z0-9_-]+$/;

/** The height of a picture's tile preview, in pixels. */
const PREVIEW_HEIGHT = 128;

/** A name made safe to write: no folders, no characters a file system
 *  refuses. */
export const fileName = (name: string) =>
  [...basename(name)].map((c) => (c < ' ' || '<>:"/\\|?*'.includes(c) ? '_' : c)).join('');

export function registerFiles(win: BrowserWindow, daemon: Daemon): void {
  // The icon depends on the extension alone and the name never reaches a
  // file on disk, so any page of the window may ask; one answer serves
  // every file of the kind.
  const icons = new Map<string, string | null>();
  ipcMain.handle('hs:file-icon', async (_event, name: unknown) => {
    if (typeof name !== 'string') return null;
    const kind = extname(fileName(name)).toLowerCase();
    const held = icons.get(kind);
    if (held !== undefined) return held;
    const icon = await app
      .getFileIcon(join(app.getPath('temp'), `hearthscale-icon${kind}`), { size: 'normal' })
      .catch(() => null);
    const answer = icon && !icon.isEmpty() ? icon.toDataURL() : null;
    icons.set(kind, answer);
    return answer;
  });

  ipcMain.handle('hs:folder-icon', (_event, path: unknown) =>
    typeof path === 'string' ? folderIconOf(path).catch(() => null) : null,
  );

  // The app the system opens a file with, by its name.
  ipcMain.handle('hs:default-app', (_event, path: unknown) =>
    typeof path === 'string' ? defaultAppOf(path) : null,
  );

  // What the shelf shows of a file the person chose: its size, and
  // whether it is a folder. The shell and the bridges of the guests it
  // embeds ask.
  ipcMain.handle('hs:file-stat', async (event, path: unknown) => {
    const inWindow =
      event.sender === win.webContents || event.sender.hostWebContents === win.webContents;
    if (!inWindow || typeof path !== 'string') return null;
    const found = await stat(path).catch(() => null);
    return found ? { size: found.size, dir: found.isDirectory() } : null;
  });

  // The picker is the person's choice. A guest may ask for the small
  // picture of a file only when its own picker returned it; the window
  // may ask for any of the files it attaches. A view's pick names the
  // extensions the dialog lists and whether it takes more than one file.
  const chosen = new WeakMap<Electron.WebContents, Set<string>>();
  ipcMain.handle('hs:pick-files', async (event, only: unknown) => {
    const asked = (only ?? {}) as { extensions?: unknown; multiple?: unknown };
    const extensions = Array.isArray(asked.extensions)
      ? asked.extensions.filter((e): e is string => typeof e === 'string')
      : null;
    const picked = await dialog.showOpenDialog(win, {
      properties: asked.multiple === false ? ['openFile'] : ['openFile', 'multiSelections'],
      ...(extensions && { filters: [{ name: extensions.join(', '), extensions }] }),
    });
    if (picked.canceled) return [];
    const held = chosen.get(event.sender) ?? new Set<string>();
    for (const path of picked.filePaths) held.add(path);
    chosen.set(event.sender, held);
    return picked.filePaths;
  });
  ipcMain.handle('hs:file-picture', (event, path: unknown) => {
    if (typeof path !== 'string' || !mediaTypeOf(path).startsWith('image/')) return null;
    const own = event.sender === win.webContents;
    if (!own && !chosen.get(event.sender)?.has(path)) return null;
    const picture = nativeImage.createFromPath(path);
    return picture.isEmpty() ? null : picture.resize({ height: PREVIEW_HEIGHT }).toDataURL();
  });

  // A BMP picture's bytes, for the shell or a realm's bridge, which turns
  // it into a PNG before it is sent: this process has no decoder for BMP.
  ipcMain.handle('hs:file-bmp', async (event, path: unknown) => {
    const inWindow =
      event.sender === win.webContents || event.sender.hostWebContents === win.webContents;
    if (!inWindow || typeof path !== 'string' || mediaTypeOf(path) !== 'image/bmp') {
      throw new Error('only a BMP picture the window attaches is read here');
    }
    return new Uint8Array(await readFile(path));
  });

  // The save dialog is the person's consent; the bytes come from the
  // daemon on the window's attachment and never pass through a page.
  ipcMain.handle('hs:asset:save', async (event, asset: unknown, name: unknown) => {
    if (event.sender !== win.webContents) return false;
    if (typeof asset !== 'string' || !ASSET_ID.test(asset) || typeof name !== 'string')
      return false;
    const picked = await dialog.showSaveDialog(win, {
      defaultPath: join(app.getPath('downloads'), fileName(name)),
    });
    if (picked.canceled || !picked.filePath) return false;
    const answer = await daemon.assetResponse(asset, null);
    if (!answer.ok) return false;
    await writeFile(picked.filePath, new Uint8Array(await answer.arrayBuffer()));
    return true;
  });

  // A picture's bytes for the clipboard, on the window's attachment.
  ipcMain.handle('hs:asset:bytes', async (event, asset: unknown) => {
    if (event.sender !== win.webContents) throw new Error('only the window reads an asset');
    if (typeof asset !== 'string' || !ASSET_ID.test(asset)) throw new Error('no such asset');
    const answer = await daemon.assetResponse(asset, null);
    if (!answer.ok) throw new Error(`the asset answered ${answer.status}`);
    return {
      bytes: new Uint8Array(await answer.arrayBuffer()),
      mediaType: answer.headers.get('content-type') ?? 'application/octet-stream',
    };
  });

  // A copy opens under the extension its type names, and only a type the
  // system shows without running it opens at all.
  ipcMain.handle('hs:asset:open', async (event, asset: unknown, name: unknown) => {
    if (event.sender !== win.webContents) return false;
    if (typeof asset !== 'string' || !ASSET_ID.test(asset) || typeof name !== 'string')
      return false;
    const answer = await daemon.assetResponse(asset, null);
    const extension = openingExtension(answer.headers.get('content-type') ?? '');
    if (!answer.ok || !extension) return false;
    const folder = join(app.getPath('temp'), 'hearthscale-open', asset);
    await mkdir(folder, { recursive: true });
    const stem = basename(fileName(name), extname(name)) || 'file';
    const file = join(folder, `${stem}${extension}`);
    await writeFile(file, new Uint8Array(await answer.arrayBuffer()));
    return (await shell.openPath(file)) === '';
  });
}
