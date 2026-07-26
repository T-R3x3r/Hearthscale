import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { listDevices, type DeviceSummary } from './api.ts';
import { useAppPath } from './route-paths.tsx';

export type AppLandingDestination = '/pair' | '/devices' | '/chat';

export function appLandingDestination(devices: DeviceSummary[]): AppLandingDestination {
  if (devices.length === 0) return '/pair';
  if (devices.some((device) => device.online && device.models.length > 0)) return '/chat';
  return '/devices';
}

/**
 * Session-aware product entry point. AppShell renders this only after auth;
 * this second decision sends the user to the first useful surface for their
 * current device state.
 */
export function AppLandingPage() {
  const toApp = useAppPath();
  const [destination, setDestination] = useState<AppLandingDestination | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    setDestination(null);
    setError(null);
    setAttempt((current) => current + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void listDevices().then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDestination(appLandingDestination(result.data.devices));
    });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (destination) return <Navigate to={toApp(destination)} replace />;

  return (
    <section className="mx-auto max-w-md border border-line bg-panel p-6">
      {error ? (
        <>
          <p className="mb-2 font-mono text-xs uppercase tracking-[0.16em] text-gold">
            Device status unavailable
          </p>
          <p className="mb-5 text-sm text-fg-muted">
            Hearthscale could not decide where to send you: {error}
          </p>
          <button
            type="button"
            onClick={retry}
            className="border border-line-strong px-4 py-2 text-sm transition-colors hover:border-fg-muted hover:text-fg"
          >
            Try again
          </button>
        </>
      ) : (
        <p className="text-sm text-fg-muted">Checking your devices…</p>
      )}
    </section>
  );
}
