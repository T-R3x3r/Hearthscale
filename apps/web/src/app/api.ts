/**
 * Product API client.
 *
 * Unlike the marketing page's fail-soft `getHealth`, these calls surface
 * failures: the device dashboard showing an empty list because a request
 * quietly failed would be worse than showing an error.
 */

export interface DeviceSummary {
  id: string;
  name: string | null;
  online: boolean;
  lastSeenAt: string | null;
  hardware: { platform: string; chip: string; memoryBytes: number } | null;
  models: { id: string; name: string }[];
  createdAt: string;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

async function request<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: { accept: 'application/json', ...(init?.headers ?? {}) },
    });
  } catch {
    return { ok: false, status: 0, error: 'Could not reach the server' };
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Non-JSON response — fall through to the status-based message.
  }

  if (!response.ok) {
    const error =
      typeof (body as { error?: unknown } | null)?.error === 'string'
        ? (body as { error: string }).error
        : `Request failed (${response.status})`;
    return { ok: false, status: response.status, error };
  }
  return { ok: true, data: body as T };
}

export const listDevices = () => request<{ ok: true; devices: DeviceSummary[] }>('/api/devices');

export const renameDevice = (id: string, name: string) =>
  request<{ ok: true }>(`/api/devices/${id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  });

export const unpairDevice = (id: string) =>
  request<{ ok: true; disconnected: boolean }>(`/api/devices/${id}`, { method: 'DELETE' });

export const confirmPairingCode = (code: string, deviceName?: string) =>
  request<{ ok: true }>('/api/pair', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, ...(deviceName ? { deviceName } : {}) }),
  });
