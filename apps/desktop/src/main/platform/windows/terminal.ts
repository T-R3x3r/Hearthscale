/**
 * A terminal app in a folder, through `CreateProcessW`: Windows PowerShell
 * in a console of its own, which Windows shows in the default terminal app
 * the person set (Windows Terminal or the console host). The console gets
 * the person's environment as a terminal opened from the Start menu does,
 * read fresh, so a program installed since the client started is found
 * and no variable of the client's own reaches it.
 */
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type * as Koffi from 'koffi';
import type { TerminalLaunch, TerminalRefusal } from '../platform.ts';

const CREATE_NEW_CONSOLE = 0x10;
const CREATE_UNICODE_ENVIRONMENT = 0x400;
const TOKEN_DUPLICATE = 0x2;
const TOKEN_QUERY = 0x8;

/** A word as PowerShell reads it: in single quotes, with each character
 *  PowerShell ends such a string at doubled, the curly ones among them. */
const quoted = (word: string) => `'${word.replace(/['\u2018\u2019\u201A\u201B]/g, '$&$&')}'`;

/** The launch as PowerShell's commands: to the folder, the variables, the
 *  program with its arguments. */
function script(launch: TerminalLaunch): string {
  return [
    `Set-Location -LiteralPath ${quoted(launch.cwd)} -ErrorAction Stop`,
    ...Object.entries(launch.env).map(([name, value]) => `\${env:${name}} = ${quoted(value)}`),
    `& ${[launch.program, ...launch.args].map(quoted).join(' ')}`,
  ].join('; ');
}

type Start = (program: string, commandLine: string, cwd: string) => void;

let start: Start | null = null;

/** Starts a console program in a new console that holds none of this
 *  process's handles, with the person's environment read fresh. */
function starter(): Start {
  const koffi = createRequire(import.meta.url)('koffi') as typeof Koffi;
  const kernel32 = koffi.load('kernel32.dll');
  const advapi32 = koffi.load('advapi32.dll');
  const userenv = koffi.load('userenv.dll');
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
    'int __stdcall CreateProcessW(str16 program, void *commandLine, void *processAttributes, void *threadAttributes, int inherit, uint32 flags, void *environment, str16 cwd, HS_STARTUPINFOW *startup, _Out_ HS_PROCESS_INFORMATION *info)',
  );
  const currentProcess = kernel32.func('void * __stdcall GetCurrentProcess()');
  const openToken = advapi32.func(
    'int __stdcall OpenProcessToken(void *process, uint32 access, _Out_ void **token)',
  );
  const createBlock = userenv.func(
    'int __stdcall CreateEnvironmentBlock(_Out_ void **environment, void *token, int inherit)',
  );
  const destroyBlock = userenv.func('int __stdcall DestroyEnvironmentBlock(void *environment)');
  const lastError = kernel32.func('uint32 __stdcall GetLastError()');
  const close = kernel32.func('int __stdcall CloseHandle(void *handle)');
  const failed = (what: string) => new Error(`Windows did not ${what} (error ${lastError()}).`);
  return (program, commandLine, cwd) => {
    const token: unknown[] = [null];
    if (openToken(currentProcess(), TOKEN_QUERY | TOKEN_DUPLICATE, token) === 0) {
      throw failed('read the account of Hearthscale');
    }
    const block: unknown[] = [null];
    try {
      if (createBlock(block, token[0], 0) === 0) throw failed('read your environment');
    } finally {
      close(token[0]);
    }
    try {
      const info: { process?: unknown; thread?: unknown } = {};
      const created = create(
        program,
        Buffer.from(`${commandLine}\0`, 'utf16le'),
        null,
        null,
        0,
        CREATE_NEW_CONSOLE | CREATE_UNICODE_ENVIRONMENT,
        block[0],
        cwd,
        { cb: koffi.sizeof(startup) },
        info,
      ) as number;
      if (created === 0) throw failed('start PowerShell');
      close(info.process);
      close(info.thread);
    } finally {
      destroyBlock(block[0]);
    }
  };
}

/**
 * Opens Windows PowerShell on the folder in a new console. The shell sets
 * the variables and runs the program, and stays open in the folder once
 * the program ends. Its commands travel encoded, so no other program
 * parses them. A start Windows refuses, such as one an application
 * control policy blocks, answers the commands to run by hand.
 */
export async function openTerminal(launch: TerminalLaunch): Promise<TerminalRefusal | null> {
  const commands = script(launch);
  const refused = (why: string) => ({
    reason: `${why} Run this command in Windows PowerShell.`,
    command: commands,
  });
  const root = process.env.SystemRoot;
  if (!root) return refused('SystemRoot is not set, so PowerShell is not found.');
  const powershell = join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const encoded = Buffer.from(commands, 'utf16le').toString('base64');
  try {
    start ??= starter();
    start(powershell, `"${powershell}" -NoExit -EncodedCommand ${encoded}`, launch.cwd);
    return null;
  } catch (e) {
    return refused(e instanceof Error ? e.message : String(e));
  }
}
