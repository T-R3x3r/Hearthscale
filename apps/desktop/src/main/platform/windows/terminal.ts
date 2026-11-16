/**
 * A terminal app in a folder, through `CreateProcessW`: Windows PowerShell
 * in a console of its own, which Windows shows in the default terminal app
 * the person set (Windows Terminal or the console host).
 */
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type * as Koffi from 'koffi';
import type { TerminalLaunch } from '../platform.ts';

const CREATE_NEW_CONSOLE = 0x10;

/** A word as PowerShell reads it: in single quotes, a quote inside it
 *  doubled. */
const quoted = (word: string) => `'${word.replaceAll("'", "''")}'`;

type Start = (program: string, commandLine: string, cwd: string) => void;

let start: Start | null = null;

/** Starts a console program in a new console that holds none of this
 *  process's handles, so the program reads and writes that console. */
function starter(): Start {
  const koffi = createRequire(import.meta.url)('koffi') as typeof Koffi;
  const kernel32 = koffi.load('kernel32.dll');
  const startup = koffi.struct('HS_STARTUPINFOW', {
    cb: 'uint32',
    reserved: 'void *',
    desktop: 'void *',
    title: 'void *',
    x: 'uint32',
    y: 'uint32',
    width: 'uint32',
    height: 'uint32',
    columns: 'uint32',
    rows: 'uint32',
    fill: 'uint32',
    flags: 'uint32',
    show: 'uint16',
    reserved2Size: 'uint16',
    reserved2: 'void *',
    input: 'void *',
    output: 'void *',
    error: 'void *',
  });
  koffi.struct('HS_PROCESS_INFORMATION', {
    process: 'void *',
    thread: 'void *',
    processId: 'uint32',
    threadId: 'uint32',
  });
  const create = kernel32.func(
    'bool __stdcall CreateProcessW(str16 program, void *commandLine, void *processAttributes, void *threadAttributes, bool inherit, uint32 flags, void *environment, str16 cwd, HS_STARTUPINFOW *startup, _Out_ HS_PROCESS_INFORMATION *info)',
  );
  const lastError = kernel32.func('uint32 __stdcall GetLastError()');
  const close = kernel32.func('bool __stdcall CloseHandle(void *handle)');
  return (program, commandLine, cwd) => {
    const info: { process?: unknown; thread?: unknown } = {};
    const line = Buffer.from(`${commandLine}\0`, 'utf16le');
    const created = create(
      program,
      line,
      null,
      null,
      false,
      CREATE_NEW_CONSOLE,
      null,
      cwd,
      { cb: koffi.sizeof(startup) },
      info,
    ) as boolean;
    if (!created) throw new Error(`Windows did not start PowerShell (error ${lastError()}).`);
    close(info.process);
    close(info.thread);
  };
}

/**
 * Opens Windows PowerShell on the folder in a new console. The shell sets
 * the variables and runs the program, and stays open in the folder once
 * the program ends. Its commands travel encoded, so no other program
 * parses them.
 */
export function openTerminal(launch: TerminalLaunch): Promise<null> {
  const root = process.env.SystemRoot;
  if (!root) return Promise.reject(new Error('SystemRoot is not set, so PowerShell is not found.'));
  const powershell = join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = [
    `Set-Location -LiteralPath ${quoted(launch.cwd)} -ErrorAction Stop`,
    ...Object.entries(launch.env).map(
      ([name, value]) => `[Environment]::SetEnvironmentVariable(${quoted(name)}, ${quoted(value)})`,
    ),
    `& ${[launch.program, ...launch.args].map(quoted).join(' ')}`,
  ].join('\n');
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  start ??= starter();
  start(powershell, `"${powershell}" -NoExit -EncodedCommand ${encoded}`, launch.cwd);
  return Promise.resolve(null);
}
