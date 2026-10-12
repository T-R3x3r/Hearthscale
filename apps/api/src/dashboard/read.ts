import { config } from '../config.js';

/** How long an answer is kept: every page that asks within it reads the
 *  same answer, and nothing is read again. */
const KEEP_MS = 5 * 60 * 1000;

/** How long the api waits for PostHog to answer one query. */
const TIMEOUT_MS = 30_000;

const answers = new Map<string, { at: number; value: Promise<unknown> }>();

/** The answer under `key`: read once, then kept for `KEEP_MS`. A read that
 *  fails is not kept, so the next page reads again. */
export function kept<T>(key: string, read: () => Promise<T>): Promise<T> {
  const now = Date.now();
  for (const [held, answer] of answers) if (now - answer.at >= KEEP_MS) answers.delete(held);
  const held = answers.get(key);
  if (held) return held.value as Promise<T>;
  // A query of the database runs again at each `then`, so the answer kept
  // is the one promise of its first run.
  const value = Promise.resolve(read());
  answers.set(key, { at: now, value });
  value.catch(() => {
    if (answers.get(key)?.value === value) answers.delete(key);
  });
  return value;
}

/** A read the dashboard could not make, in words, with the status its page
 *  answers. */
export class Unread extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The rows of a HogQL query over the project's events, kept for
 *  `KEEP_MS`. Each row holds the query's columns in its order. */
export function hogql(query: string): Promise<unknown[][]> {
  return kept(query, async () => {
    const url = `${config.posthog.appHost}/api/projects/${config.posthog.projectId}/query/`;
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${config.posthog.personalApiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ query: { kind: 'HogQLQuery', query } }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      // fetch names the network's own failure only in its cause.
      const reason =
        error instanceof Error
          ? error.cause instanceof Error
            ? error.cause.message
            : error.message
          : String(error);
      throw new Unread(502, `PostHog was not reached: ${reason}`);
    }
    const body = (await response.json().catch(() => null)) as {
      results?: unknown;
      detail?: unknown;
    } | null;
    if (!response.ok) {
      const detail = typeof body?.detail === 'string' ? `: ${body.detail}` : '';
      throw new Unread(502, `PostHog refused a query with ${response.status}${detail}`);
    }
    if (!Array.isArray(body?.results)) throw new Unread(502, 'PostHog answered with no rows');
    return body.results as unknown[][];
  });
}
