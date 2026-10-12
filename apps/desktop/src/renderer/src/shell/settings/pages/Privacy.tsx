/**
 * The Privacy page: the Share usage data switch, which also sets this
 * computer's Server's, and what this installation and that Server send
 * while it is on, readable here before and after it leaves.
 */
import { useCallback, useEffect, useState } from 'react';
import type { TelemetryState } from '@hearthscale/contract';
import { UsageData, type UsageSender } from '@hearthscale/ui';
import type { UsageState } from '../../../../../shared/telemetry.ts';
import { client } from '../../../platform.ts';
import { engineWords, problemWords } from '../../words.ts';

export function PrivacyPage() {
  const [usage, setUsage] = useState<UsageState | null>(null);
  const [server, setServer] = useState<TelemetryState | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const read = useCallback(() => {
    void window.hearthscale.telemetry.state().then(setUsage);
    client.models
      .telemetry()
      .then((state) => {
        setServer(state);
        setFailure(null);
      })
      .catch((e: unknown) => setFailure(engineWords(e)));
  }, []);
  useEffect(() => {
    read();
    return window.hearthscale.telemetry.onChanged(read);
  }, [read]);

  const senders: UsageSender[] = [
    ...(usage
      ? [{ name: 'Hearthscale', sharing: usage.sharing, queue: usage.queue, sent: usage.sent }]
      : []),
    ...(server
      ? [
          {
            name: 'Server',
            sharing: server.sharing,
            queue: server.queue,
            sent: server.sent,
            reports: { next: server.nextReport, sent: server.sentReports },
          },
        ]
      : []),
  ];
  return (
    <UsageData
      first
      help="Which features you use, how models run, and what hardware they run on. Never your conversations, files or anything you type. This switch also sets the Server on this computer."
      sharing={usage?.sharing ?? null}
      onShare={(on) =>
        void window.hearthscale.telemetry.share(on).then(
          (state) => {
            setUsage(state);
            read();
          },
          (e: unknown) => setFailure(problemWords(e)),
        )
      }
      senders={senders}
      failure={failure}
    />
  );
}
