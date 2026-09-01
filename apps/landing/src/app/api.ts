/**
 * The marketing site's API client: the download links and one thin
 * `request` helper the waitlist form rides on.
 */

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

/** Same-origin so the browser sends its HttpOnly Better Auth cookie. */
export const MACOS_CLIENT_DOWNLOAD_URL = '/api/downloads/macos';
export const WINDOWS_CLIENT_DOWNLOAD_URL = '/api/downloads/windows';

export type ClientPlatform = 'mac' | 'windows' | 'other';

/**
 * Which installer this visitor most likely wants. UA sniffing is fine here:
 * a wrong answer swaps which of two working links is primary, nothing more.
 * `other` (Linux, phones) defaults to Mac — the original ship target — until
 * there is something better to offer.
 */
export function detectPlatform(): ClientPlatform {
  const platform = (
    (navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform ??
    navigator.platform ??
    ''
  ).toLowerCase();
  if (platform.startsWith('win')) return 'windows';
  if (platform.startsWith('mac')) return 'mac';
  return 'other';
}

export async function request<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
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
