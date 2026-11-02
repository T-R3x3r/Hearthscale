/**
 * The dashboard's line to the daemon this shell embeds: loopback, with the
 * install's bearer token on every request. The token comes from the shell
 * once, before the first render.
 */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { CONTRACT_VERSION, type HelloResponse, type HubTask } from '@hearthscale/contract';

export const BASE = 'http://127.0.0.1:7283';

export interface ServerState {
  phase: 'starting' | 'running' | 'stopping' | 'stopped' | 'failed';
  error: string | null;
  /** The Server starts again on its own after it stops: the desktop owns
   *  it with "Start Server automatically" on. */
  automatic: boolean;
}

export function serverStatus(): Promise<ServerState> {
  return invoke<ServerState>('server_status');
}

export function onServerState(onState: (state: ServerState) => void): Promise<() => void> {
  return listen<ServerState>('server-state', (event) => onState(event.payload));
}

export function setServerRunning(running: boolean): Promise<void> {
  return invoke(running ? 'start_server' : 'shutdown_server');
}

/** Where the window was asked to open: one model's settings, the Runtime
 *  page, the Explore page at one task, or the cards of the waiting
 *  requests. */
export type Shown = { model: string } | 'runtime' | 'requests' | { explore: HubTask };

/** What the window was last asked to show, once; null when nothing. */
export function takeShown(): Promise<Shown | null> {
  return invoke<Shown | null>('take_shown');
}

/** Keeps the window above other windows, or lets it go. */
export function keepOnTop(on: boolean): Promise<void> {
  return invoke('keep_on_top', { on });
}

/** Calls back when the tray or a later launch asks the running window to
 *  show something. */
export function onShow(fn: () => void): Promise<() => void> {
  return listen('show', () => fn());
}

let bearer = '';
let handshake: Promise<void> | null = null;

export class ContractMismatch extends Error {}

export function reconnect(): void {
  handshake = null;
}

function connect(): Promise<void> {
  if (handshake) return handshake;
  const pending = (async () => {
    const response = await fetch(`${BASE}/hello`, {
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

export async function loadToken(): Promise<void> {
  bearer = await invoke<string>('inference_token');
}

export function pickModelFile(projector: boolean): Promise<string | null> {
  return invoke<string | null>('pick_model_file', { projector });
}

/** A folder the person picks in the system's dialog; null when they close it. */
export function pickModelsFolder(): Promise<string | null> {
  return invoke<string | null>('pick_models_folder');
}

/** The install's one bearer token, which the Local API page offers to copy. */
export function token(): string {
  return bearer;
}

export async function request(path: string, init: RequestInit = {}): Promise<Response> {
  await connect();
  const supplied = new Headers(init.headers);
  supplied.set('authorization', `Bearer ${bearer}`);
  try {
    return await fetch(`${BASE}${path}`, { ...init, headers: supplied });
  } catch (error) {
    if (!init.signal?.aborted) reconnect();
    throw error;
  }
}

function headers(body: boolean): Record<string, string> {
  return {
    authorization: `Bearer ${bearer}`,
    ...(body && { 'content-type': 'application/json' }),
  };
}

async function responseError(response: Response): Promise<Error> {
  const body = await response.json().catch(() => null);
  const message =
    typeof body?.error?.message === 'string'
      ? body.error.message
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
