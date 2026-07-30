import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { renameDevice, unpairDevice, type DeviceSummary } from './api.ts';
import { useAppData } from './app-data.tsx';
import { PairIcon, RenameIcon, StatusDot, UnpairIcon } from './icons.tsx';
import { PageHeader } from './PageHeader.tsx';
import { useAppPath } from './route-paths.tsx';

/** Presence is mirrored from the broker, so it can lag; show when, not just whether. */
function presenceLine(device: DeviceSummary): string {
  const hardware = device.hardware
    ? ` · ${device.hardware.chip} · ${Math.round(device.hardware.memoryBytes / 1_000_000_000)} GB`
    : '';
  if (device.online) return `Online now${hardware}`;
  if (!device.lastSeenAt) return `Never connected${hardware}`;
  const seconds = Math.round((Date.now() - new Date(device.lastSeenAt).getTime()) / 1000);
  const ago =
    seconds < 60
      ? 'just now'
      : seconds < 3600
        ? `${Math.floor(seconds / 60)} min ago`
        : seconds < 86_400
          ? `${Math.floor(seconds / 3600)} h ago`
          : `${Math.floor(seconds / 86_400)} d ago`;
  return `Last seen ${ago}${hardware}`;
}

export function DevicesPage() {
  const navigate = useNavigate();
  const toApp = useAppPath();
  const { devices, deviceError } = useAppData();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ id: string; action: 'rename' | 'unpair' } | null>(null);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [renamed, setRenamed] = useState<Record<string, string>>({});

  const onUnpair = async (device: DeviceSummary) => {
    const label = device.name ?? 'this device';
    if (!confirm(`Unpair ${label}? Its token stops working immediately.`)) return;
    setBusy({ id: device.id, action: 'unpair' });
    const result = await unpairDevice(device.id);
    setBusy(null);
    if (!result.ok) setError(result.error);
  };

  const onRename = async (event: FormEvent, device: DeviceSummary) => {
    event.preventDefault();
    const name = editing?.id === device.id ? editing.name.trim() : '';
    if (name === '') return;

    setBusy({ id: device.id, action: 'rename' });
    setError(null);
    const result = await renameDevice(device.id, name);
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    // The 5s presence poll will bring the canonical name; bridge the gap.
    setRenamed((current) => ({ ...current, [device.id]: name }));
    setEditing(null);
  };

  return (
    <>
      <PageHeader title="Devices" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[840px] px-7 py-10">
          <h1 className="m-0 mb-1.5 text-[26px] font-semibold tracking-[-0.02em]">Your devices</h1>
          <p className="m-0 mb-[26px] text-[14.5px]" style={{ color: 'var(--fg2)' }}>
            Machines running the Hearthscale client. Models on these answer your chats.
          </p>

          {(error ?? deviceError) && (
            <p
              className="mb-5 rounded-(--r) border px-4 py-3 text-sm"
              style={{
                borderColor: 'var(--line2)',
                background: 'var(--panel)',
                color: 'var(--fg2)',
              }}
            >
              {error ?? deviceError}
            </p>
          )}

          {devices === null ? (
            <p className="text-sm" style={{ color: 'var(--fg2)' }}>
              Loading your devices…
            </p>
          ) : devices.length > 0 ? (
            <div
              className="overflow-hidden rounded-(--r-lg) border"
              style={{ borderColor: 'var(--line)', background: 'var(--panel)' }}
            >
              {devices.map((device, index) => (
                <div
                  key={device.id}
                  className="flex flex-wrap items-center gap-4 px-5 py-[18px]"
                  style={
                    index < devices.length - 1
                      ? { borderBottom: '1px solid var(--line)' }
                      : undefined
                  }
                >
                  <StatusDot on={device.online} ring={device.online} />
                  <div className="min-w-[180px] flex-1">
                    {editing?.id === device.id ? (
                      <form
                        onSubmit={(event) => void onRename(event, device)}
                        className="flex max-w-sm items-center gap-2"
                      >
                        <input
                          value={editing.name}
                          onChange={(event) =>
                            setEditing({ id: device.id, name: event.target.value })
                          }
                          maxLength={120}
                          autoFocus
                          required
                          aria-label="Device name"
                          className="min-w-0 flex-1 rounded-(--r-sm) border px-2 py-1 text-sm outline-none"
                          style={{
                            borderColor: 'var(--gold)',
                            background: 'var(--panel2)',
                            color: 'var(--fg)',
                          }}
                        />
                        <button
                          type="submit"
                          disabled={
                            editing.name.trim() === '' ||
                            (busy?.id === device.id && busy.action === 'rename')
                          }
                          className="cursor-pointer rounded-(--r-sm) border-0 px-2.5 py-1.5 text-xs font-semibold disabled:opacity-40"
                          style={{
                            background: 'linear-gradient(180deg,#ffd074,#ff9d2e)',
                            color: 'var(--goldink)',
                          }}
                        >
                          {busy?.id === device.id && busy.action === 'rename' ? 'Saving…' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          disabled={busy?.id === device.id}
                          className="cursor-pointer rounded-(--r-sm) border bg-transparent px-2.5 py-1.5 text-xs disabled:opacity-40"
                          style={{ borderColor: 'var(--line2)', color: 'var(--fg2)' }}
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <p className="m-0 text-[14.5px] font-semibold">
                        {renamed[device.id] ?? device.name ?? 'Unnamed device'}
                      </p>
                    )}
                    <p className="mt-[3px] mb-0 text-[12.5px]" style={{ color: 'var(--fg2)' }}>
                      {presenceLine(device)}
                    </p>
                  </div>
                  <p className="m-0 flex-1 font-mono text-[11.5px]" style={{ color: 'var(--fg2)' }}>
                    {device.models.length > 0
                      ? device.models.map((model) => model.id).join(', ')
                      : 'No models yet'}
                  </p>
                  <DeviceButton
                    icon={<RenameIcon />}
                    disabled={busy?.id === device.id || editing?.id === device.id}
                    onClick={() => setEditing({ id: device.id, name: device.name ?? '' })}
                  >
                    Rename
                  </DeviceButton>
                  <DeviceButton
                    icon={<UnpairIcon />}
                    disabled={busy?.id === device.id || editing?.id === device.id}
                    onClick={() => void onUnpair(device)}
                  >
                    {busy?.id === device.id && busy.action === 'unpair' ? 'Unpairing…' : 'Unpair'}
                  </DeviceButton>
                </div>
              ))}
            </div>
          ) : null}

          {devices !== null && (
            <div
              className="mt-4 flex flex-wrap items-center gap-3 rounded-(--r-lg) border px-5 py-4"
              style={{ borderColor: 'var(--line)', background: 'var(--panel2)' }}
            >
              <p className="m-0 flex-1 text-[13.5px]" style={{ color: 'var(--fg2)' }}>
                Install the Hearthscale client on the machine running your models, then pair it
                here. macOS and Windows.
              </p>
              <button
                type="button"
                onClick={() => void navigate(toApp('/pair'))}
                className="inline-flex cursor-pointer items-center gap-2 rounded-(--r-sm) border-0 px-4 py-[9px] text-[13.5px] font-semibold hover:brightness-106"
                style={{
                  background: 'linear-gradient(180deg,#ffd074,#ff9d2e)',
                  color: 'var(--goldink)',
                }}
              >
                <PairIcon />
                Pair a device
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function DeviceButton({
  icon,
  disabled,
  onClick,
  children,
}: {
  icon: React.ReactNode;
  disabled: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex cursor-pointer items-center gap-[7px] rounded-(--r-sm) border bg-transparent px-[13px] py-[7px] text-[12.5px] hover:border-(--fg2) hover:text-(--fg) disabled:cursor-default disabled:opacity-50"
      style={{ borderColor: 'var(--line2)', color: 'var(--fg2)' }}
    >
      {icon}
      {children}
    </button>
  );
}
