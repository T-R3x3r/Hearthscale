import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { clientDownloads, confirmPairingCode, detectPlatform } from './api.ts';
import { DownloadIcon, PairIcon } from '@hearthscale/ui';
import { PageHeader } from './PageHeader.tsx';
import { useAppPath } from './route-paths.tsx';

/**
 * Step 2 of the device-code flow: the client shows a code, the user types it
 * here, and the broker binds it to this account. The client is already polling.
 */
export function PairPage() {
  const navigate = useNavigate();
  const toApp = useAppPath();
  const [code, setCode] = useState('');
  const [deviceName, setDeviceName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const downloads = clientDownloads();
  // One full-width button for the visitor's own OS; both only when the
  // platform cannot be told (Linux, phones) and either might be right.
  const platform = detectPlatform();
  const platformButtons =
    platform === 'windows'
      ? ([['Download for Windows', downloads.primary.href]] as const)
      : platform === 'mac'
        ? ([['Download for macOS', downloads.primary.href]] as const)
        : ([
            ['Download for macOS', downloads.primary.href],
            ['Download for Windows', downloads.secondary.href],
          ] as const);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    const result = await confirmPairingCode(code.trim(), deviceName.trim() || undefined);
    setSubmitting(false);

    if (result.ok) {
      void navigate(toApp('/devices'));
      return;
    }
    setError(result.error);
  };

  return (
    <>
      <PageHeader title="Pair a device" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[480px] px-7 py-11 max-md:px-4 max-md:py-7">
          <h1 className="m-0 mb-1.5 text-[26px] font-semibold tracking-[-0.02em]">Pair a device</h1>
          <p className="m-0 mb-[18px] text-[14.5px]" style={{ color: 'var(--fg2)' }}>
            Install the Hearthscale client, then enter the code it shows you.
          </p>

          <div className="mb-2 flex gap-2.5">
            {platformButtons.map(([label, href]) => (
              <a
                key={label}
                href={href}
                download
                className="inline-flex flex-1 cursor-pointer items-center justify-center gap-[9px] rounded-(--r-sm) border px-3.5 py-2.5 text-[13.5px] font-medium text-(--fg) no-underline hover:border-(--gold)"
                style={{ borderColor: 'var(--line2)', background: 'var(--panel)' }}
              >
                <DownloadIcon size={15} stroke="var(--gold)" strokeWidth={1.8} />
                {label}
              </a>
            ))}
          </div>
          <p className="m-0 mb-[26px] text-[12.5px]" style={{ color: 'var(--fg3)' }}>
            For macOS 13+ and Windows 10+ · everything the model needs comes bundled
          </p>

          <form
            onSubmit={(event) => void onSubmit(event)}
            className="rounded-(--r-lg) border p-6"
            style={{ borderColor: 'var(--line)', background: 'var(--panel)' }}
          >
            <label htmlFor="code" className="mb-2 block text-[13.5px] font-medium">
              Pairing code
            </label>
            <input
              id="code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="7GX-K4P"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              required
              // The broker normalises case and the dash, so no need to be strict here.
              className="mb-5 w-full rounded-(--r) border px-3.5 py-3 font-mono text-[19px] tracking-[0.2em] uppercase outline-none focus:border-(--gold)"
              style={{
                borderColor: 'var(--line2)',
                background: 'var(--panel2)',
                color: 'var(--fg)',
              }}
            />

            <label htmlFor="deviceName" className="mb-2 block text-[13.5px] font-medium">
              Name{' '}
              <span className="font-normal" style={{ color: 'var(--fg3)' }}>
                (optional)
              </span>
            </label>
            <input
              id="deviceName"
              value={deviceName}
              onChange={(event) => setDeviceName(event.target.value)}
              placeholder="Mac mini (living room)"
              maxLength={120}
              className="mb-6 w-full rounded-(--r) border px-3.5 py-[11px] text-sm outline-none focus:border-(--gold)"
              style={{
                borderColor: 'var(--line2)',
                background: 'var(--panel2)',
                color: 'var(--fg)',
              }}
            />

            {error && (
              <p className="mb-4 text-sm" style={{ color: 'var(--danger)' }}>
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || code.trim() === ''}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-(--r-sm) border-0 p-3 text-[14.5px] font-semibold hover:brightness-105 disabled:cursor-default disabled:opacity-50"
              style={{
                background: 'var(--grad)',
                color: 'var(--goldink)',
              }}
            >
              <PairIcon />
              {submitting ? 'Pairing…' : 'Pair device'}
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
