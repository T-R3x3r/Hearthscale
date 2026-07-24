/**
 * Thin, fail-soft API client. Every call fails soft — a missing backend returns
 * null/false, never throws — so the UI always has a fallback and the site works
 * as a pure static page with no server.
 */

export interface HealthStatus {
  ok: boolean;
  service: string;
  db: 'configured' | 'not-configured';
  auth: 'configured' | 'not-configured';
  time: string;
}

export async function getHealth(): Promise<HealthStatus | null> {
  try {
    const res = await fetch('/api/health', { headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    return (await res.json()) as HealthStatus;
  } catch {
    return null;
  }
}
