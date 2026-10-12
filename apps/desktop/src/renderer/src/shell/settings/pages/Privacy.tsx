/**
 * The Privacy page: the performance reports this computer's Server sends
 * while the person has sharing on, readable here before and after they
 * leave.
 */
import { useEffect, useState } from 'react';
import type { TelemetryState } from '@hearthscale/contract';
import { PerformanceReports } from '@hearthscale/ui';
import { client } from '../../../platform.ts';
import { engineWords } from '../../words.ts';

export function PrivacyPage() {
  const [reports, setReports] = useState<TelemetryState | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    client.models
      .telemetry()
      .then(setReports)
      .catch((e: unknown) => setFailure(engineWords(e)));
  }, []);

  const share = async (on: boolean) => {
    setFailure(null);
    try {
      setReports(await client.models.shareTelemetry(on));
    } catch (e) {
      setFailure(engineWords(e));
    }
  };

  return (
    <PerformanceReports
      first
      reports={reports}
      onShare={(on) => void share(on)}
      failure={failure}
    />
  );
}
