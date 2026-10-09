/**
 * A folder's face as the system's file manager draws it, as a picture
 * address. Windows answers through `SHGetFileInfoW`, which honours the
 * marks the shell puts on its special folders; macOS through Quick Look;
 * Linux through the icon theme's entry for the folder's type. None
 * answers null.
 */
import { stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';
import { app, nativeImage } from 'electron';
import type * as Koffi from 'koffi';

/** How long a folder may take to answer before its face is given up:
 *  `SHGetFileInfoW` runs on the main thread, and a folder on a network
 *  share that does not answer holds it until the share times out. */
const ANSWER_MS = 1500;

const SHGFI_ICON = 0x100;
const SHGFI_LARGEICON = 0x0;
const BI_RGB = 0;
const DIB_RGB_COLORS = 0;

type Call = (...args: unknown[]) => unknown;

interface Shell {
  sizes: { info: number; bitmap: number; header: number };
  getFileInfo: Call;
  getIconInfo: Call;
  destroyIcon: Call;
  getObject: Call;
  getDIBits: Call;
  getDC: Call;
  releaseDC: Call;
  deleteObject: Call;
}
let shell: Shell | null = null;

function windowsShell(): Shell {
  if (shell) return shell;
  const koffi = createRequire(import.meta.url)('koffi') as typeof Koffi;
  const shell32 = koffi.load('shell32.dll');
  const user32 = koffi.load('user32.dll');
  const gdi32 = koffi.load('gdi32.dll');
  const info = koffi.struct('SHFILEINFOW', {
    hIcon: 'void *',
    iIcon: 'int',
    dwAttributes: 'uint32',
    szDisplayName: koffi.array('char16_t', 260),
    szTypeName: koffi.array('char16_t', 80),
  });
  const iconInfo = koffi.struct('ICONINFO', {
    fIcon: 'int',
    xHotspot: 'uint32',
    yHotspot: 'uint32',
    hbmMask: 'void *',
    hbmColor: 'void *',
  });
  const bitmap = koffi.struct('BITMAP', {
    bmType: 'int32',
    bmWidth: 'int32',
    bmHeight: 'int32',
    bmWidthBytes: 'int32',
    bmPlanes: 'uint16',
    bmBitsPixel: 'uint16',
    bmBits: 'void *',
  });
  const header = koffi.struct('BITMAPINFOHEADER', {
    biSize: 'uint32',
    biWidth: 'int32',
    biHeight: 'int32',
    biPlanes: 'uint16',
    biBitCount: 'uint16',
    biCompression: 'uint32',
    biSizeImage: 'uint32',
    biXPelsPerMeter: 'int32',
    biYPelsPerMeter: 'int32',
    biClrUsed: 'uint32',
    biClrImportant: 'uint32',
  });
  const bitmapInfo = koffi.struct('BITMAPINFO', {
    bmiHeader: header,
    bmiColors: koffi.array('uint32', 3),
  });
  shell = {
    sizes: { info: koffi.sizeof(info), bitmap: koffi.sizeof(bitmap), header: koffi.sizeof(header) },
    getFileInfo: shell32.func('__stdcall', 'SHGetFileInfoW', 'uintptr_t', [
      'str16',
      'uint32',
      koffi.out(koffi.pointer(info)),
      'uint32',
      'uint32',
    ]),
    getIconInfo: user32.func('__stdcall', 'GetIconInfo', 'int', [
      'void *',
      koffi.out(koffi.pointer(iconInfo)),
    ]),
    destroyIcon: user32.func('__stdcall', 'DestroyIcon', 'int', ['void *']),
    getObject: gdi32.func('__stdcall', 'GetObjectW', 'int', [
      'void *',
      'int',
      koffi.out(koffi.pointer(bitmap)),
    ]),
    getDIBits: gdi32.func('__stdcall', 'GetDIBits', 'int', [
      'void *',
      'void *',
      'uint32',
      'uint32',
      'void *',
      koffi.inout(koffi.pointer(bitmapInfo)),
      'uint32',
    ]),
    getDC: user32.func('__stdcall', 'GetDC', 'void *', ['void *']),
    releaseDC: user32.func('__stdcall', 'ReleaseDC', 'int', ['void *', 'void *']),
    deleteObject: gdi32.func('__stdcall', 'DeleteObject', 'int', ['void *']),
  };
  return shell;
}

/** A bitmap's pixels as top-down BGRA rows. */
function pixelsOf(s: Shell, dc: unknown, handle: unknown, width: number, height: number): Buffer {
  const pixels = Buffer.alloc(width * height * 4);
  const request = {
    bmiHeader: {
      biSize: s.sizes.header,
      biWidth: width,
      biHeight: -height,
      biPlanes: 1,
      biBitCount: 32,
      biCompression: BI_RGB,
      biSizeImage: 0,
      biXPelsPerMeter: 0,
      biYPelsPerMeter: 0,
      biClrUsed: 0,
      biClrImportant: 0,
    },
    bmiColors: [0, 0, 0],
  };
  s.getDIBits(dc, handle, 0, height, pixels, request, DIB_RGB_COLORS);
  return pixels;
}

function windowsIcon(path: string): string | null {
  const s = windowsShell();
  const info: { hIcon?: unknown } = {};
  if (!s.getFileInfo(path, 0, info, s.sizes.info, SHGFI_ICON | SHGFI_LARGEICON)) {
    return null;
  }
  if (!info.hIcon) return null;
  const parts: { hbmMask?: unknown; hbmColor?: unknown } = {};
  try {
    if (!s.getIconInfo(info.hIcon, parts) || !parts.hbmColor) return null;
    const size: { bmWidth?: number; bmHeight?: number } = {};
    s.getObject(parts.hbmColor, s.sizes.bitmap, size);
    const width = size.bmWidth ?? 0;
    const height = size.bmHeight ?? 0;
    if (width <= 0 || height <= 0) return null;
    const dc = s.getDC(null);
    try {
      const pixels = pixelsOf(s, dc, parts.hbmColor, width, height);
      // An icon without an alpha channel says what shows through its mask:
      // a black mask pixel is drawn, a white one is not.
      let alpha = false;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) alpha = true;
      const mask = alpha ? null : pixelsOf(s, dc, parts.hbmMask, width, height);
      for (let i = 0; i < pixels.length; i += 4) {
        const a = mask ? (mask[i] ? 0 : 255) : pixels[i + 3]!;
        pixels[i] = Math.round((pixels[i]! * a) / 255);
        pixels[i + 1] = Math.round((pixels[i + 1]! * a) / 255);
        pixels[i + 2] = Math.round((pixels[i + 2]! * a) / 255);
        pixels[i + 3] = a;
      }
      const image = nativeImage.createFromBitmap(pixels, { width, height });
      return image.isEmpty() ? null : image.toDataURL();
    } finally {
      s.releaseDC(null, dc);
    }
  } finally {
    if (parts.hbmColor) s.deleteObject(parts.hbmColor);
    if (parts.hbmMask) s.deleteObject(parts.hbmMask);
    s.destroyIcon(info.hIcon);
  }
}

export async function folderIconOf(path: string): Promise<string | null> {
  if (process.platform === 'win32') {
    const answered = await Promise.race([
      stat(path).then(
        () => true,
        () => false,
      ),
      sleep(ANSWER_MS, false, { ref: false }),
    ]);
    return answered ? windowsIcon(path) : null;
  }
  const image =
    process.platform === 'darwin'
      ? await nativeImage.createThumbnailFromPath(path, { width: 32, height: 32 })
      : await app.getFileIcon(path, { size: 'normal' });
  return image.isEmpty() ? null : image.toDataURL();
}
