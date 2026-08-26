/**
 * The renderer's client for the harness session API. The renderer is one
 * surface among equals: the same calls the phone and the webapp will make,
 * spoken over localhost.
 */
import type { PluginEntry, SessionData, SessionEvent } from '@hearthscale/harness';

const { harnessUrl, token } = window.hearthscale;

/** An authenticated request to the session server; the raw Response, for
 *  callers (plugins included) that want more than JSON. */
export function request(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${harnessUrl}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
    },
  });
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await request(path, init);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

export const listSessions = () => api<SessionData[]>('/session');

export const listHarnesses = () => api<{ id: string; tools: string[] }[]>('/harness');

export const createSession = (harness?: string) =>
  api<SessionData>('/session', { method: 'POST', body: JSON.stringify({ harness }) });

export const sendMessage = (id: string, text: string, model?: string) =>
  api(`/session/${id}/message`, { method: 'POST', body: JSON.stringify({ text, model }) });

export const abortTurn = (id: string) => api(`/session/${id}/abort`, { method: 'POST' });

export const deleteSession = (id: string) => api(`/session/${id}`, { method: 'DELETE' });

export const answerConsent = (id: string, allow: boolean, grantFolder?: string) =>
  api(`/consent/${id}`, { method: 'POST', body: JSON.stringify({ allow, grantFolder }) });

export const listPlugins = () => api<PluginEntry[]>('/plugins');

export const enablePlugin = (id: string) =>
  api<PluginEntry>(`/plugins/${id}/enable`, { method: 'POST' });

export const disablePlugin = (id: string) =>
  api<PluginEntry>(`/plugins/${id}/disable`, { method: 'POST' });

export const pluginFile = async (id: string, name: 'renderer.js' | 'styles.css') => {
  const res = await request(`/plugins/${id}/${name}`);
  if (!res.ok) throw new Error(`plugin ${id} ${name}: HTTP ${res.status}`);
  return res.text();
};

/** Reads the SSE event stream; returns the unsubscribe. Implemented over
 *  fetch because EventSource cannot carry the Authorization header. */
export function subscribeEvents(onEvent: (event: SessionEvent) => void): () => void {
  const controller = new AbortController();
  void (async () => {
    const res = await fetch(`${harnessUrl}/event`, {
      headers: { authorization: `Bearer ${token}` },
      signal: controller.signal,
    });
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let cut;
      while ((cut = buffer.indexOf('\n\n')) !== -1) {
        const lines = buffer.slice(0, cut).split('\n');
        buffer = buffer.slice(cut + 2);
        for (const line of lines) {
          if (line.startsWith('data: ')) onEvent(JSON.parse(line.slice(6)) as SessionEvent);
        }
      }
    }
  })().catch(() => {
    // The stream dies with the window or the server; nothing to recover.
  });
  return () => controller.abort();
}
