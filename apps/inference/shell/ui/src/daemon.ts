/**
 * The dashboard's line to the daemon this shell embeds: loopback, with the
 * install's bearer token on every request. The token comes from the shell
 * once, before the first render.
 */
import { invoke } from '@tauri-apps/api/core';

export const BASE = 'http://127.0.0.1:7283';

let bearer = '';

export async function loadToken(): Promise<void> {
  bearer = await invoke<string>('inference_token');
}

/** The install's one bearer token, which the Local API page offers to copy. */
export function token(): string {
  return bearer;
}

function headers(body: boolean): Record<string, string> {
  return {
    authorization: `Bearer ${bearer}`,
    ...(body && { 'content-type': 'application/json' }),
  };
}

export async function get<T>(path: string): Promise<T> {
  const resp = await fetch(`${BASE}${path}`, { headers: headers(false) });
  if (!resp.ok) throw new Error(`${path}: ${resp.status}`);
  return resp.json() as Promise<T>;
}

/** A text document, from a route that answers markdown rather than JSON. */
export async function getText(path: string): Promise<string> {
  const resp = await fetch(`${BASE}${path}`, { headers: headers(false) });
  if (!resp.ok) throw new Error(`${path}: ${resp.status}`);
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
  const follow = async (path: string) => {
    while (live) {
      try {
        const resp = await fetch(`${BASE}${path}`, { headers: headers(false) });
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
      } catch {
        // The daemon is away; the next attempt follows the wait below.
      }
      if (live) await new Promise((r) => setTimeout(r, 2000));
    }
  };
  void follow('/control/events');
  void follow('/local/events');
  return () => {
    live = false;
  };
}

export async function patch(path: string, body: unknown): Promise<Response> {
  return fetch(`${BASE}${path}`, {
    method: 'PATCH',
    headers: headers(true),
    body: JSON.stringify(body),
  });
}

export async function put(path: string, body: unknown): Promise<Response> {
  return fetch(`${BASE}${path}`, {
    method: 'PUT',
    headers: headers(true),
    body: JSON.stringify(body),
  });
}

export async function del(path: string): Promise<Response> {
  return fetch(`${BASE}${path}`, { method: 'DELETE', headers: headers(false) });
}

export async function post(path: string, body?: unknown): Promise<Response> {
  return fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: headers(body !== undefined),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
