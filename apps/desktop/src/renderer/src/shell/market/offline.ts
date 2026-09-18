/**
 * The line an install with no connection shows, in place of the reason
 * the daemon gives for a host it could not reach.
 */
export const OFFLINE_LINE = 'Hearthscale needs a connection to install this';

/** Whether a refusal says the artifact's host could not be reached: a name
 *  that does not resolve, or a connection that never opened. */
export function unreachable(message: string): boolean {
  return message.includes('did not resolve') || message.includes('fetch failed');
}
