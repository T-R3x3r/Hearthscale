/**
 * The dashboard's line to its Server: every request goes to the host's
 * base, with the host's bearer where it names one.
 */
import { CONTRACT_VERSION, type HelloResponse } from '@hearthscale/contract';
import { host } from './host.ts';

let handshake: Promise<void> | null = null;

export class ContractMismatch extends Error {}

export function reconnect(): void {
  handshake = null;
}

function connect(): Promise<void> {
  if (handshake) return handshake;
  const pending = (async () => {
    const response = await fetch(`${host().base}/hello`, {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ contractVersion: CONTRACT_VERSION }),
    });
    if (!response.ok) throw await responseError(response);
    const hello = (await response.json()) as HelloResponse;
    if (
      typeof hello.contractVersion !== 'string' ||
      hello.outdated ||
      hello.contractVersion.split('.')[0] !== CONTRACT_VERSION.split('.')[0]
    ) {
      throw new ContractMismatch(
        hello.outdated ||
          `The dashboard uses inference contract ${CONTRACT_VERSION}, but this server reports ${hello.contractVersion ?? 'an unknown version'}. Update both to matching versions, then reconnect.`,
      );
    }
  })();
  handshake = pending;
  void pending.catch((error: unknown) => {
    if (!(error instanceof ContractMismatch) && handshake === pending) handshake = null;
  });
  return pending;
}

export async function request(path: string, init: RequestInit = {}): Promise<Response> {
  await connect();
  const supplied = new Headers(init.headers);
  const bearer = host().bearer;
  if (bearer) supplied.set('authorization', `Bearer ${bearer}`);
  try {
    return await fetch(`${host().base}${path}`, { ...init, headers: supplied });
  } catch (error) {
    if (!init.signal?.aborted) reconnect();
    throw error;
  }
}

function headers(body: boolean): Record<string, string> {
  const bearer = host().bearer;
  return {
    ...(bearer && { authorization: `Bearer ${bearer}` }),
    ...(body && { 'content-type': 'application/json' }),
  };
}

/** The words of a refusal: the Server's, or in a window on another
 *  computer, Hearthscale's when it does not reach the Server. */
async function responseError(response: Response): Promise<Error> {
  const body = await response.json().catch(() => null);
  const message =
    typeof body?.error?.message === 'string'
      ? body.error.message
      : typeof body?.message === 'string'
        ? body.message
        : `Request failed (${response.status}${response.statusText ? ` ${response.statusText}` : ''}).`;
  return new Error(message);
}

/** The JSON a route answered, or the error it refused with; a route that
 *  answers no body answers null. */
export async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw await responseError(response);
  if (response.status === 204) return null as T;
  return response.json() as Promise<T>;
}

export async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  return readJson(await request(path, signal ? { signal } : {}));
}

/** A text document, from a route that answers markdown rather than JSON. */
export async function getText(path: string): Promise<string> {
  const resp = await request(path);
  if (!resp.ok) throw await responseError(resp);
  return resp.text();
}

/** Follows the daemon's event streams and calls `onEvent` for every frame
 *  of either, and once for each stream that opens — a stream that connects
 *  is a daemon whose state has not been read yet, which is the case both
 *  for a dashboard that painted before the listener was up and for one
 *  whose stream dropped and missed frames. A dropped stream is reopened
 *  after a short wait. The returned function ends the subscription. */
export function subscribe(onEvent: () => void): () => void {
  let live = true;
  const controller = new AbortController();
  const follow = async (path: string) => {
    while (live) {
      try {
        const resp = await request(path, { signal: controller.signal });
        if (!resp.ok) throw await responseError(resp);
        const reader = resp.body?.getReader();
        if (!reader) throw new Error(`${path}: no body`);
        onEvent();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done || !live) break;
          buffer += decoder.decode(value, { stream: true });
          let cut;
          while ((cut = buffer.indexOf('\n\n')) !== -1) {
            if (buffer.slice(0, cut).startsWith('data: ')) onEvent();
            buffer = buffer.slice(cut + 2);
          }
        }
        if (live) reconnect();
      } catch (error) {
        if (live && !(error instanceof ContractMismatch)) reconnect();
      }
      if (live) await new Promise((r) => setTimeout(r, 2000));
    }
  };
  void follow('/control/events');
  void follow('/local/events');
  return () => {
    live = false;
    controller.abort();
  };
}

export async function patch<T = unknown>(path: string, body: unknown): Promise<T> {
  return readJson(
    await request(path, { method: 'PATCH', headers: headers(true), body: JSON.stringify(body) }),
  );
}

export async function put<T = unknown>(path: string, body: unknown): Promise<T> {
  return readJson(
    await request(path, { method: 'PUT', headers: headers(true), body: JSON.stringify(body) }),
  );
}

export async function del<T = unknown>(path: string): Promise<T> {
  return readJson(await request(path, { method: 'DELETE' }));
}

export async function post<T = unknown>(path: string, body?: unknown): Promise<T> {
  return readJson(
    await request(path, {
      method: 'POST',
      headers: headers(body !== undefined),
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
}
