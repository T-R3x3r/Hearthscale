import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listDevices, unpairDevice, type DeviceSummary } from './api.ts';

/** Presence is mirrored from the broker, so it can lag; show when, not just whether. */
function lastSeen(device: DeviceSummary): string {
  if (device.online) return 'Online now';
  if (!device.lastSeenAt) return 'Never connected';
  const seconds = Math.round((Date.now() - new Date(device.lastSeenAt).getTime()) / 1000);
  if (seconds < 60) return 'Last seen just now';
  if (seconds < 3600) return `Last seen ${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `Last seen ${Math.floor(seconds / 3600)} h ago`;
  return `Last seen ${Math.floor(seconds / 86_400)} d ago`;
}

function formatMemory(bytes: number): string {
  return `${Math.round(bytes / 1_000_000_000)} GB`;
}

export function DevicesPage() {
  const [devices, setDevices] = useState<DeviceSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const result = await listDevices();
    if (result.ok) {
      setDevices(result.data.devices);
      setError(null);
    } else {
      setError(result.error);
      setDevices([]);
    }
  }, []);

  useEffect(() => {
    void refresh();
    // Presence comes from a Postgres mirror the broker writes, so polling is
    // the intended mechanism here — no socket needed for the dashboard.
    const timer = setInterval(() => void refresh(), 5000);
    return () => clearInterval(timer);
  }, [refresh]);

  const onUnpair = async (device: DeviceSummary) => {
    const label = device.name ?? 'this device';
    if (!confirm(`Unpair ${label}? Its token stops working immediately.`)) return;
    setBusy(device.id);
    const result = await unpairDevice(device.id);
    setBusy(null);
    if (!result.ok) setError(result.error);
    await refresh();
  };

  if (devices === null) {
    return <p className="text-fg-muted">Loading your devices…</p>;
  }

  return (
    <section>
      <h1 className="mb-1 text-2xl font-semibold">Your devices</h1>
      <p className="mb-6 text-sm text-fg-muted">
        Machines running the Hearth client. Models on these answer your chats.
      </p>

      {error && (
        <p className="mb-6 border border-line-strong bg-panel px-4 py-3 text-sm text-fg-muted">
          {error}
        </p>
      )}

      {devices.length === 0 ? (
        <EmptyState />
      ) : (
        <ul className="border border-line">
          {devices.map((device) => (
            <li
              key={device.id}
              className="flex flex-wrap items-center gap-4 border-b border-line px-4 py-4 last:border-b-0"
            >
              <span
                aria-hidden="true"
                className={`size-2 shrink-0 ${device.online ? 'bg-gold' : 'bg-fg-faint'}`}
              />
              <div className="min-w-40 flex-1">
                <p className="font-medium">{device.name ?? 'Unnamed device'}</p>
                <p className="text-xs text-fg-muted">{lastSeen(device)}</p>
              </div>
              <div className="text-xs text-fg-muted">
                {device.hardware ? (
                  <>
                    {device.hardware.chip} · {formatMemory(device.hardware.memoryBytes)}
                  </>
                ) : (
                  '—'
                )}
              </div>
              <div className="font-mono text-xs text-fg-muted">
                {device.models.length > 0
                  ? device.models.map((model) => model.id).join(', ')
                  : 'No models yet'}
              </div>
              <button
                type="button"
                onClick={() => void onUnpair(device)}
                disabled={busy === device.id}
                className="border border-line-strong px-3 py-1.5 text-xs text-fg-muted transition-colors hover:border-fg-muted hover:text-fg disabled:opacity-50"
              >
                {busy === device.id ? 'Unpairing…' : 'Unpair'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function EmptyState() {
  return (
    <div className="border border-line bg-panel px-6 py-10 text-center">
      <p className="mb-2 font-medium">No devices yet</p>
      <p className="mb-6 text-sm text-fg-muted">
        Install the Hearth client on the machine running your models, then pair it here.
      </p>
      <Link
        to="/app/pair"
        className="inline-block bg-gold px-4 py-2 text-sm font-medium text-gold-ink"
      >
        Pair a device
      </Link>
    </div>
  );
}
