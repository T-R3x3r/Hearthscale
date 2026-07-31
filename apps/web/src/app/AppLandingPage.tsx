import { Navigate } from 'react-router-dom';
import type { DeviceSummary } from './api.ts';
import { useAppData } from './app-data.tsx';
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
  const { devices, deviceError } = useAppData();

  if (devices !== null && !deviceError) {
    return <Navigate to={toApp(appLandingDestination(devices))} replace />;
  }

  return (
    <div className="flex flex-1 items-center justify-center p-10">
      <div
        className="w-full max-w-md rounded-(--r-lg) border p-6"
        style={{ borderColor: 'var(--line)', background: 'var(--panel)' }}
      >
        {deviceError ? (
          <>
            <p
              className="m-0 mb-2 font-mono text-[10px] tracking-[0.14em] uppercase"
              style={{ color: 'var(--fg3)' }}
            >
              Device status unavailable
            </p>
            <p className="m-0 text-sm" style={{ color: 'var(--fg2)' }}>
              Hearthscale could not decide where to send you: {deviceError}. Retrying automatically…
            </p>
          </>
        ) : (
          <p className="m-0 text-sm" style={{ color: 'var(--fg2)' }}>
            Checking your devices…
          </p>
        )}
      </div>
    </div>
  );
}
