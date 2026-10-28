/**
 * The process that shows a window and the path of its program, through
 * `GetWindowThreadProcessId` and `QueryFullProcessImageNameW`.
 */
import { createRequire } from 'node:module';
import type * as Koffi from 'koffi';

const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
/** The most UTF-16 units a program's path holds. */
const PATH_UNITS = 32_768;

let read: ((window: number) => { pid: number; path: string | null } | null) | null = null;

/** The process of a window by its handle; null for a window that is
 *  gone. The path is null for a process this user cannot open. */
export function windowProcess(window: number): { pid: number; path: string | null } | null {
  if (read) return read(window);
  const koffi = createRequire(import.meta.url)('koffi') as typeof Koffi;
  const user32 = koffi.load('user32.dll');
  const kernel32 = koffi.load('kernel32.dll');
  const threadOf = user32.func(
    'uint32 __stdcall GetWindowThreadProcessId(intptr window, _Out_ uint32 *pid)',
  );
  const open = kernel32.func(
    'void * __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)',
  );
  const image = kernel32.func(
    'bool __stdcall QueryFullProcessImageNameW(void *process, uint32 flags, void *name, _Inout_ uint32 *size)',
  );
  const close = kernel32.func('bool __stdcall CloseHandle(void *handle)');
  read = (handle) => {
    const pid = [0];
    if (threadOf(handle, pid) === 0 || !pid[0]) return null;
    const process = open(PROCESS_QUERY_LIMITED_INFORMATION, false, pid[0]);
    if (!process) return { pid: pid[0], path: null };
    try {
      const name = Buffer.alloc(PATH_UNITS * 2);
      const size = [PATH_UNITS];
      const named = image(process, 0, name, size) as boolean;
      return { pid: pid[0], path: named ? name.toString('utf16le', 0, size[0]! * 2) : null };
    } finally {
      close(process);
    }
  };
  return read(window);
}
