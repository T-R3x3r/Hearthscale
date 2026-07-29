import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { clientDownloads, confirmPairingCode } from './api.ts';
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
    <section className="max-w-md">
      <h1 className="mb-1 text-2xl font-semibold">Pair a device</h1>
      <p className="mb-3 text-sm text-fg-muted">
        Install the Hearth client, then enter the code it shows you.
      </p>
      <div className="mb-6">
        <a
          href={downloads.primary.href}
          download
          className="inline-flex min-h-9 items-center border border-gold px-4 py-2 text-sm font-medium text-gold-light transition-colors hover:bg-gold hover:text-gold-ink"
        >
          {downloads.primary.label}
        </a>
        <p className="mt-2 text-xs text-fg-muted">
          On a different machine?{' '}
          <a href={downloads.secondary.href} download className="underline hover:text-fg">
            {downloads.secondary.label}
          </a>
        </p>
      </div>

      <form onSubmit={(event) => void onSubmit(event)} className="border border-line bg-panel p-6">
        <label htmlFor="code" className="mb-2 block text-sm">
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
          className="mb-5 w-full border border-line-strong bg-ink px-3 py-2 font-mono text-lg tracking-[0.2em] uppercase outline-none focus:border-gold"
        />

        <label htmlFor="deviceName" className="mb-2 block text-sm">
          Name <span className="text-fg-faint">(optional)</span>
        </label>
        <input
          id="deviceName"
          value={deviceName}
          onChange={(event) => setDeviceName(event.target.value)}
          placeholder="Mac mini (living room)"
          maxLength={120}
          className="mb-6 w-full border border-line-strong bg-ink px-3 py-2 outline-none focus:border-gold"
        />

        {error && <p className="mb-4 text-sm text-gold-light">{error}</p>}

        <button
          type="submit"
          disabled={submitting || code.trim() === ''}
          className="w-full bg-gold px-4 py-2 font-medium text-gold-ink disabled:opacity-50"
        >
          {submitting ? 'Pairing…' : 'Pair device'}
        </button>
      </form>
    </section>
  );
}
