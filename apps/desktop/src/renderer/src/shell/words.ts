/**
 * The words a failed request is shown in: a missing connection and an
 * engine still starting say so plainly, and every other failure keeps the
 * platform's own sentence.
 */
import { ClientError } from '@hearthscale/client';

const OFFLINE_WORDS = 'Hearthscale could not reach the internet. Check the connection.';
const ENGINE_WAITING_WORDS = 'This computer’s engine has not answered yet.';

/** Whether a failure says a host could not be reached. The platform's own
 *  fetch and the engine's client each have their words for it. */
export function unreachable(message: string): boolean {
  return /did not resolve|fetch failed|error sending request|dns error|ENOTFOUND|ECONNREFUSED/i.test(
    message,
  );
}

const sentence = (text: string) => {
  const trimmed = text.trim();
  const opened = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return /[.!?…]$/.test(opened) ? opened : `${opened}.`;
};

/** Electron's words around a failure the main process threw back. */
const REMOTE = /^Error invoking remote method '[^']*': (?:\w*Error: )?/;

export function problemWords(e: unknown): string {
  const message = (e instanceof Error ? e.message : String(e)).replace(REMOTE, '');
  return unreachable(message) ? OFFLINE_WORDS : sentence(message);
}

/** The words of a failed call to this computer's engine, which answers
 *  unavailable while it starts. */
export function engineWords(e: unknown): string {
  return e instanceof ClientError && e.code === 'unavailable' && !unreachable(e.message)
    ? ENGINE_WAITING_WORDS
    : problemWords(e);
}
