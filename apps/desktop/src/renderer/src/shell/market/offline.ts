/**
 * The line an install with no connection shows, in place of the reason
 * the daemon gives for a host it could not reach.
 */
export const OFFLINE_LINE = 'Hearthscale needs a connection to install this';

/** Whether a refusal says the host it needed could not be reached. The
 *  platform's own fetch and the engine's client each have their words for
 *  it, and a first run with no connection meets both. */
export function unreachable(message: string): boolean {
  return /did not resolve|fetch failed|error sending request|dns error|connect/i.test(message);
}
