/**
 * The name of the app the system opens a file with, for "Open in
 * PowerPoint": asked once per extension and kept. Windows answers through
 * `AssocQueryStringW`, macOS through `NSWorkspace`, Linux through
 * `xdg-mime` and the app's desktop file. None answers null.
 */
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const known = new Map<string, Promise<string | null>>();

/** `ASSOCF_NOTRUNCATE | ASSOCF_INIT_IGNOREUNKNOWN`: an extension with no
 *  app answers an error, not the "Pick an application" dialog's name. */
const ASSOC_FLAGS = 0x20 | 0x400;
const ASSOCSTR_FRIENDLYAPPNAME = 4;

type AssocQuery = (
  flags: number,
  what: number,
  assoc: string,
  extra: null,
  out: Buffer,
  size: number[],
) => number;
let assocQuery: AssocQuery | null = null;

function windowsApp(extension: string): string | null {
  if (!assocQuery) {
    const koffi = createRequire(import.meta.url)('koffi') as typeof import('koffi');
    assocQuery = koffi
      .load('shlwapi.dll')
      .func('__stdcall', 'AssocQueryStringW', 'long', [
        'uint32',
        'uint32',
        'str16',
        'str16',
        'void *',
        koffi.inout(koffi.pointer('uint32')),
      ]) as AssocQuery;
  }
  const size = [512];
  const out = Buffer.alloc(size[0]! * 2);
  if (assocQuery(ASSOC_FLAGS, ASSOCSTR_FRIENDLYAPPNAME, extension, null, out, size) !== 0) {
    return null;
  }
  return out.toString('utf16le', 0, Math.max(0, size[0]! - 1) * 2) || null;
}

async function macApp(path: string): Promise<string | null> {
  const script = `ObjC.import('AppKit');
const app = $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.fileURLWithPath(${JSON.stringify(path)}));
app.isNil() ? '' : ObjC.unwrap(app.lastPathComponent).replace(/\\.app$/, '');`;
  const { stdout } = await run('osascript', ['-l', 'JavaScript', '-e', script]);
  return stdout.trim() || null;
}

async function linuxApp(path: string): Promise<string | null> {
  const mime = (await run('xdg-mime', ['query', 'filetype', path])).stdout.trim();
  if (!mime) return null;
  const desktop = (await run('xdg-mime', ['query', 'default', mime])).stdout.trim();
  if (!desktop) return null;
  const dirs = [
    join(process.env.XDG_DATA_HOME ?? join(process.env.HOME ?? '', '.local', 'share')),
    ...(process.env.XDG_DATA_DIRS ?? '/usr/local/share:/usr/share').split(':'),
  ];
  for (const dir of dirs) {
    const text = await readFile(join(dir, 'applications', desktop), 'utf8').catch(() => null);
    const name = text?.match(/^Name=(.+)$/m)?.[1];
    if (name) return name.trim();
  }
  return null;
}

export function defaultAppOf(path: string): Promise<string | null> {
  const extension = extname(path).toLowerCase();
  if (!extension) return Promise.resolve(null);
  let answer = known.get(extension);
  if (!answer) {
    answer = (async () => {
      if (process.platform === 'win32') return windowsApp(extension);
      if (process.platform === 'darwin') return macApp(path);
      return linuxApp(path);
    })().catch(() => null);
    known.set(extension, answer);
  }
  return answer;
}
