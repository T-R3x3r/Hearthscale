/**
 * Privacy: the Share usage data switch of this Server, and what it sends
 * while the switch is on, readable here before and after it leaves. The
 * page reads the Server's state again whenever the daemon says something
 * changed.
 */
import { useEffect, useState } from 'react';
import { UsageData } from '@hearthscale/ui';
import type { TelemetryState } from '@hearthscale/contract';
import { get, put, subscribe } from '../daemon.ts';

export function PrivacyPage() {
  const [telemetry, setTelemetry] = useState<TelemetryState | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    const read = () =>
      void get<TelemetryState>('/local/telemetry')
        .then(setTelemetry)
        .catch((e: unknown) => setFailure(String(e)));
    read();
    return subscribe(read);
  }, []);

  const share = async (on: boolean) => {
    setFailure(null);
    try {
      setTelemetry(await put<TelemetryState>('/local/telemetry/sharing', { on }));
    } catch (e) {
      setFailure(String(e));
    }
  };

  return (
    <UsageData
      first
      sharing={telemetry?.sharing ?? null}
      onShare={(on) => void share(on)}
      senders={
        telemetry
          ? [
              {
                name: 'Server',
                sharing: telemetry.sharing,
                queue: telemetry.queue,
                sent: telemetry.sent,
                reports: { next: telemetry.nextReport, sent: telemetry.sentReports },
              },
            ]
          : []
      }
      failure={failure}
    />
  );
}
