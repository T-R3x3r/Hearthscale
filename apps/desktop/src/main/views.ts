/**
 * What the window's own view frames ask of this process: a file a view
 * hands over, streamed from the page into the file the person picks, and
 * the system's picker for a view's app, whose pick becomes the app's
 * grant and a mount.
 */
import { open, rm, type FileHandle } from 'node:fs/promises';
import { join } from 'node:path';
import { app, dialog, type BrowserWindow, type MessagePortMain } from 'electron';
import type { Mount } from '@hearthscale/client';
import { whileDialog } from './cover.ts';
import type { Daemon } from './daemon.ts';
import { fileName } from './files.ts';
import { partsOver } from './ports.ts';
import { answer, hear } from './window-channels.ts';

/** How the main process ends a file a view hands over: whether it was
 *  saved. */
export type DownloadEnd = { saved: boolean };

/** Saves a file a view hands over where the person picks: the save dialog
 *  is the person's consent, and the bytes stream from the page over its
 *  port into the file as they are written. A file that breaks off part
 *  way is removed. */
async function saveOver(win: BrowserWindow, port: MessagePortMain, name: string): Promise<void> {
  const end = (saved: boolean) => {
    port.postMessage({ saved } satisfies DownloadEnd);
    port.close();
  };
  const picked = await whileDialog(
    dialog.showSaveDialog(win, {
      defaultPath: join(app.getPath('downloads'), fileName(name) || 'download'),
    }),
  );
  if (picked.canceled || !picked.filePath) return end(false);
  const reader = partsOver(port).getReader();
  let file: FileHandle | undefined;
  try {
    file = await open(picked.filePath, 'w');
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
      await file.write(read.value);
    }
    await file.close();
  } catch {
    await file?.close().catch(() => undefined);
    await rm(picked.filePath, { force: true });
    return end(false);
  }
  end(true);
}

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
  const client = daemon.windowClient();
  if (!client) throw new Error('the platform is not running');
  const { name } = (await client.apps.get(appId)).manifest;
  // macOS shows `message` in its panel and never `title`.
  const picked = await whileDialog(
    dialog.showOpenDialog(win, {
      title: purpose,
      message: purpose,
      buttonLabel: mode === 'read-write' ? `Let ${name} read and change` : `Let ${name} read`,
      properties: [shape === 'file' ? 'openFile' : 'openDirectory'],
    }),
  );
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
  hear('hs:view:download', (event, head: Record<string, unknown> | null) => {
    const [port] = event.ports;
    if (!port) return;
    if (typeof head?.name !== 'string') {
      port.close();
      return;
    }
    void saveOver(win, port, head.name);
  });
  // The system's picker for a view the window frames, after the person's
  // click inside it.
  answer(
    'hs:view:pick-root',
    (_event, appId: unknown, purpose: unknown, shape: unknown, mode: unknown) => {
      if (typeof appId !== 'string') {
        throw new Error('the window opens the picker for the views it frames');
      }
      return pickRoot(win, daemon, appId, purpose, shape, mode);
    },
  );
}
