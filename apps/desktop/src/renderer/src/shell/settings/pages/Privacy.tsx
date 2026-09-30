/**
 * The Privacy page: the performance reports this computer's Server sends
 * while the person has sharing on, readable here before and after they
 * leave.
 */
import { useEffect, useState } from 'react';
import type { ReportsState } from '@hearthscale/contract';
import { PerformanceReports } from '@hearthscale/ui';
import { client } from '../../../platform.ts';
import { engineWords } from '../../words.ts';

export function PrivacyPage() {
  const [reports, setReports] = useState<ReportsState | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    client.models
      .reports()
      .then(setReports)
      .catch((e: unknown) => setFailure(engineWords(e)));
  }, []);

  const share = async (on: boolean) => {
    setFailure(null);
    try {
      setReports(await client.models.shareReports(on));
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
