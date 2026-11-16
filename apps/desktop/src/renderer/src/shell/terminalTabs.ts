/**
 * The terminal tabs: the person's own shell in a tab of the shell's own,
 * started in a folder with a program's command line typed into it.
 */

/** The size a shell opens at before its tab draws it; the tab then gives
 *  it the tab's own size. */
export const FIRST_SIZE = { cols: 80, rows: 24 };

/** A word every shell reads as it stands. */
const BARE = /^[\w\-./:=]+$/;

/** A program by its path and its arguments as one line for the shell the
 *  platform names: each word that holds anything else than `BARE` allows
 *  is quoted, in PowerShell's way or in the way of the POSIX shells, and
 *  PowerShell starts the program with its call operator. */
export function commandLine(shell: string, program: string, args: string[]): string {
  const powershell = shell === 'PowerShell';
  const quote = (word: string) =>
    BARE.test(word)
      ? word
      : powershell
        ? `'${word.replaceAll("'", "''")}'`
        : `'${word.replaceAll("'", "'\\''")}'`;
  const words = [program, ...args].map(quote).join(' ');
  return powershell ? `& ${words}` : words;
}
