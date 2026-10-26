/**
 * The window's hands on files outside the platform: the system's icon for
 * a file's name or a folder, the files the person picks and a small
 * picture of one, and a file of a conversation saved where the person
 * picks or opened in the system's own app.
 */
import { mkdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { app, dialog, nativeImage, shell, type BrowserWindow } from 'electron';
import { mediaTypeOf, openingExtension } from '@hearthscale/contract';
import type { Daemon } from './daemon.ts';
import { platform } from './platform/index.ts';
import { answer } from './window-channels.ts';

const ASSET_ID = /^[A-Za-z0-9_-]+$/;

/** The height of a picture's tile preview, in pixels. */
const PREVIEW_HEIGHT = 128;

/** How many kinds of file the icon cache holds. */
const ICON_KINDS = 256;

/** The alternate data stream Windows reads as a file's Mark of the Web:
 *  zone 3 is the internet. */
const INTERNET_ZONE = '[ZoneTransfer]\r\nZoneId=3\r\n';

/** A name made safe to write: no folders, no characters a file system
 *  refuses. */
export const fileName = (name: string) =>
  [...basename(name)].map((c) => (c < ' ' || '<>:"/\\|?*'.includes(c) ? '_' : c)).join('');

export function registerFiles(win: BrowserWindow, daemon: Daemon): void {
  // The copies an earlier run opened in the system's apps.
  const opened = join(app.getPath('temp'), 'hearthscale-open');
  void rm(opened, { recursive: true, force: true }).catch(() => {});

  // The icon depends on the extension alone and the name never reaches a
  // file on disk; one answer serves every file of the kind.
  const icons = new Map<string, string | null>();
  answer('hs:file-icon', async (_event, name: unknown) => {
    if (typeof name !== 'string') return null;
    const kind = extname(fileName(name)).toLowerCase();
    const held = icons.get(kind);
    if (held !== undefined) return held;
    const icon = await app
      .getFileIcon(join(app.getPath('temp'), `hearthscale-icon${kind}`), { size: 'normal' })
      .catch(() => null);
    const answer = icon && !icon.isEmpty() ? icon.toDataURL() : null;
    icons.set(kind, answer);
    if (icons.size > ICON_KINDS) icons.delete(icons.keys().next().value!);
    return answer;
  });

  answer('hs:folder-icon', (_event, path: unknown) =>
    typeof path === 'string' ? platform.folderIcon(path).catch(() => null) : null,
  );

  // What the shelf shows of a file the person chose: its size, whether it
  // is a folder, and its real place, through every link on its path.
  answer('hs:file-stat', async (_event, path: unknown) => {
    if (typeof path !== 'string') return null;
    const found = await stat(path).catch(() => null);
    const real = await realpath(path).catch(() => null);
    return found && real ? { size: found.size, dir: found.isDirectory(), real } : null;
  });

  // The picker is the person's choice; the window may ask for the small
  // picture of any of the files it attaches. A view's pick names the
  // extensions the dialog lists and whether it takes more than one file.
  answer('hs:pick-files', async (_event, only: unknown) => {
    const asked = (only ?? {}) as { extensions?: unknown; multiple?: unknown };
    const extensions = Array.isArray(asked.extensions)
      ? asked.extensions.filter((e): e is string => typeof e === 'string')
      : null;
    const picked = await dialog.showOpenDialog(win, {
      properties: asked.multiple === false ? ['openFile'] : ['openFile', 'multiSelections'],
      ...(extensions && { filters: [{ name: extensions.join(', '), extensions }] }),
    });
    return picked.canceled ? [] : picked.filePaths;
  });
  answer('hs:file-picture', (_event, path: unknown) => {
    if (typeof path !== 'string' || !mediaTypeOf(path).startsWith('image/')) return null;
    const picture = nativeImage.createFromPath(path);
    return picture.isEmpty() ? null : picture.resize({ height: PREVIEW_HEIGHT }).toDataURL();
  });

  // A BMP picture's bytes, for the shell, which turns it into a PNG before
  // it is sent: this process has no decoder for BMP.
  answer('hs:file-bmp', async (_event, path: unknown) => {
    if (typeof path !== 'string' || mediaTypeOf(path) !== 'image/bmp') {
      throw new Error('only a BMP picture the window attaches is read here');
    }
    return new Uint8Array(await readFile(path));
  });

  // The save dialog is the person's consent; the bytes come from the
  // daemon on the window's attachment and never pass through a page.
  answer('hs:asset:save', async (_event, asset: unknown, name: unknown) => {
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
  answer('hs:asset:bytes', async (_event, asset: unknown) => {
    if (typeof asset !== 'string' || !ASSET_ID.test(asset)) throw new Error('no such asset');
    const answer = await daemon.assetResponse(asset, null);
    if (!answer.ok) throw new Error(`the asset answered ${answer.status}`);
    return {
      bytes: new Uint8Array(await answer.arrayBuffer()),
      mediaType: answer.headers.get('content-type') ?? 'application/octet-stream',
    };
  });

  // A copy opens under the extension its type names, and only a type the
  // system shows without running it opens at all. On Windows the copy
  // carries the mark of a file from the internet, so Office opens it in
  // Protected View with its macros blocked and SmartScreen checks a program
  // inside an archive.
  answer('hs:asset:open', async (_event, asset: unknown, name: unknown) => {
    if (typeof asset !== 'string' || !ASSET_ID.test(asset) || typeof name !== 'string')
      return false;
    const answer = await daemon.assetResponse(asset, null);
    const extension = openingExtension(answer.headers.get('content-type') ?? '');
    if (!answer.ok || !extension) return false;
    const folder = join(opened, asset);
    await mkdir(folder, { recursive: true });
    const stem = basename(fileName(name), extname(name)) || 'file';
    const file = join(folder, `${stem}${extension}`);
    await writeFile(file, new Uint8Array(await answer.arrayBuffer()));
    if (process.platform === 'win32') {
      await writeFile(`${file}:Zone.Identifier`, INTERNET_ZONE);
    }
    return (await shell.openPath(file)) === '';
  });
}
