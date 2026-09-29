/** Electron's words around a failure the main process threw back. */
const REMOTE = /^Error invoking remote method '[^']*': (?:\w*Error: )?/;

/** The message of a failure, without the words Electron wraps around one
 *  the main process threw back. */
export function remoteMessage(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).replace(REMOTE, '');
}
