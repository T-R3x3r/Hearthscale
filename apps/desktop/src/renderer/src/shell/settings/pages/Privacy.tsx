/**
 * The Privacy page: the Share usage data switch, and what this
 * installation sends while it is on, readable here before and after it
 * leaves.
 */
import { useEffect, useState } from 'react';
import { UsageData } from '@hearthscale/ui';
import type { UsageState } from '../../../../../shared/telemetry.ts';

export function PrivacyPage() {
  const [usage, setUsage] = useState<UsageState | null>(null);

  useEffect(() => {
    const read = () => void window.hearthscale.telemetry.state().then(setUsage);
    read();
    return window.hearthscale.telemetry.onChanged(read);
  }, []);

  return (
    <UsageData
      first
      sharing={usage?.sharing ?? null}
      onShare={(on) => void window.hearthscale.telemetry.share(on).then(setUsage)}
      senders={[{ name: 'Hearthscale', queue: usage?.queue ?? [], sent: usage?.sent ?? [] }]}
    />
  );
}
