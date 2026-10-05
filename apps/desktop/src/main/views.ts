/**
 * What the window's own view frames ask of this process: a file a view
 * hands over, saved where the person picks, and the system's picker for a
 * view's app, whose pick becomes the app's grant and a mount.
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, dialog, ipcMain, type BrowserWindow } from 'electron';
import type { Mount } from '@hearthscale/client';
import type { Daemon } from './daemon.ts';
import { fileName } from './files.ts';

/** The system's picker for one app, its button naming the access: the
 *  person's act on this window. The pick becomes the app's grant on the
 *  window's own attachment, and the mount follows from it; null when the
 *  person cancels. */
async function pickRoot(
  win: BrowserWindow,
  daemon: Daemon,
  appId: string,
  purpose: unknown,
  shape: unknown,
  mode: unknown,
): Promise<Mount | null> {
  if (typeof purpose !== 'string' || !purpose) throw new Error('"purpose" is required');
  if (shape !== 'folder' && shape !== 'file') throw new Error('"shape" is "folder" or "file"');
  if (mode !== 'read' && mode !== 'read-write') {
    throw new Error('"mode" is "read" or "read-write"');
  }
  const client = daemon.windowClient(win.webContents);
  if (!client) throw new Error('the platform is not running');
  const { name } = (await client.apps.get(appId)).manifest;
  // macOS shows `message` in its panel and never `title`.
  const picked = await dialog.showOpenDialog(win, {
    title: purpose,
    message: purpose,
    buttonLabel: mode === 'read-write' ? `Let ${name} read and change` : `Let ${name} read`,
    properties: [shape === 'file' ? 'openFile' : 'openDirectory'],
  });
  const path = picked.filePaths[0];
  if (picked.canceled || !path) return null;
  const right = mode === 'read-write' ? 'fs.write' : 'fs.read';
  await client.grants.add({
    principal: { kind: 'app', id: appId },
    right,
    subject: path,
    label: `${name} may ${right === 'fs.write' ? 'read and write' : 'read'} ${path}`,
  });
  const environment = await client.apps.environment(appId);
  return environment.mounts.find((m) => m.path === path) ?? null;
}

export function registerViews(win: BrowserWindow, daemon: Daemon): void {
  // The save dialog is the person's consent; the bytes are the ones the
  // view handed over.
  ipcMain.handle('hs:view:download', async (event, file: unknown) => {
    if (event.sender !== win.webContents) throw new Error('the window saves for its own views');
    const raw = (file ?? {}) as Partial<{ name: unknown; text: unknown; blob: unknown }>;
    const bytes =
      typeof raw.text === 'string'
        ? Buffer.from(raw.text, 'utf8')
        : typeof raw.blob === 'string'
          ? Buffer.from(raw.blob, 'base64')
          : null;
    if (!bytes || typeof raw.name !== 'string') throw new Error('a file holds its name and bytes');
    const picked = await dialog.showSaveDialog(win, {
      defaultPath: join(app.getPath('downloads'), fileName(raw.name) || 'download'),
    });
    if (picked.canceled || !picked.filePath) return false;
    await writeFile(picked.filePath, bytes);
    return true;
  });
  // The system's picker for a view the window frames, after the person's
  // click inside it.
  ipcMain.handle(
    'hs:view:pick-root',
    (event, appId: unknown, purpose: unknown, shape: unknown, mode: unknown) => {
      if (event.sender !== win.webContents || typeof appId !== 'string') {
        throw new Error('the window opens the picker for the views it frames');
      }
      return pickRoot(win, daemon, appId, purpose, shape, mode);
    },
  );
}
