/**
 * The dashboard's line to the daemon this shell embeds: loopback, with the
 * install's bearer token on every request. The token comes from the shell
 * once, before the first render.
 */
import { invoke } from '@tauri-apps/api/core';

export const BASE = 'http://127.0.0.1:7283';

let token = '';

export async function loadToken(): Promise<void> {
  token = await invoke<string>('inference_token');
}

function headers(body: boolean): Record<string, string> {
  return {
    authorization: `Bearer ${token}`,
    ...(body && { 'content-type': 'application/json' }),
  };
}

export async function get<T>(path: string): Promise<T> {
  const resp = await fetch(`${BASE}${path}`, { headers: headers(false) });
  if (!resp.ok) throw new Error(`${path}: ${resp.status}`);
  return resp.json() as Promise<T>;
}

/** Follows the daemon's event streams and calls `onEvent` for every frame
 *  of either; a dropped stream is reopened after a short wait. The
 *  returned function ends the subscription. */
export function subscribe(onEvent: () => void): () => void {
  let live = true;
  const follow = async (path: string) => {
    while (live) {
      try {
        const resp = await fetch(`${BASE}${path}`, { headers: headers(false) });
        const reader = resp.body?.getReader();
        if (!reader) throw new Error(`${path}: no body`);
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

export async function post(path: string, body?: unknown): Promise<Response> {
  return fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: headers(body !== undefined),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
