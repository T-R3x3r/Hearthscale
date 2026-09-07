import { useEffect, useState } from 'react';
import type { InferenceCatalog, ProviderStatus } from '@hearthscale/contract';
import { InfoRow, SettingsButton, SettingsTitle } from '@hearthscale/ui';

const STATUS_WORDS: Record<ProviderStatus['status'], string> = {
  ready: 'Ready',
  unreachable: 'Not reachable',
  unauthenticated: 'Not signed in',
  'not-installed': 'Not installed',
  error: 'Not usable',
};

type ServerStatus = Awaited<ReturnType<typeof window.hearthscale.serverStatus>>;

/** A provider's own words, marked as text someone else wrote. */
function quoted(message: string): string {
  return `“${message}”`;
}

/** What one row states: its status, and how many models it serves. */
function value(provider: ProviderStatus): string {
  const models = `${provider.modelCount} model${provider.modelCount === 1 ? '' : 's'}`;
  return `${STATUS_WORDS[provider.status]} · ${models}`;
}

export function ProvidersPage({ catalog }: { catalog: InferenceCatalog | null }) {
  // This machine's own engine: the one `hearthd` record whose models run
  // here. Every other row is a provider reached across a boundary.
  const device = catalog?.providers.find((p) => p.kind === 'hearthd' && p.location === 'local');
  const others = (catalog?.providers ?? []).filter((p) => p.id !== device?.id);

  // Why the client is not supervising an engine, which the engine's own
  // record cannot say: the port is held by another program, or the restart
  // cap stopped it.
  const [server, setServer] = useState<ServerStatus | null>(null);
  const readServer = () =>
    void window.hearthscale
      .serverStatus()
      .then(setServer)
      .catch(() => {});
  useEffect(() => {
    readServer();
    const timer = setInterval(readServer, 2000);
    return () => clearInterval(timer);
  }, []);

  const stopped = server?.stopped;
  const supervision = server?.conflict
    ? server.conflict
    : stopped
      ? `Stopped after five restarts · exit code ${stopped.exitCode ?? 'none'} · ${stopped.lastLine}`
      : null;
  const sub = supervision ?? (device?.message ? quoted(device.message) : null);

  return (
    <>
      <SettingsTitle title="Providers" />
      <InfoRow
        id="device"
        title="This device"
        value={device ? value(device) : 'Not reachable'}
        {...(sub && { sub })}
      />
      {stopped && (
        <div style={{ padding: '0 2px 12px' }}>
          <SettingsButton
            label="Retry"
            onClick={() => void window.hearthscale.serverRetry().then(readServer)}
          />
        </div>
      )}
      {others.map((provider) => (
        <InfoRow
          key={provider.id}
          id={provider.id}
          title={provider.label}
          value={value(provider)}
          {...(provider.message && { sub: quoted(provider.message) })}
        />
      ))}
    </>
  );
}
