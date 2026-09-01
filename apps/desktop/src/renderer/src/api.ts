/**
 * The renderer's client for the platform session API. The renderer is one
 * surface among equals: the same calls a paired remote surface makes, spoken
 * over localhost.
 */
import type {
  Ask,
  AskAnswer,
  Grant,
  GrantCapability,
  PlatformEvent,
  PluginEntry,
  SessionData,
  TrustState,
} from '@hearthscale/contract';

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

export const listAsks = () => api<Ask[]>('/ask');

export const answerAsk = (id: string, answer: AskAnswer) =>
  api(`/ask/${id}`, { method: 'POST', body: JSON.stringify(answer) });

export const listGrants = () => api<Grant[]>('/grant');

export const addGrant = (path: string, capability: GrantCapability, app?: string) =>
  api<Grant>('/grant', { method: 'POST', body: JSON.stringify({ path, capability, app }) });

export const revokeGrant = (grant: Grant) =>
  api('/grant/revoke', {
    method: 'POST',
    body: JSON.stringify({
      principal: grant.principal,
      capability: grant.capability,
      subject: grant.subject,
    }),
  });

export const getTrust = () => api<TrustState>('/trust');

export const setTrust = (next: TrustState) =>
  api<TrustState>('/trust', { method: 'PUT', body: JSON.stringify(next) });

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
export function subscribeEvents(onEvent: (event: PlatformEvent) => void): () => void {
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
          if (line.startsWith('data: ')) onEvent(JSON.parse(line.slice(6)) as PlatformEvent);
        }
      }
    }
  })().catch(() => {
    // The stream dies with the window or the server; nothing to recover.
  });
  return () => controller.abort();
}
